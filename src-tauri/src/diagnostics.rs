#[path = "diagnostic_share.rs"]
mod share;
use share::Share;
use serde::Serialize;
use serde_json::Value;
use std::{
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock, RwLock},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};
const DAY: u64 = 86400;
const VOLUME_BYTES: u64 = 4 * 1024 * 1024;
static EXPORT: RwLock<()> = RwLock::new(());
const LOG_LIMIT: u64 = 64 * 1024 * 1024;
const DETAIL_LIMIT: u64 = 512 * 1024 * 1024;
const NORMAL_RETENTION_DAYS: u64 = 7;
const DETAIL_RETENTION_DAYS: u64 = 3;
const EXPORT_PROGRESS_CHUNK_BYTES: usize = 1024 * 1024;
const EXPORT_PROGRESS_MIN_INTERVAL_MS: u64 = 80;
static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static FAIL: OnceLock<Mutex<u64>> = OnceLock::new();
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BundleMode {
    Diagnostic24h,
    Full,
}
#[derive(Clone, Debug)]
pub struct DiagnosticFileEntry {
    pub name: String,
    pub size: u64,
    pub modified: SystemTime,
}
#[derive(Serialize, Clone, Default)]
pub struct DiagnosticStatusDto {
    pub status: String,
    pub total_bytes: u64,
    pub normal_bytes: u64,
    pub detailed_bytes: u64,
    pub write_failures: u64,
    pub discarded: u64,
    pub truncated: u64,
}
#[derive(Serialize, Clone)]
pub struct DiagnosticEnvironmentDto {
    pub app_version: String,
    pub build: String,
    pub os: String,
    pub arch: String,
    pub webview: String,
    #[serde(rename = "webviewRuntimeVersion")]
    pub webview_runtime_version: Option<String>,
    #[serde(rename = "webviewVersionSource")]
    pub webview_version_source: String,
    pub workspace: Option<String>,
    pub scale: Option<f64>,
    pub window: Option<String>,
    pub audio_devices: Vec<String>,
}
#[derive(Serialize, Clone)]
pub struct DiagnosticExportResult {
    pub output_path: String,
    pub files: Vec<String>,
    pub mode: String,
    pub bytes: u64,
    pub missing_snapshots: Vec<String>,
    pub incomplete: bool,
}
#[derive(Serialize, Clone)]
struct DiagnosticExportProgress {
    mode: String,
    #[serde(rename = "processedBytes")]
    processed_bytes: u64,
    #[serde(rename = "totalBytes")]
    total_bytes: u64,
    complete: bool,
}
#[derive(Serialize, Clone, Default)]
pub struct CleanupResult {
    pub removed_files: usize,
    pub removed_bytes: u64,
}
#[derive(Default)]
struct Filtered {
    content: String,
    line_count: u64,
    parse_failures: u64,
    discarded: u64,
    truncated: u64,
}
impl DiagnosticFileEntry {
    #[cfg(test)]
    fn test_entry(n: &str, s: u64, m: SystemTime) -> Self {
        Self {
            name: n.into(),
            size: s,
            modified: m,
        }
    }
}
pub fn is_safe_log_file_name(n: &str) -> bool {
    !n.is_empty()
        && n.ends_with(".ndjson")
        && n.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}
fn dir(a: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::data_paths::root()
        .map_err(|e| e.to_string())?
        .join("logs"))
}
pub fn append_log_sync(a: &AppHandle, n: &str, lines: &str) -> Result<(), String> {
    append_records(&dir(a)?, n, lines)
}

fn append_records(d: &Path, n: &str, lines: &str) -> Result<(), String> {
    if !is_safe_log_file_name(n) {
        return Err(ui_format!("backend.diagnostics.append_log_sync", n = n));
    }
    let _g = LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(d).map_err(|e| e.to_string())?;
    let records = lines.lines().filter(|line| !line.trim().is_empty())
        .map(serde_json::from_str::<Value>).collect::<Result<Vec<_>, _>>()
        .map_err(|_| "diagnostic-invalid-record".to_string())?;
    let mut batches = std::collections::BTreeMap::<String, String>::new();
    for record in &records {
        let safe = crate::diagnostic_collection::prepare_write(record);
        let name = if is_detailed_log(n) && safe["detailSchemaVersion"].as_u64() != Some(1) {
            format!("app-{n}")
        } else { n.to_string() };
        batches.entry(name).or_default().push_str(&(safe.to_string() + "\n"));
    }
    append_batches(d, batches).map_err(|e| {
        *FAIL.get_or_init(|| Mutex::new(0)).lock().unwrap() += 1;
        e.to_string()
    })
}

// 保持旧卷文件名稳定，导出按开始时的长度读取，写入可同时继续。
fn append_batches(d: &Path, batches: std::collections::BTreeMap<String, String>) -> std::io::Result<()> {
    let files = entries(d);
    let mut added = [0u64; 2];
    for (name, lines) in batches {
        let stem = name.trim_end_matches(".ndjson");
        let prefix = format!("{stem}.");
        let (mut index, mut size) = files.iter().filter_map(|e| {
            if e.name == name { return Some((0, e.size)); }
            let index = e.name.strip_prefix(&prefix)?.strip_suffix(".ndjson")?.parse::<u64>().ok()?;
            Some((index, e.size))
        }).max_by_key(|(index, _)| *index).unwrap_or_default();
        added[is_detailed_log(&name) as usize] += lines.len() as u64;
        let mut remaining = lines.as_bytes();
        while !remaining.is_empty() {
            let available = VOLUME_BYTES.saturating_sub(size) as usize;
            let end = if remaining.len() <= available { remaining.len() } else {
                remaining[..available].iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1)
            };
            if end > 0 {
                let path = if index == 0 { d.join(&name) } else { d.join(format!("{stem}.{index:06}.ndjson")) };
                OpenOptions::new().create(true).append(true).open(path)?.write_all(&remaining[..end])?;
                remaining = &remaining[end..];
            } else if size == 0 {
                return Err(std::io::Error::other("diagnostic record exceeds volume"));
            }
            index += 1;
            size = 0;
        }
    }
    for file in files {
        if allowed_recent(&file.name) { added[is_detailed_log(&file.name) as usize] += file.size; }
    }
    if added[0] > LOG_LIMIT || added[1] > DETAIL_LIMIT { cleanup_directory(d); }
    Ok(())
}
fn entries(d: &Path) -> Vec<DiagnosticFileEntry> {
    fs::read_dir(d)
        .into_iter()
        .flatten()
        .filter_map(|x| x.ok())
        .filter_map(|x| {
            let m = x.metadata().ok()?;
            Some(DiagnosticFileEntry {
                name: x.file_name().to_string_lossy().into(),
                size: m.len(),
                modified: m.modified().unwrap_or(UNIX_EPOCH),
            })
        })
        .collect()
}
fn allowed(n: &str) -> bool {
    ["app-", "tts-", "markers-", "environment-", "sanitized-"]
        .iter()
        .any(|p| n.starts_with(p))
        && [".json", ".ndjson"].iter().any(|s| n.ends_with(s))
}
fn is_detailed_log(n: &str) -> bool {
    (n.starts_with("source-") || n.starts_with("render-")) && n.ends_with(".ndjson")
}
fn allowed_recent(n: &str) -> bool {
    allowed(n) || is_detailed_log(n)
}
fn allowed_full(n: &str) -> bool {
    allowed_recent(n)
}
pub fn select_bundle_files(mode: BundleMode, es: &[DiagnosticFileEntry]) -> Vec<String> {
    es.iter()
        .filter(|e| {
            if mode == BundleMode::Full {
                allowed_full(&e.name)
            } else {
                allowed_recent(&e.name)
            }
        })
        .map(|e| e.name.clone())
        .collect()
}
pub fn is_timestamp_in_bundle(m: BundleMode, t: u64, n: u64) -> bool {
    m == BundleMode::Full || (t <= n && n - t <= 86400000)
}
fn secret(k: &str) -> bool {
    let l = k
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    [
        "cookie",
        "cookies",
        "token",
        "refreshtoken",
        "csrftoken",
        "idtoken",
        "bearertoken",
        "clientsecret",
        "sessionid",
        "accesstoken",
        "authorization",
        "authorizationheader",
        "apikey",
        "privatekey",
        "accesskey",
        "secret",
        "password",
        "credential",
        "credentials",
        "auth",
        "buvid",
    ]
    .contains(&l.as_str())
}
fn excluded(s: &str) -> bool {
    let l = s.to_ascii_lowercase().replace('/', "\\");
    (l.len() >= 3 && l.as_bytes()[1] == b':' && l.as_bytes()[2] == b'\\')
        || l.starts_with("\\\\")
        || s.starts_with('/')
        || s.to_ascii_lowercase().starts_with("file://")
        || [".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac"]
            .iter()
            .any(|x| l.ends_with(x))
}
pub fn sanitize_export_value(mut v: Value) -> Option<Value> {
    match &mut v {
        Value::Object(o) => {
            for k in o.keys().cloned().collect::<Vec<_>>() {
                if secret(&k) {
                    o.remove(&k);
                    continue;
                }
                if let Some(x) = o.get_mut(&k) {
                    if matches!(x,Value::String(s) if excluded(s)) {
                        o.remove(&k);
                    } else if let Some(y) = sanitize_export_value(x.take()) {
                        *x = y
                    } else {
                        o.remove(&k);
                    }
                }
            }
            Some(v)
        }
        Value::Array(a) => {
            let mut out = Vec::new();
            for x in std::mem::take(a) {
                if let Some(y) = sanitize_export_value(x) {
                    out.push(y)
                }
            }
            *a = out;
            Some(v)
        }
        Value::String(s) if excluded(s) => None,
        _ => Some(v),
    }
}
fn timestamp(v: &Value) -> Option<u64> {
    let n = ["timestamp", "t"].into_iter().find_map(|key| {
        let value = v.get(key)?;
        value
            .as_u64()
            .or_else(|| value.as_str()?.parse::<u64>().ok())
    })?;
    Some(if n < 100_000_000_000 {
        n.saturating_mul(1000)
    } else {
        n
    })
}
fn normalize_marker_export_status(v: &mut Value, now: u64, abnormal_exit: bool) {
    let Some(object) = v.as_object_mut() else {
        return;
    };
    if object.get("kind").and_then(Value::as_str) != Some("marker") {
        return;
    }
    let complete = !abnormal_exit
        && object
            .get("end")
            .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse::<u64>().ok()))
            .is_some_and(|end| now >= end);
    object.insert(
        "status".into(),
        Value::String(if complete { "complete" } else { "incomplete" }.into()),
    );
}

fn read_export_log(reader: &mut impl BufRead, raw: &mut String, json: bool) -> std::io::Result<usize> {
    raw.clear();
    if json {
        return reader.read_to_string(raw);
    }
    while raw.len() < EXPORT_PROGRESS_CHUNK_BYTES && reader.read_line(raw)? != 0 {}
    Ok(raw.len())
}

#[cfg(test)]
fn filter_ndjson_with_context(
    input: &str,
    mode: BundleMode,
    now: u64,
    abnormal_exit: bool,
) -> Filtered {
    filter_selected_records(input, mode, now, abnormal_exit, &Value::Null)
}

#[cfg(test)]
fn filter_selected_records(input: &str, mode: BundleMode, now: u64, abnormal_exit: bool, selection: &Value) -> Filtered {
    filter_bundle_records(input, mode, now, abnormal_exit, selection, &mut Share::new(now))
}

fn filter_bundle_records(input: &str, mode: BundleMode, now: u64, abnormal_exit: bool, selection: &Value, share: &mut Share) -> Filtered {
    let mut r = Filtered::default();
    for line in input.lines().filter(|x| !x.trim().is_empty()) {
        match serde_json::from_str::<Value>(line) {
            Ok(mut v) => {
                let Some(t) = timestamp(&v) else {
                    r.parse_failures += 1;
                    continue;
                };
                let in_range = match (selection["from"].as_u64(), selection["to"].as_u64()) {
                    (Some(from), Some(to)) => t >= from && t <= to.min(now),
                    _ => mode == BundleMode::Full || is_timestamp_in_bundle(mode, t, now),
                };
                if in_range {
                    normalize_marker_export_status(&mut v, now, abnormal_exit);
                    let detailed = selection["includeDetails"].as_bool() == Some(true)
                        && selection["collectionId"].as_str().is_some()
                        && selection["collectionId"] == v["collectionId"]
                        && v["detailSchemaVersion"].as_u64() == Some(1);
                    v = crate::diagnostic_collection::sanitize_record(&v, detailed);
                    let session = v.get("sessionId").and_then(Value::as_str)
                        .filter(|id| id.starts_with("launch-") && id[7..].chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
                        .filter(|_| matches!(v.get("kind").and_then(Value::as_str), Some("app" | "source" | "render" | "marker" | "tts")))
                        .filter(|_| v.get("seq").and_then(Value::as_u64).is_some()
                            || (v.get("kind").and_then(Value::as_str) == Some("tts")
                                && v.get("requestId").and_then(Value::as_str).is_some()
                                && v.get("provider").and_then(Value::as_str).is_some()
                                && v.get("stage").and_then(Value::as_str).is_some()))
                        .map(str::to_owned);
                    if let Some(v) = sanitize_export_value(v) {
                        let mut v = v;
                        if let (Some(object), Some(session)) = (v.as_object_mut(), session) {
                            object.insert("sessionId".into(), Value::String(session));
                        }
                        share.clean(&mut v, detailed);
                        r.content += &serde_json::to_string(&v).unwrap();
                        r.content.push('\n');
                        if v["truncated"].as_bool() == Some(true) || v.get("truncatedFields").is_some() { r.truncated += 1; }
                        r.line_count += 1
                    } else {
                        r.discarded += 1
                    }
                } else {
                    r.discarded += 1
                }
            }
            Err(_) => r.parse_failures += 1,
        }
    }
    r
}
fn value_at_path<'a>(value: &'a Value, path: &str) -> Option<&'a Value> {
    path.split('.').try_fold(value, |current, key| current.get(key))
}
fn feature_manifest_missing_snapshot_keys(snapshot: &Value) -> Vec<String> {
    let Some(feature_manifest) = snapshot.get("featureManifest") else {
        return Vec::new();
    };
    let Some(features) = feature_manifest.get("features").and_then(Value::as_array) else {
        return Vec::new();
    };
    let snapshots = feature_manifest.get("snapshots").and_then(Value::as_object);
    let mut missing = Vec::new();
    for feature in features {
        let Some(feature_id) = feature.get("id").and_then(Value::as_str) else {
            continue;
        };
        let feature_snapshot = snapshots.and_then(|all| all.get(feature_id));
        let Some(keys) = feature
            .get("snapshotSchema")
            .and_then(|schema| schema.get("keys"))
            .and_then(Value::as_array)
        else {
            continue;
        };
        for key in keys.iter().filter_map(Value::as_str) {
            let present = feature_snapshot
                .and_then(|value| value_at_path(value, key))
                .is_some();
            if !present {
                missing.push(format!("{feature_id}:{key}"));
            }
        }
    }
    missing
}
fn append_feature_manifest_missing_items(feature_manifest: &mut Value, missing: &[String]) {
    let Some(object) = feature_manifest.as_object_mut() else {
        return;
    };
    let entries = object
        .entry("missingSnapshots")
        .or_insert_with(|| Value::Array(Vec::new()));
    if !entries.is_array() {
        *entries = Value::Array(Vec::new());
    }
    let Some(entries) = entries.as_array_mut() else {
        return;
    };
    for item in missing {
        let Some((feature_id, key)) = item.split_once(':') else {
            continue;
        };
        let already_present = entries.iter().any(|entry| {
            entry.get("featureId").and_then(Value::as_str) == Some(feature_id)
                && entry.get("key").and_then(Value::as_str) == Some(key)
        });
        if !already_present {
            entries.push(serde_json::json!({"featureId": feature_id, "key": key}));
        }
    }
}
fn manifest(
    mode: &str,
    build: &str,
    build_id: &str,
    files: Vec<String>,
    missing_snapshots: Vec<String>,
    lines: u64,
    parse: u64,
    read: u64,
    write: u64,
    discarded: u64,
    truncated: u64,
    abnormal: bool,
    started_at: u64,
    now: u64,
) -> Value {
    let range_start = if mode == "24h" {
        Some(-86400000i64)
    } else {
        None
    };
    let file_count = files.len();
    serde_json::json!({
        "version":"1",
        "build":build,
        "buildId":build_id,
        "mode":mode,
        "bundleScope":if mode=="24h"{"diagnostics-24h"}else{"full-retained"},
        "timeRange":if let Some(start)=range_start{format!("{start}..0")}else{"all retained".to_string()},
        "timeRangeStart":range_start,
        "timeRangeEnd":0,
        "timeBase":"milliseconds-relative-to-export",
        "includedStreams":["app","source","render","tts","markers"],
        "sourceRenderBoundary":if mode=="24h"{"recent-24h"}else{"all-retained"},
        "files":files,
        "missingSnapshots":missing_snapshots,
        "lineCount":lines,
        "parseFailures":parse,
        "readFailures":read,
        "writeFailures":write,
        "discarded":discarded,
        "truncated":truncated,
        "abnormalExit":abnormal,
        "export":{
            "phase":"complete",
            "startedAt":0,
            "endedAt":now.saturating_sub(started_at),
            "fileCount":file_count,
            "lineCount":lines,
            "failureCount":parse.saturating_add(read).saturating_add(write),
        }
    })
}
fn expired_volumes(
    es: &[DiagnosticFileEntry], now: SystemTime, detailed: bool, limit: u64, days: u64,
) -> Vec<DiagnosticFileEntry> {
    let mut files: Vec<_> = es.iter().filter(|e| if detailed {
        is_detailed_log(&e.name)
    } else {
        allowed(&e.name)
    }).cloned().collect();
    files.sort_by(|a, b| a.modified.cmp(&b.modified).then_with(|| a.name.len().cmp(&b.name.len())).then_with(|| a.name.cmp(&b.name)));
    let mut total: u64 = files.iter().map(|e| e.size).sum();
    files.into_iter().take_while(|e| {
        let expired = now.duration_since(e.modified).unwrap_or_default() >= Duration::from_secs(days * DAY);
        if !expired && total <= limit { return false; }
        total -= e.size;
        true
    }).collect()
}

fn cleanup_candidates(es: &[DiagnosticFileEntry], now: SystemTime) -> Vec<DiagnosticFileEntry> {
    expired_volumes(es, now, false, LOG_LIMIT, NORMAL_RETENTION_DAYS)
}

fn select_old_detailed_files(es: &[DiagnosticFileEntry], limit: u64, now: SystemTime) -> Vec<DiagnosticFileEntry> {
    expired_volumes(es, now, true, limit, DETAIL_RETENTION_DAYS)
}
fn diagnostic_status(normal_bytes: u64, detailed_bytes: u64, write_failures: u64) -> &'static str {
    if normal_bytes >= LOG_LIMIT || detailed_bytes >= DETAIL_LIMIT {
        "full"
    } else if write_failures > 0 {
        "degraded"
    } else {
        "healthy"
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct WebviewRuntimeInfo {
    version: Option<String>,
    source: String,
}

fn webview_runtime_info() -> WebviewRuntimeInfo {
    #[cfg(windows)]
    let version = read_webview2_runtime_version();
    #[cfg(not(windows))]
    let version = None;

    WebviewRuntimeInfo {
        source: if version.is_some() {
            "windows-registry".into()
        } else {
            "unavailable".into()
        },
        version,
    }
}

#[cfg(windows)]
fn read_webview2_runtime_version() -> Option<String> {
    use windows_sys::Win32::System::Registry::{
        RegGetValueW, HKEY_LOCAL_MACHINE, REG_SZ, RRF_RT_REG_SZ, RRF_SUBKEY_WOW6432KEY,
        RRF_SUBKEY_WOW6464KEY,
    };

    const RUNTIME_SUBKEY: windows_sys::core::PCWSTR = windows_sys::core::w!(
        "SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    );
    const VERSION_VALUE: windows_sys::core::PCWSTR = windows_sys::core::w!("pv");

    for view in [RRF_SUBKEY_WOW6432KEY, RRF_SUBKEY_WOW6464KEY, 0] {
        let mut value_type: u32 = 0;
        let mut buffer = [0u16; 128];
        let mut size = (buffer.len() * std::mem::size_of::<u16>()) as u32;
        let status = unsafe {
            RegGetValueW(
                HKEY_LOCAL_MACHINE,
                RUNTIME_SUBKEY,
                VERSION_VALUE,
                RRF_RT_REG_SZ | view,
                &mut value_type,
                buffer.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if status != 0 || value_type != REG_SZ {
            continue;
        }

        let units = (size as usize / std::mem::size_of::<u16>()).min(buffer.len());
        let length = buffer[..units]
            .iter()
            .position(|value| *value == 0)
            .unwrap_or(units);
        let version = String::from_utf16_lossy(&buffer[..length])
            .trim()
            .to_owned();
        if !version.is_empty() {
            return Some(version);
        }
    }

    None
}

#[tauri::command]
pub fn get_diagnostic_status(a: AppHandle) -> DiagnosticStatusDto {
    let es = dir(&a).map(|d| entries(&d)).unwrap_or_default();
    let f = *FAIL.get_or_init(|| Mutex::new(0)).lock().unwrap();
    let normal_bytes = es
        .iter()
        .filter(|e| allowed(&e.name))
        .map(|e| e.size)
        .sum::<u64>();
    let detailed_bytes = es
        .iter()
        .filter(|e| is_detailed_log(&e.name))
        .map(|e| e.size)
        .sum::<u64>();
    DiagnosticStatusDto {
        status: diagnostic_status(normal_bytes, detailed_bytes, f).into(),
        total_bytes: normal_bytes + detailed_bytes,
        normal_bytes,
        detailed_bytes,
        write_failures: f,
        ..Default::default()
    }
}
#[tauri::command]
pub fn get_diagnostic_environment(a: AppHandle) -> DiagnosticEnvironmentDto {
    let webview_runtime = webview_runtime_info();
    DiagnosticEnvironmentDto {
        app_version: a.package_info().version.to_string(),
        build: "unknown".into(),
        os: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        webview: if cfg!(windows) {
            "WebView2"
        } else {
            "platform-webview"
        }
        .into(),
        webview_runtime_version: webview_runtime.version,
        webview_version_source: webview_runtime.source,
        workspace: None,
        scale: None,
        window: None,
        audio_devices: vec![],
    }
}
#[tauri::command]
pub fn cleanup_diagnostic_logs(a: AppHandle) -> Result<CleanupResult, String> {
    let _guard = LOCK.get_or_init(|| Mutex::new(())).lock().map_err(|e| e.to_string())?;
    Ok(cleanup_directory(&dir(&a)?))
}

fn cleanup_directory(d: &Path) -> CleanupResult {
    let mut result = CleanupResult::default();
    let Ok(_guard) = EXPORT.try_write() else { return result };
    let now = SystemTime::now();
    let files = entries(d);
    let normal = cleanup_candidates(&files, now);
    let detailed = select_old_detailed_files(&files, DETAIL_LIMIT, now);
    for e in normal.into_iter().chain(detailed) {
        if fs::remove_file(d.join(&e.name)).is_ok() {
            result.removed_files += 1;
            result.removed_bytes += e.size;
        }
    }
    result
}
#[tauri::command]
pub fn open_diagnostic_log_directory(a: AppHandle) -> Result<String, String> {
    let d = dir(&a)?;
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    tauri_plugin_opener::open_path(&d, None::<&str>).map_err(|e| e.to_string())?;
    Ok(d.to_string_lossy().into())
}
fn export_write_error(stage: &str, error: impl std::fmt::Display) -> String {
    format!("diagnostic export writeFailures=1 stage={stage}: {error}")
}
fn write_snapshot_entries<W: Write + std::io::Seek>(
    z: &mut zip::ZipWriter<W>,
    snapshot: &Value,
    options: zip::write::SimpleFileOptions,
    files: &mut Vec<String>,
) -> Result<Vec<String>, String> {
    let mut missing = Vec::new();
    for (name, key) in [
        ("environment.json", "environment"),
        ("settings.json", "settings"),
        ("diagnostics.json", "diagnostics"),
        ("feature-manifest.json", "featureManifest"),
    ] {
        let Some(mut value) = snapshot.get(key).filter(|value| value.is_object()).cloned().and_then(sanitize_export_value) else {
            missing.push(name.into());
            continue;
        };
        if key == "featureManifest" {
            let feature_missing = feature_manifest_missing_snapshot_keys(snapshot);
            append_feature_manifest_missing_items(&mut value, &feature_missing);
        }
        let content = serde_json::to_string(&value)
            .map_err(|e| export_write_error("serialize_snapshot", e))?;
        z.start_file(name, options)
            .map_err(|e| export_write_error("start_snapshot", e))?;
        z.write_all(format!("{content}\n").as_bytes())
            .map_err(|e| export_write_error("write_snapshot", e))?;
        files.push(name.into());
    }
    Ok(missing)
}
fn next_available_export_path(output_path: &Path) -> PathBuf {
    if !output_path.exists() && !PathBuf::from(format!("{}.tmp", output_path.display())).exists() {
        return output_path.to_path_buf();
    }
    let stem = output_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("diagnostic");
    let extension = output_path.extension().and_then(|value| value.to_str());
    for index in 1u64.. {
        let name = match extension {
            Some(extension) => format!("{stem} ({index}).{extension}"),
            None => format!("{stem} ({index})"),
        };
        let candidate = output_path.with_file_name(name);
        if !candidate.exists() && !PathBuf::from(format!("{}.tmp", candidate.display())).exists() {
            return candidate;
        }
    }
    unreachable!("u64 export suffix space exhausted")
}
fn emit_export_progress(
    a: &AppHandle,
    mode: &str,
    processed_bytes: u64,
    total_bytes: u64,
    complete: bool,
) {
    let _ = a.emit(
        "diagnostic:export-progress",
        DiagnosticExportProgress {
            mode: mode.into(),
            processed_bytes,
            total_bytes,
            complete,
        },
    );
}

struct ExportProgressReporter<'a> {
    app: Option<&'a AppHandle>,
    mode: &'a str,
    total_bytes: u64,
    last_emitted_at: Option<Instant>,
}

impl<'a> ExportProgressReporter<'a> {
    fn new(app: Option<&'a AppHandle>, mode: &'a str, total_bytes: u64) -> Self {
        Self {
            app,
            mode,
            total_bytes,
            last_emitted_at: None,
        }
    }

    fn emit(&mut self, processed_bytes: u64, complete: bool, force: bool) {
        let now = Instant::now();
        let ready = self
            .last_emitted_at
            .map(|last| now.duration_since(last) >= Duration::from_millis(EXPORT_PROGRESS_MIN_INTERVAL_MS))
            .unwrap_or(true);
        if !force && !complete && !ready {
            return;
        }
        if let Some(app) = self.app { emit_export_progress(
            app,
            self.mode,
            processed_bytes.min(self.total_bytes),
            self.total_bytes,
            complete,
        ); }
        self.last_emitted_at = Some(now);
    }
}

#[tauri::command]
pub async fn export_diagnostic_bundle(
    a: AppHandle,
    output_path: String,
    mode: String,
    snapshot: Option<Value>,
) -> Result<DiagnosticExportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        export_diagnostic_bundle_sync(a, output_path, mode, snapshot)
    })
    .await
    .map_err(|error| ui_format!("backend.diagnostics.export_diagnostic_bundle", error = error))?
}

fn export_diagnostic_bundle_sync(
    a: AppHandle,
    output_path: String,
    mode: String,
    snapshot: Option<Value>,
) -> Result<DiagnosticExportResult, String> {
    export_bundle_from_directory(&dir(&a)?, output_path, mode, snapshot, Some(&a))
}

fn export_bundle_from_directory(
    d: &Path,
    output_path: String,
    mode: String,
    snapshot: Option<Value>,
    app: Option<&AppHandle>,
) -> Result<DiagnosticExportResult, String> {
    let bm = match mode.as_str() {
        "24h" => BundleMode::Diagnostic24h,
        "full" => BundleMode::Full,
        _ => return Err(ui_text!("backend.diagnostics.export_bundle_from_directory").into()),
    };
    let _export = EXPORT.read().unwrap_or_else(|e| e.into_inner());
    let es = entries(&d);
    let names = select_bundle_files(bm, &es);
    let total_bytes = names
        .iter()
        .filter_map(|name| es.iter().find(|entry| entry.name == *name))
        .map(|entry| entry.size)
        .sum::<u64>();
    let mut progress = ExportProgressReporter::new(app, &mode, total_bytes);
    progress.emit(0, false, true);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let mut selection = snapshot.as_ref().and_then(|s| s.get("diagnosticSelection")).cloned().unwrap_or(Value::Null);
    if mode == "full"
        || !matches!((selection["from"].as_u64(), selection["to"].as_u64()), (Some(a),Some(b)) if a<=b) {
        selection = Value::Null;
    }
    let detailed = selection["includeDetails"] == true && selection["collectionId"].as_str().is_some_and(|s| !s.is_empty());
    if let Some(o) = selection.as_object_mut() {
        o.retain(|k,_| matches!(k.as_str(),"from"|"to"|"includeDetails"|"collectionId"|"collection"));
        o.insert("includeDetails".into(), detailed.into());
    }
    let mut share = Share::new(now);
    let mut snapshot = snapshot.and_then(sanitize_export_value).unwrap_or_else(|| serde_json::json!({}));
    share.clean(&mut snapshot, false);
    let build = snapshot
        .get("build")
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let build_id = snapshot
        .get("buildId")
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let abnormal = snapshot
        .get("abnormalExit")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let final_output = next_available_export_path(Path::new(&output_path));
    let temp = PathBuf::from(format!("{}.tmp", final_output.display()));
    let result = (|| -> Result<(Vec<String>, Vec<String>, bool), String> {
        let mut z =
            zip::ZipWriter::new(File::create(&temp).map_err(|e| export_write_error("create", e))?);
        let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).last_modified_time(zip::DateTime::default());
        let (mut lines, mut parse, mut read_failures, mut discarded, write_failures) =
            (0, 0, 0, 0, 0);
        let mut files = Vec::new();
        let mut truncated = 0;
        let mut processed_bytes = 0u64;
        for n in &names {
            let source_size = es
                .iter()
                .find(|entry| entry.name == *n)
                .map(|entry| entry.size)
                .unwrap_or(0);
            let file_base_bytes = processed_bytes;
            if let Ok(file) = File::open(d.join(n)) {
                let mut reader = BufReader::new(file.take(source_size));
                let mut raw = String::with_capacity(EXPORT_PROGRESS_CHUNK_BYTES);
                let mut opened = false;
                loop {
                    match read_export_log(&mut reader, &mut raw, n.ends_with(".json")) {
                        Ok(0) => break,
                        Ok(bytes) => {
                            processed_bytes += bytes as u64;
                            progress.emit(processed_bytes, false, false);
                        }
                        Err(_) => {
                            read_failures += 1;
                            break;
                        }
                    }
                    let r = if n.ends_with(".json") {
                        match serde_json::from_str::<Value>(&raw)
                            .ok()
                            .map(|v| crate::diagnostic_collection::sanitize_record(&v, false))
                            .and_then(sanitize_export_value)
                        {
                            Some(mut v) => Filtered {
                                content: { share.clean(&mut v,false); serde_json::to_string(&v).unwrap() + "\n" },
                                line_count: 1,
                                ..Default::default()
                            },
                            None => Filtered {
                                parse_failures: 1,
                                ..Default::default()
                            },
                        }
                    } else {
                        filter_bundle_records(&raw, bm, now, abnormal, &selection, &mut share)
                    };
                    truncated += r.truncated;
                    lines += r.line_count;
                    parse += r.parse_failures;
                    discarded += r.discarded;
                    if r.content.is_empty() {
                        continue;
                    }
                    if !opened {
                        let stream = ["app-source", "app-render", "app-tts", "app", "source", "render", "tts", "markers", "environment", "sanitized"]
                            .into_iter().find(|prefix| n.starts_with(prefix)).unwrap_or("log");
                        let ext = if n.ends_with(".json") { "json" } else { "ndjson" };
                        let name = format!("{stream}-{:03}.{ext}", files.len()+1);
                        z.start_file(&name, o).map_err(|e| export_write_error("start_file", e))?;
                        files.push(name);
                        opened = true;
                    }
                    z.write_all(r.content.as_bytes()).map_err(|e| export_write_error("write_all", e))?;
                }
            } else {
                read_failures += 1;
            }
            processed_bytes = file_base_bytes.saturating_add(source_size);
            progress.emit(processed_bytes, false, true);
        }
        let mut missing_snapshots = write_snapshot_entries(&mut z, &snapshot, o, &mut files)?;
        for missing in feature_manifest_missing_snapshot_keys(&snapshot) {
            if !missing_snapshots.contains(&missing) {
                missing_snapshots.push(missing);
            }
        }
        z.start_file("manifest.json", o)
            .map_err(|e| export_write_error("start_file", e))?;
        z.write_all(
            {
            let mut metadata = manifest(
                &mode,
                build,
                build_id,
                files.clone(),
                missing_snapshots.clone(),
                lines,
                parse,
                read_failures,
                write_failures,
                discarded,
                truncated,
                abnormal,
                now,
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64,
            );
            share.clean(&mut selection, false);
            if let (Some(from), Some(to)) = (selection["from"].as_i64(), selection["to"].as_i64()) {
                metadata["timeRangeStart"] = from.into();
                metadata["timeRangeEnd"] = to.min(0).into();
                metadata["sourceRenderBoundary"] = "selected-range".into();
                metadata["timeRange"] = format!("{}..{}", metadata["timeRangeStart"], metadata["timeRangeEnd"]).into();
            }
            metadata["selection"] = selection;
            metadata["contentPolicy"] = serde_json::json!({"ordinaryContent":false,"selectedDetailsOnly":true,"legacyContentIncluded":false,"private":detailed});
            metadata.to_string()
            }
            .as_bytes(),
        )
        .map_err(|e| export_write_error("write_all", e))?;
        z.start_file("README.txt", o)
            .map_err(|e| export_write_error("start_file", e))?;
        let warning = if detailed { "详细诊断包可能包含私人正文，请勿公开上传。Private diagnostic bundle. Do not post publicly.\n" }
                      else { "普通诊断包，可用于 GitHub Issue。Public diagnostic bundle.\n" };
        z.write_all(warning.as_bytes()).map_err(|e| export_write_error("write_all", e))?;
        z.write_all("时间以导出开始为零点，单位为毫秒。替代编号只在本包内有效。manifest.json 记录所选时间范围、详细收集编号、是否包含正文、文件和记录数量、读取失败与截断情况。默认只导出运行过程；详细正文须选择对应收集并明确勾选。完整日志包不自动包含详细正文。旧日志逐条提取允许的结构字段，不原样复制原包。日常记录保管目标为7天或64MiB，详细内容为3天或512MiB；活动文件不强行截断。详细收集最长5分钟、单次32MiB，单字段8KiB、单记录64KiB。missingSnapshots 列出未能取得的快照；失败、缺失、截断或丢弃不能解释为完整收集。feature-manifest.json 包含功能目录和已取得的状态。诊断包不包含账号凭据、完整路径、资源URL、主题文件、数据库或草稿。问题标记仅关联附近诊断记录。".as_bytes()).map_err(|e| export_write_error("write_all", e))?;
        z.finish().map_err(|e| export_write_error("finish", e))?;
        progress.emit(total_bytes, true, true);
        Ok((files, missing_snapshots, parse > 0 || read_failures > 0 || truncated > 0))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    };
    let (files, missing_snapshots, incomplete) = result?;
    if let Err(e) = fs::rename(&temp, &final_output) {
        let _ = fs::remove_file(&temp);
        return Err(export_write_error("rename", e));
    }
    Ok(DiagnosticExportResult {
        bytes: fs::metadata(&final_output).map(|m| m.len()).unwrap_or(0),
        output_path: final_output.to_string_lossy().into(),
        files,
        mode,
        missing_snapshots,
        incomplete,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::{Cursor, Read};
    #[test]
    fn page_failure_export_keeps_safe_coordinates() {
        for details in [false, true] {
            let mut record = json!({"action":"page-failure","data":{
                "page":"style","visibility":"visible","failureType":"react-update-depth",
                "reactCode":185,"jsFrames":"aBc123_z:12:98765,abcd-AbC:32:123",
                "componentFrames":"private raw frame",
                "stack":"private raw frame","componentStack":"private component"
            }});
            record = crate::diagnostic_collection::sanitize_record(&record, details);
            Share::new(0).clean(&mut record, details);
            assert_eq!(record["data"], json!({
                "page":"style","visibility":"visible","failureType":"react-update-depth",
                "reactCode":185,"jsFrames":"aBc123_z:12:98765,abcd-AbC:32:123"
            }));
        }
    }
    #[test]
    fn log_batches_end_on_complete_records() {
        let first = "中文\n".repeat(EXPORT_PROGRESS_CHUNK_BYTES / 7 + 1);
        let mut input = Cursor::new(format!("{first}末行"));
        let mut buffer = String::new();
        assert_eq!(read_export_log(&mut input, &mut buffer, false).unwrap(), first.len());
        assert_eq!(buffer, first);
        read_export_log(&mut input, &mut buffer, false).unwrap();
        assert_eq!(buffer, "末行");
        assert_eq!(read_export_log(&mut input, &mut buffer, false).unwrap(), 0);
    }

    #[test]
    fn public_and_private_archives_keep_correlations_without_identity() {
        let root = std::env::temp_dir().join(format!("bb-share-{}",uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        for (stream,offset) in [("app",20),("source",10),("render",0)] {
            let record = json!({"t":now-offset,"kind":stream,"sessionId":"launch-SecretX","seq":1,
                "roomId":9247138,"eventId":"SecretX-id","collectionId":if stream=="render" {"other"} else {"SecretX-c"},
                "detailSchemaVersion":1,"requestId":"SecretX-req","action":"verification-required","outcome":"blocked",
                "data":{"source":"account-link","remoteCode":60043,"hasQr":true,"hasLink":false,"durationMs":52,
                    "type":"need_face_auth","model":"SecretX-model","status":"SecretX","windowLabel":"SecretX","userId":9247138},
                "detail":{"text":if stream=="render" {"wrong-collection"} else {"selected body"},
                    "translation":"译文","content":"session SESSDATA=SecretX","message":"SecretX device label",
                    "original":"my-key sk-SecretX12345678901234567","prompt":"SecretX","title":"SecretX","notice":"SecretX"}});
            fs::write(root.join(format!("{stream}-20261215.ndjson")),record.to_string()).unwrap();
        }
        fs::write(root.join("markers-20261215.ndjson"),json!({"kind":"marker","t":now,"note":"SecretX","start":now-200,"end":now}).to_string()).unwrap();
        fs::write(root.join("environment-SecretX.json"),json!({"kind":"app","model":"SecretX","text":"legacy body"}).to_string()).unwrap();
        let mut requests = std::collections::HashSet::new();
        for (mode,consent) in [("24h",false),("24h",true),("full",true)] {
            let private = mode=="24h" && consent;
            let snapshot=json!({"build":"production","buildId":"abcdef012345","environment":{"appVersion":"1.10.2","userAgent":"SecretX","window":{"size":{"width":1280}}},
                "settings":{"general":{"reviewPinnedOwnerRoomIds":[9247138],"uiScale":0.8},"translation":{"model":"SecretX","enabled":true},"voice":{"engineVoices":{"SecretX":"SecretX"}}},
                "diagnostics":{"collection":{"id":"SecretX-c","startedAt":now-100},"flush":{"flushed":3}},
                "featureManifest":{"features":[{"id":"translation","snapshotSchema":{"keys":["settings.translation"]}}],
                    "snapshots":{"translation":{"settings":{"translation":{"model":"SecretX","target":"ja"}}}},"activity":{"translation":{"count":2}}},
                "diagnosticSelection":{"from":now-100,"to":now,"collectionId":"SecretX-c","includeDetails":consent,"note":"SecretX"}});
            let result=export_bundle_from_directory(&root,root.join("test.zip").to_string_lossy().into(),mode.into(),Some(snapshot),None).unwrap();
            let mut zip=zip::ZipArchive::new(File::open(result.output_path).unwrap()).unwrap();
            let mut rows=serde_json::Map::new();
            for i in 0..zip.len(){
                let mut file=zip.by_index(i).unwrap();
                assert_eq!(file.last_modified().unwrap().year(),1980);
                let mut body=String::new();
                file.read_to_string(&mut body).unwrap();
                for bad in ["SecretX","20261215","wrong-collection","legacy body","9247138",&now.to_string()] {
                    assert!(!file.name().contains(bad) && !body.contains(bad));
                }
                if file.name()=="README.txt" {assert_eq!(body.contains("Do not post publicly"),private);continue;}
                let v:Value=serde_json::from_str(&body).unwrap();
                let key=v["kind"].as_str().unwrap_or(file.name()).to_owned();
                if key=="app" && file.name().starts_with("environment-"){continue}
                rows.insert(key,v);
            }
            let app=&rows["app"];
            let source=&rows["source"];
            assert_eq!(app["action"],"verification-required");
            assert_eq!(app["data"]["remoteCode"],60043);
            assert_eq!(app["data"]["durationMs"],52);
            assert_eq!(app["data"]["type"],"need_face_auth");
            assert_eq!(app["data"]["hasQr"],true);
            assert_eq!(app["data"]["source"],"account-link");
            assert_eq!(app["requestId"],source["requestId"]);
            assert!(requests.insert(app["requestId"].as_str().unwrap().to_owned()));
            assert_eq!(app["eventId"],rows["render"]["eventId"]);
            assert_eq!(source["t"].as_i64().unwrap()-app["t"].as_i64().unwrap(),10);
            assert_eq!(app["collectionId"],rows["diagnostics.json"]["collection"]["id"]);
            assert_eq!(app["roomId"],rows["settings.json"]["general"]["reviewPinnedOwnerRoomIds"][0]);
            assert_eq!(rows["marker"]["hasNote"],true);
            assert_eq!(rows["manifest.json"]["lineCount"],5);
            assert_eq!(rows["manifest.json"]["contentPolicy"]["private"],private);
            assert_eq!(rows["feature-manifest.json"]["snapshots"]["translation"]["settings"]["translation"]["target"],"ja");
            assert_eq!(rows["environment.json"]["window"]["size"]["width"],1280);
            assert_eq!(source["detail"]["text"]=="selected body",private);
            assert_eq!(source["detail"]["translation"]=="译文",private);
        }
    }

    #[test]
    fn verification_export_preserves_status_without_credentials() {
        for kind in ["app", "source"] {
            let input = json!({
                "t":2000000000000u64, "kind":kind, "action":"verification-required",
                "requestId":"attempt-1", "collectionId":"c1", "detailSchemaVersion":1,
                "data":{"type":"platform-code","remoteCode":60043,"source":"account-link","hasQr":false,"hasLink":false,
                        "uid":"private","qrCode":"private","verificationUrl":"https://example.invalid/private"},
                "detail":{"status":"opened","qrCode":"private"}
            }).to_string();
            let selection = json!({"collectionId":"c1","includeDetails":kind=="source"});
            let result = filter_selected_records(&input, BundleMode::Full, 2000000000000, false, &selection);
            let value: Value = serde_json::from_str(&result.content).unwrap();
            assert!(value["requestId"].as_str().unwrap().starts_with("ref-"));
            assert_eq!(value["data"]["remoteCode"], 60043);
            assert_eq!(value["data"]["type"], "platform-code");
            assert_eq!(value["data"]["source"], "account-link");
            assert_eq!(value["data"]["hasQr"], false);
            assert_eq!(value["data"]["hasLink"], false);
            assert!(!result.content.contains("private"));
        }
    }

    #[test]
    fn detail_export_requires_matching_collection_and_explicit_content_selection() {
        let input = json!({"t":2000000000000u64,"kind":"source","text":"private text","collectionId":"c1","detailSchemaVersion":1}).to_string();
        let ordinary = filter_selected_records(&input, BundleMode::Full, 2000000000000, false, &Value::Null);
        assert!(!ordinary.content.contains("private text"));
        let selection = json!({"from":1999999999999u64,"to":2000000000001u64,"collectionId":"c1","includeDetails":true});
        let detail = filter_selected_records(&input, BundleMode::Full, 2000000000000, false, &selection);
        assert!(detail.content.contains("private text"));
        let wrong = json!({"collectionId":"c2","includeDetails":true});
        assert!(!filter_selected_records(&input, BundleMode::Full, 2000000000000, false, &wrong).content.contains("private text"));
        let outside = json!({"from":2000000000001u64,"to":2000000001000u64});
        assert_eq!(filter_selected_records(&input, BundleMode::Full, 2000000000000, false, &outside).line_count, 0);
    }
    fn e(n: &str, s: u64, t: u64) -> DiagnosticFileEntry {
        DiagnosticFileEntry::test_entry(n, s, UNIX_EPOCH + Duration::from_secs(t))
    }
    #[test]
    fn nested_redaction() {
        let v=sanitize_export_value(json!({"o":{"refreshToken":"r","csrfToken":"c","idToken":"i","bearerToken":"b","clientSecret":"s","sessionId":"x","accessToken":"y","authorizationHeader":"z","privateKey":"p","apiKey":"a","accessKey":"b","businessKey":7,"authState":"ok","arr":[{"accessKey":"y","ok":1}]},"a":"D:\\x\\a.ogg","u":"\\\\server\\x.wav","p":"/tmp/x"})).unwrap();
        for k in [
            "refreshToken",
            "csrfToken",
            "idToken",
            "bearerToken",
            "clientSecret",
            "sessionId",
            "accessToken",
            "authorizationHeader",
            "privateKey",
            "apiKey",
            "accessKey",
        ] {
            assert!(v["o"].get(k).is_none(), "{k} should be removed")
        }
        assert_eq!(v["o"]["businessKey"], 7);
        assert_eq!(v["o"]["authState"], "ok");
        assert!(v["o"]["arr"][0].get("accessKey").is_none());
        assert!(v.get("a").is_none() && v.get("u").is_none() && v.get("p").is_none())
    }
    #[test]
    fn envelope_session_and_array_exclusions() {
        let input = json!({"t":2000000000000u64,"seq":1,"kind":"source","sessionId":"launch-test",
            "data":{"sessionId":"credential", "arr":["C:\\private\\log", "/tmp/log", "file:///tmp/log", "voice.wav", {"sessionId":"credential", "ok":1}, "safe"]}});
        let filtered = filter_ndjson_with_context(&input.to_string(), BundleMode::Full, 2000000000000, false);
        let value: Value = serde_json::from_str(filtered.content.trim()).unwrap();
        assert!(value["sessionId"].as_str().unwrap().starts_with("ref-"));
        assert!(value["data"].get("sessionId").is_none());
        assert!(value["data"].get("arr").is_none());
        assert!(sanitize_export_value(json!({"sessionId":"launch-test"})).unwrap().get("sessionId").is_none());
    }
    #[test]
    fn export_contract_evidence() {
        let root = std::env::var_os("DIAGNOSTIC_EXPORT_EVIDENCE").map(PathBuf::from).unwrap_or_else(|| {
            std::env::temp_dir().join(format!("danmu-diagnostic-evidence-{}-{}", std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()))
        });
        let logs = root.join("logs");
        fs::create_dir_all(&logs).unwrap();
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        fs::write(logs.join("source-test.ndjson"), format!("{}\n", json!({
            "t":now,"seq":1,"kind":"source","sessionId":"launch-evidence",
            "data":{"sessionId":"credential", "cookie":"private", "paths":["C:\\private\\log", "/tmp/log", "file:///tmp/log", "voice.wav", "safe"]}
        }))).unwrap();
        let mut snapshot = json!({
            "build":"test", "buildId":"test-build",
            "environment":{"os":"test", "paths":["/tmp/log", "safe"]},
            "diagnostics":{"flush":{"failed":1,"flushed":2,"pending":0,"writeFailures":0,"droppedRecords":0,
                "windowFlush":{"requestId":"window-flush-1","complete":false,"incompleteWindows":["gift","display"]}}},
            "featureManifest":{"features":[{"id":"startup-behavior", "snapshotSchema":{"version":1,"keys":["settings.general.startOnBoot"]}}],
                "snapshots":{"startup-behavior":{"settings":{"general":{}}}},"missingSnapshots":[]}
        });
        if let Ok(diagnostics) = std::env::var("DIAGNOSTIC_EXPORT_DIAGNOSTICS") {
            snapshot["diagnostics"] = serde_json::from_str(&diagnostics).unwrap();
        }
        let expected_flush = snapshot["diagnostics"]["flush"].clone();
        let output = root.join("diagnostic.zip");
        let first = export_bundle_from_directory(&logs, output.to_string_lossy().into(), "24h".into(), Some(snapshot.clone()), None).unwrap();
        let second = export_bundle_from_directory(&logs, output.to_string_lossy().into(), "full".into(), Some(snapshot), None).unwrap();
        assert_eq!(first.output_path, output.to_string_lossy());
        assert_eq!(second.output_path, root.join("diagnostic (1).zip").to_string_lossy());
        let dto = serde_json::to_value(&second).unwrap();
        fs::write(root.join("result.json"), serde_json::to_vec_pretty(&dto).unwrap()).unwrap();
        for result in [&first, &second] {
            let mut archive = zip::ZipArchive::new(File::open(&result.output_path).unwrap()).unwrap();
            let mut read = |name: &str| {
                let mut content = String::new();
                archive.by_name(name).unwrap().read_to_string(&mut content).unwrap();
                serde_json::from_str::<Value>(&content).unwrap()
            };
            let manifest = read("manifest.json");
            assert_eq!(manifest["mode"], result.mode);
            assert_eq!(manifest["files"], json!(result.files));
            assert_eq!(manifest["missingSnapshots"], json!(["settings.json", "startup-behavior:settings.general.startOnBoot"]));
            let record = read(result.files.iter().find(|n| n.starts_with("source-")).unwrap());
            assert!(record["sessionId"].as_str().unwrap().starts_with("ref-"));
            assert!(record["data"].get("sessionId").is_none());
            assert!(record["data"].get("cookie").is_none());
            assert!(record["data"].get("paths").is_none());
            let flush = read("diagnostics.json")["flush"].clone();
            let mut expected = expected_flush.clone();
            if let Some(request) = expected.pointer_mut("/windowFlush/requestId") {
                let exported = &flush["windowFlush"]["requestId"];
                assert!(exported.as_str().is_some_and(|s| s.starts_with("ref-")));
                assert_ne!(&*request, exported);
                *request = exported.clone();
            }
            assert_eq!(flush, expected);
            assert!(read("environment.json").get("paths").is_none());
            assert_eq!(read("feature-manifest.json")["missingSnapshots"], json!([{"featureId":"startup-behavior","key":"settings.general.startOnBoot"}]));
            drop(read);
            assert!(archive.by_name("settings.json").is_err());
            for name in &result.files { assert!(archive.by_name(name).is_ok()); }
            println!("ZIP evidence: {} mode={} bytes={} files={} missing={}", result.output_path, result.mode, result.bytes, manifest["files"], manifest["missingSnapshots"]);
        }
        println!("Rust DTO: {}", dto);
        assert_eq!(dto["missing_snapshots"], json!(["settings.json", "startup-behavior:settings.general.startOnBoot"]));
    }
    #[test]
    fn exported_snapshot_gaps_include_fields_removed_by_redaction() {
        let root = std::env::temp_dir().join(format!("danmu-snapshot-gaps-{}-{}", std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&root).unwrap();
        let snapshot = json!({"environment":null, "settings":{}, "diagnostics":{},
            "featureManifest":{"features":[{"id":"voice", "snapshotSchema":{"keys":["runtime.path"]}}],
                "snapshots":{"voice":{"runtime":{"path":"C:\\private\\audio.wav"}}}, "missingSnapshots":[]}});
        let result = export_bundle_from_directory(&root, root.join("bundle.zip").to_string_lossy().into(), "full".into(), Some(snapshot), None).unwrap();
        let dto = serde_json::to_value(result).unwrap();
        assert_eq!(dto["missing_snapshots"], json!(["environment.json", "voice:runtime.path"]));
    }
    #[test]
    fn tts_envelope_preserves_launch_session_without_sequence() {
        let record = json!({"t":2000000000000u64, "kind":"tts", "requestId":"request-1", "provider":"fish", "stage":"complete", "sessionId":"launch-tts"});
        let filtered = filter_ndjson_with_context(&record.to_string(), BundleMode::Full, 2000000000000, false);
        assert!(serde_json::from_str::<Value>(filtered.content.trim()).unwrap()["sessionId"].as_str().unwrap().starts_with("ref-"));
    }
    #[test]
    fn timestamp_counts() {
        let r=filter_ndjson_with_context("{\"timestamp\":2000000000000}\n{\"x\":1}\n{\"timestamp\":2100000000000}\n{\"timestamp\":1900000000000}",BundleMode::Diagnostic24h,2000000000000, false);
        assert_eq!((r.line_count, r.parse_failures, r.discarded), (1, 1, 2))
    }
    #[test]
    fn t_field_and_second_precision_are_supported() {
        let r=filter_ndjson_with_context(
            "{\"t\":1999999999000}\n{\"t\":\"1999999998\"}\n{\"t\":\"not-a-time\"}",
            BundleMode::Diagnostic24h,
            2000000000000,
            false,
        );
        assert_eq!((r.line_count, r.parse_failures, r.discarded), (2, 1, 0))
    }
    #[test]
    fn status_reflects_capacity_and_write_failures() {
        assert_eq!(diagnostic_status(LOG_LIMIT - 1, 0, 0), "healthy");
        assert_eq!(diagnostic_status(LOG_LIMIT, 0, 0), "full");
        assert_eq!(diagnostic_status(0, 0, 1), "degraded");
    }
    #[test]
    fn status_separates_normal_and_detailed_log_limits() {
        assert_eq!(diagnostic_status(0, DETAIL_LIMIT - 1, 0), "healthy");
        assert_eq!(diagnostic_status(0, DETAIL_LIMIT, 0), "full");
        assert_eq!(diagnostic_status(0, 0, 1), "degraded");
    }
    #[test]
    fn webview_runtime_info_has_an_explicit_source() {
        let info = webview_runtime_info();
        assert_eq!(
            info.source,
            if info.version.is_some() {
                "windows-registry"
            } else {
                "unavailable"
            }
        );
        #[cfg(windows)]
        if let Some(version) = info.version {
            assert!(version
                .chars()
                .next()
                .is_some_and(|value| value.is_ascii_digit()));
        }
    }
    #[test]
    fn feature_manifest_reports_nested_missing_snapshot_keys() {
        let snapshot = json!({
            "featureManifest": {
                "features": [{
                    "id": "startup-behavior",
                    "snapshotSchema": {"version": 1, "keys": [
                        "settings.general.startOnBoot",
                        "settings.general.autoConnectOnStartup"
                    ]}
                }],
                "snapshots": {
                    "startup-behavior": {
                        "settings": {
                            "general": {
                                "autoConnectOnStartup": false
                            }
                        }
                    }
                },
                "missingSnapshots": []
            }
        });
        assert_eq!(
            feature_manifest_missing_snapshot_keys(&snapshot),
            vec!["startup-behavior:settings.general.startOnBoot"]
        );
    }
    #[test]
    fn manifest_includes_build_id_and_feature_snapshot_gaps() {
        let snapshot = json!({
            "build": "development",
            "buildId": "abc123-dirty",
            "featureManifest": {
                "features": [{
                    "id": "startup-behavior",
                    "snapshotSchema": {"version": 1, "keys": ["settings.general.startOnBoot"]}
                }],
                "snapshots": {"startup-behavior": {}},
                "missingSnapshots": []
            }
        });
        let missing = feature_manifest_missing_snapshot_keys(&snapshot);
        let value = manifest(
            "24h",
            "development",
            "abc123-dirty",
            vec![],
            missing,
            0,
            0,
            0,
            0,
            0,
            0,
            false,
            0,
            1,
        );
        assert_eq!(value["buildId"], "abc123-dirty");
        assert_eq!(value["missingSnapshots"], json!(["startup-behavior:settings.general.startOnBoot"]));
    }
    #[test]
    fn cleanup_selects_expired_normal_logs_only() {
        let now = UNIX_EPOCH + Duration::from_secs(10 * DAY);
        let x = vec![
            e("app-a.ndjson", LOG_LIMIT, 9 * DAY),
            e("app-b.ndjson", 1, 9 * DAY + 1),
            e("conn-a.ndjson", 300, 4 * DAY),
        ];
        let removed = cleanup_candidates(&x, now);
        assert!(removed.iter().any(|entry| entry.name == "app-a.ndjson"));
        assert!(!removed.iter().any(|entry| entry.name == "conn-a.ndjson"));
    }
    #[test]
    fn volumes_split_at_whole_lines_and_export_all_parts() {
        let root = std::env::temp_dir().join(format!("bb-volume-{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        let logs = root.join("logs");
        let line = format!("{}\n", json!({"t":1,"kind":"app","action":"a".repeat(4000)}));
        append_records(&logs, "app-20261212.ndjson", &line.repeat(1100)).unwrap();
        let files = entries(&logs);
        assert_eq!(files.len(), 2);
        assert!(files.iter().all(|e| e.size <= VOLUME_BYTES));
        let result = export_bundle_from_directory(&logs, root.join("volume.zip").to_string_lossy().into(), "full".into(), None, None).unwrap();
        let mut archive = zip::ZipArchive::new(File::open(result.output_path).unwrap()).unwrap();
        let mut lines = 0;
        for file in &result.files {
            let mut part = String::new();
            archive.by_name(file).unwrap().read_to_string(&mut part).unwrap();
            lines += part.lines().count();
        }
        assert_eq!(lines, 1100);
    }

    #[test]
    #[ignore = "固定速率诊断验收，输入为按流分组的前端写入批次"]
    fn replay_diagnostic_batches() {
        let input = File::open(std::env::var_os("DIAGNOSTIC_REPLAY").unwrap()).unwrap();
        let root = std::env::temp_dir().join(format!("bb-throughput-{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        let logs = root.join("logs");
        let mut represented = 0u64;
        for line in BufReader::new(input).lines() {
            let batch: Value = serde_json::from_str(&line.unwrap()).unwrap();
            append_records(&logs, batch["file"].as_str().unwrap(), batch["lines"].as_str().unwrap()).unwrap();
        }
        let files = entries(&logs);
        for file in &files {
            for line in BufReader::new(File::open(logs.join(&file.name)).unwrap()).lines() {
                let row: Value = serde_json::from_str(&line.unwrap()).unwrap();
                represented += if row["phase"] == "summary" { row["repetitions"].as_u64().unwrap_or(1) } else { 1 };
            }
        }
        let size = files.iter().map(|e| e.size).sum::<u64>();
        println!("records={represented} bytes={size} files={} path={}", files.len(), logs.display());
        assert!(represented > 0);
        let result = export_bundle_from_directory(&logs, root.join("logs.zip").to_string_lossy().into(), "full".into(), None, None).unwrap();
        assert_eq!(files.len(), result.files.iter().filter(|n| n.ends_with(".ndjson")).count());
    }

    #[test]
    #[ignore = "写入超过 64 MiB 的测试卷，验证实际磁盘保留量"]
    fn rollover_under_load() {
        let logs = std::env::temp_dir().join(format!("bb-rollover-{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&logs).unwrap();
        let line = format!("{}\n", json!({"t":2,"kind":"app","action":"x".repeat(4000)}));
        let mut batches = std::collections::BTreeMap::new();
        batches.insert("app-rotation.ndjson".to_owned(), line.repeat(17000));
        append_batches(&logs, batches).unwrap();
        let retained = entries(&logs);
        let bytes = retained.iter().map(|e| e.size).sum::<u64>();
        println!("retained={bytes} volumes={}", retained.len());
        assert!(bytes <= LOG_LIMIT && bytes > LOG_LIMIT - 2 * VOLUME_BYTES);
        assert!(retained.iter().all(|file| file.size <= VOLUME_BYTES));
        assert!(!logs.join("app-rotation.ndjson").exists());
    }

    #[test]
    fn cleanup_rotates_recent_volumes_without_waiting_a_day() {
        let now = UNIX_EPOCH + Duration::from_secs(10 * DAY);
        let files = [
            e("app-20261212.ndjson", VOLUME_BYTES, 10 * DAY - 60),
            e("app-20261212.000001.ndjson", LOG_LIMIT, 10 * DAY),
            e("render-20261212.ndjson", DETAIL_LIMIT, 10 * DAY - 30),
            e("source-20261212.ndjson", 1, 10 * DAY),
        ];
        let removed = cleanup_candidates(&files, now);
        assert_eq!(removed.len(), 1);
        assert_eq!(removed[0].name, files[0].name);
        assert_eq!(select_old_detailed_files(&files, DETAIL_LIMIT, now)[0].name, files[2].name);
    }
    #[test]
    fn detailed_cleanup_keeps_recent_files_and_removes_expired_or_over_limit_files() {
        let now = UNIX_EPOCH + Duration::from_secs(10 * DAY);
        let x = vec![
            e("source-old.ndjson", DETAIL_LIMIT / 2, 6 * DAY),
            e("render-old.ndjson", DETAIL_LIMIT / 2, 6 * DAY + 1),
            e("source-recent.ndjson", 1, 9 * DAY),
        ];
        let removed = select_old_detailed_files(&x, DETAIL_LIMIT, now);
        assert_eq!(removed.len(), 2);
        assert!(removed.iter().any(|entry| entry.name == "source-old.ndjson"));
        assert!(removed.iter().any(|entry| entry.name == "render-old.ndjson"));
        assert!(!removed.iter().any(|entry| entry.name == "source-recent.ndjson"));
    }
    #[test]
    fn recent_export_includes_source_and_render_streams() {
        let files = select_bundle_files(
            BundleMode::Diagnostic24h,
            &[
                e("app-20260914.ndjson", 1, 10 * DAY),
                e("source-20260914.ndjson", 1, 10 * DAY),
                e("render-20260914.ndjson", 1, 10 * DAY),
            ],
        );
        assert!(files.iter().any(|name| name == "source-20260914.ndjson"));
        assert!(files.iter().any(|name| name == "render-20260914.ndjson"));
    }
    #[test]
    fn manifest_fields() {
        let m = manifest("24h", "test-build", "test-build-id", vec![], vec!["settings.json".into()], 1, 2, 3, 4, 5, 6, true, 8, 9);
        assert_eq!(m["build"], "test-build");
        assert_eq!(m["buildId"], "test-build-id");
        assert_eq!(m["missingSnapshots"], json!(["settings.json"]));
        assert_eq!(m["mode"], "24h");
        assert_eq!(m["bundleScope"], "diagnostics-24h");
        assert_eq!(m["sourceRenderBoundary"], "recent-24h");
        assert_eq!(m["timeRangeStart"], -86400000);
        assert_eq!(m["timeRangeEnd"], 0);
        assert_eq!(m["export"]["phase"], "complete");
        assert_eq!(m["export"]["startedAt"], 0);
        assert_eq!(m["export"]["endedAt"], 1);
        for k in [
            "version",
            "build",
            "buildId",
            "mode",
            "bundleScope",
            "timeRange",
            "timeRangeStart",
            "timeRangeEnd",
            "includedStreams",
            "sourceRenderBoundary",
            "files",
            "missingSnapshots",
            "lineCount",
            "parseFailures",
            "readFailures",
            "writeFailures",
            "discarded",
            "truncated",
            "abnormalExit",
            "export",
        ] {
            assert!(m.get(k).is_some())
        }
    }
    #[test]
    fn manifest_uses_export_failures_and_successful_files() {
        let m = manifest(
            "full",
            "production",
            "production-build-id",
            vec!["app-ok.ndjson".into()],
            vec![],
            2,
            1,
            2,
            4,
            3,
            0,
            false,
            8,
            9,
        );
        assert_eq!(m["files"], json!(["app-ok.ndjson"]));
        assert_eq!(m["readFailures"], 2);
        assert_eq!(m["writeFailures"], 4)
    }
    #[test]
    fn snapshot_entries_are_written_to_zip_and_redacted() {
        let snapshot = json!({
            "environment": {"appVersion": "0.1.1", "audioPath": "D:\\secret\\voice.wav", "apiKey": "secret"},
            "settings": {"engine": "fish-audio", "endpoint": "https://example.test/tts"},
            "diagnostics": {"healthBeforeFlush": {"pending": 1, "accessToken": "secret"}, "flush": {"flushed": 3}},
            "featureManifest": {"version": 1, "features": [], "snapshots": {"voice": {"apiKey": "secret", "enabled": true}}, "missingSnapshots": []}
        });
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::<u8>::new()));
        let mut files = Vec::new();
        write_snapshot_entries(&mut zip, &snapshot, zip::write::SimpleFileOptions::default(), &mut files).unwrap();
        let bytes = zip.finish().unwrap().into_inner();
        assert_eq!(files, vec!["environment.json", "settings.json", "diagnostics.json", "feature-manifest.json"]);

        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        let mut environment = String::new();
        archive.by_name("environment.json").unwrap().read_to_string(&mut environment).unwrap();
        let environment: Value = serde_json::from_str(&environment).unwrap();
        assert_eq!(environment["appVersion"], "0.1.1");
        assert!(environment.get("audioPath").is_none());
        assert!(environment.get("apiKey").is_none());

        let mut diagnostics = String::new();
        archive.by_name("diagnostics.json").unwrap().read_to_string(&mut diagnostics).unwrap();
        let diagnostics: Value = serde_json::from_str(&diagnostics).unwrap();
        assert_eq!(diagnostics["flush"]["flushed"], 3);
        assert!(diagnostics["healthBeforeFlush"].get("accessToken").is_none());

        let mut feature_manifest = String::new();
        archive.by_name("feature-manifest.json").unwrap().read_to_string(&mut feature_manifest).unwrap();
        let feature_manifest: Value = serde_json::from_str(&feature_manifest).unwrap();
        assert_eq!(feature_manifest["version"], 1);
        assert!(feature_manifest["snapshots"]["voice"].get("apiKey").is_none());
    }
    #[test]
    fn feature_manifest_snapshot_file_is_repaired_at_export_boundary() {
        let snapshot = json!({
            "featureManifest": {
                "version": 1,
                "features": [{
                    "id": "startup-behavior",
                    "snapshotSchema": {"version": 1, "keys": ["settings.general.startOnBoot"]}
                }],
                "snapshots": {"startup-behavior": {}},
                "missingSnapshots": []
            }
        });
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::<u8>::new()));
        let mut files = Vec::new();
        write_snapshot_entries(&mut zip, &snapshot, zip::write::SimpleFileOptions::default(), &mut files).unwrap();
        let bytes = zip.finish().unwrap().into_inner();
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        let mut content = String::new();
        archive.by_name("feature-manifest.json").unwrap().read_to_string(&mut content).unwrap();
        let manifest: Value = serde_json::from_str(&content).unwrap();
        assert_eq!(
            manifest["missingSnapshots"],
            json!([{"featureId": "startup-behavior", "key": "settings.general.startOnBoot"}])
        );
    }
    #[test]
    fn marker_export_status_distinguishes_complete_and_incomplete_collection() {
        let marker = "{\"timestamp\":500000000000,\"kind\":\"marker\",\"markedAt\":500000000000,\"start\":499999880000,\"end\":500000180000,\"status\":\"collecting\"}";
        let complete = filter_ndjson_with_context(marker, BundleMode::Diagnostic24h, 500000180000, false);
        let incomplete = filter_ndjson_with_context(marker, BundleMode::Diagnostic24h, 500000100000, false);
        let abnormal = filter_ndjson_with_context(marker, BundleMode::Diagnostic24h, 500000200000, true);
        assert_eq!(serde_json::from_str::<Value>(complete.content.trim()).unwrap()["status"], "complete");
        assert_eq!(serde_json::from_str::<Value>(incomplete.content.trim()).unwrap()["status"], "incomplete");
        assert_eq!(serde_json::from_str::<Value>(abnormal.content.trim()).unwrap()["status"], "incomplete");
    }
    #[test]
    fn export_write_errors_name_stage_and_per_export_counter() {
        let error = export_write_error("rename", "destination exists");
        assert!(error.contains("writeFailures=1"));
        assert!(error.contains("stage=rename"));
    }

    #[test]
    fn existing_output_gets_numeric_suffix_without_overwrite() {
        let root = std::env::temp_dir().join(format!("danmu-export-test-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let output = root.join("diagnostic.zip");
        File::create(&output).unwrap();
        let first = next_available_export_path(&output);
        assert_eq!(first, root.join("diagnostic (1).zip"));
        File::create(&first).unwrap();
        let second = next_available_export_path(&output);
        assert_eq!(second, root.join("diagnostic (2).zip"));
        let _ = fs::remove_dir_all(root);
    }
}
