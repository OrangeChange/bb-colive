#[path = "live_control_launcher.rs"]
mod launcher;
#[path = "live_control_icons.rs"]
mod icons;

#[tauri::command]
pub async fn live_control_launch_icon(target: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || icons::launch_icon(&target))
        .await
        .ok()
        .flatten()
}
#[cfg(windows)]
#[path = "live_control_process.rs"]
mod process;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    io::Write,
    net::{TcpStream, ToSocketAddrs},
    path::Path,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::Emitter;
use tungstenite::{stream::MaybeTlsStream, Message, WebSocket};

type ObsSocket = WebSocket<MaybeTlsStream<TcpStream>>;
#[derive(Default)]
pub struct LiveControlState {
    obs: Arc<Mutex<Option<ObsSocket>>>,
    downloads:
        Mutex<std::collections::HashMap<String, std::sync::Arc<std::sync::atomic::AtomicBool>>>,
}
#[derive(Deserialize)]
pub struct ObsConnectionSettings {
    pub host: String,
    pub port: u16,
    pub password: String,
}
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LaunchCandidate {
    pub name: String,
    pub target: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolved_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub app_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub args: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub working_directory: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub process_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background: Option<bool>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchItem {
    pub target: String,
    pub args: String,
    pub working_directory: String,
}

fn read_obs(socket: &mut ObsSocket, deadline: Instant) -> Result<Value, String> {
    loop {
        if Instant::now() >= deadline {
            return Err(ui_text!("backend.live_control.obsTimeout").into());
        }
        match socket
            .read()
            .map_err(|_| ui_text!("backend.live_control.obsReconnect").to_string())?
        {
            Message::Text(text) => {
                return serde_json::from_str(text.as_ref())
                    .map_err(|_| ui_text!("backend.live_control.obsInvalidResponse").into())
            }
            Message::Ping(bytes) => {
                socket
                    .send(Message::Pong(bytes))
                    .map_err(|_| ui_text!("backend.live_control.obsDisconnected").to_string())?;
            }
            Message::Close(_) => return Err(ui_text!("backend.live_control.obsReconnect").into()),
            _ => {}
        }
    }
}
fn obs_rpc(socket: &mut ObsSocket, request_type: &str, data: Value) -> Result<Value, String> {
    let id = uuid::Uuid::new_v4().to_string();
    socket
        .send(Message::Text(
            json!({"op":6,"d":{"requestType":request_type,"requestId":id,"requestData":data}})
                .to_string()
                .into(),
        ))
        .map_err(|_| ui_text!("backend.live_control.obsReconnect").to_string())?;
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let response = read_obs(socket, deadline)?;
        if response["op"] == 7 && response["d"]["requestId"] == id {
            let d = &response["d"];
            if d["requestStatus"]["result"] != true {
                return Err(ui_format!(
                    "backend.live_control.obsFailed",
                    d["requestStatus"]["code"],
                    d["requestStatus"]["comment"]
                        .as_str()
                        .unwrap_or(ui_text!("backend.live_control.obsCheckState"))
                ));
            }
            return Ok(d.get("responseData").cloned().unwrap_or(json!({})));
        }
    }
}
#[tauri::command]
pub async fn live_control_obs_connect(
    state: tauri::State<'_, LiveControlState>,
    settings: ObsConnectionSettings,
) -> Result<Value, String> {
    let obs = state.obs.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = obs
            .lock()
            .map_err(|_| ui_text!("backend.live_control.obsState").to_string())?;
        if let Some(mut old) = slot.take() {
            let _ = old.close(None);
        }
        let (socket, version) = connect_obs(settings)?;
        *slot = Some(socket);
        Ok(version)
    })
    .await
    .map_err(|_| ui_text!("backend.live_control.obsConnectTask").to_string())?
}
fn connect_obs(settings: ObsConnectionSettings) -> Result<(ObsSocket, Value), String> {
    let host = settings
        .host
        .trim()
        .trim_start_matches("ws://")
        .trim_end_matches('/');
    if host.is_empty() || host.contains('/') || host.contains('@') {
        return Err(ui_text!("backend.live_control.obsHost").into());
    }
    let addresses = (host.trim_matches(['[', ']']), settings.port)
        .to_socket_addrs()
        .map_err(|_| ui_text!("backend.live_control.obsAddress").to_string())?;
    let stream = addresses
        .filter_map(|addr| TcpStream::connect_timeout(&addr, Duration::from_secs(5)).ok())
        .next()
        .ok_or(ui_text!("backend.live_control.obsConnect"))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    stream
        .set_write_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    let url = format!(
        "ws://{}:{}",
        if host.contains(':') && !host.starts_with('[') {
            format!("[{host}]")
        } else {
            host.to_string()
        },
        settings.port
    );
    let (mut socket, _) = tungstenite::client(url, MaybeTlsStream::Plain(stream))
        .map_err(|_| ui_text!("backend.live_control.obsHandshake").to_string())?;
    let hello = read_obs(&mut socket, Instant::now() + Duration::from_secs(10))?;
    if hello["op"] != 0 {
        return Err(ui_text!("backend.live_control.obsV5").into());
    }
    let mut identify = json!({"rpcVersion":1,"eventSubscriptions":0});
    if let Some(auth) = hello["d"].get("authentication") {
        let salt = auth["salt"]
            .as_str()
            .ok_or(ui_text!("backend.live_control.obsAuthResponse"))?;
        let challenge = auth["challenge"]
            .as_str()
            .ok_or(ui_text!("backend.live_control.obsAuthResponse"))?;
        let secret = STANDARD.encode(Sha256::digest(
            format!("{}{salt}", settings.password).as_bytes(),
        ));
        identify["authentication"] =
            json!(STANDARD.encode(Sha256::digest(format!("{secret}{challenge}").as_bytes())));
    }
    socket
        .send(Message::Text(
            json!({"op":1,"d":identify}).to_string().into(),
        ))
        .map_err(|_| ui_text!("backend.live_control.obsPassword").to_string())?;
    if read_obs(&mut socket, Instant::now() + Duration::from_secs(10))?["op"] != 2 {
        return Err(ui_text!("backend.live_control.obsPassword").into());
    }
    let version = obs_rpc(&mut socket, "GetVersion", json!({}))?;
    Ok((socket, version))
}
#[tauri::command]
pub async fn live_control_obs_disconnect(
    state: tauri::State<'_, LiveControlState>,
) -> Result<(), String> {
    let obs = state.obs.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(mut socket) = obs
            .lock()
            .map_err(|_| ui_text!("backend.live_control.obsState").to_string())?
            .take()
        {
            let _ = socket.close(None);
        }
        Ok(())
    })
    .await
    .map_err(|_| ui_text!("backend.live_control.obsDisconnectFailed").to_string())?
}
#[tauri::command]
pub async fn live_control_obs_request(
    state: tauri::State<'_, LiveControlState>,
    request_type: String,
    request_data: Option<Value>,
) -> Result<Value, String> {
    let obs = state.obs.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = obs
            .lock()
            .map_err(|_| ui_text!("backend.live_control.obsState").to_string())?;
        let result = obs_rpc(
            slot.as_mut()
                .ok_or(ui_text!("backend.live_control.obsConnectFirst"))?,
            &request_type,
            request_data.unwrap_or(json!({})),
        );
        // A rejected OBS operation leaves the connection usable; I/O failures close it.
        if result.as_ref().err().is_some_and(|e| {
            e.contains(ui_text!("backend.live_control.obsDisconnected"))
                || e.contains(ui_text!("backend.live_control.obsTimeout"))
                || e.contains(ui_text!("backend.live_control.obsInvalidResponse"))
        }) {
            *slot = None;
        }
        result
    })
    .await
    .map_err(|_| ui_text!("backend.live_control.obsRequestTask").to_string())?
}

#[cfg(windows)]
fn powershell(script: &str, target: Option<&str>) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    let mut command = std::process::Command::new("powershell.exe");
    command
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(0x08000000);
    if let Some(target) = target {
        command.env("BB_LIVE_TARGET", target);
    }
    let output = command.output().map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(ui_text!("backend.live_control.programInfo").into());
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .trim_start_matches('\u{feff}')
        .trim()
        .to_string())
}
fn candidate(target: &str) -> LaunchCandidate {
    LaunchCandidate {
        name: Path::new(target)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(target)
            .to_string(),
        target: target.into(),
        kind: launcher::target_kind(target).into(),
        resolved_path: None,
        app_id: None,
        args: None,
        working_directory: None,
        process_name: None,
        background: None,
    }
}
fn inspect_launch_target(target: String) -> Result<LaunchCandidate, String> {
    inspect_target(target, true)
}
fn inspect_target(target: String, _read_name: bool) -> Result<LaunchCandidate, String> {
    let target = target.trim().trim_matches('"');
    if target.is_empty() {
        return Err(ui_text!("backend.live_control.chooseTarget").into());
    }
    let mut result = candidate(target);
    if result.kind == "url" {
        result.name = target.into();
        return Ok(result);
    }
    if let Some(id) = target.strip_prefix("shell:AppsFolder\\") {
        if id.trim().is_empty() {
            return Err(ui_text!("backend.live_control.emptyAppId").into());
        }
        result.kind = "application".into();
        result.app_id = Some(id.into());
        return Ok(result);
    }
    if !Path::new(target).exists() {
        return Err(ui_text!("backend.live_control.missingTarget").into());
    }
    #[cfg(windows)]
    if target.to_ascii_lowercase().ends_with(".lnk")
        || (_read_name && target.to_ascii_lowercase().ends_with(".exe"))
    {
        let script = format!(
            "{}\nRead-Candidate $env:BB_LIVE_TARGET '' | ConvertTo-Json -Compress",
            launcher::CANDIDATE_SCRIPT
        );
        return serde_json::from_str(&powershell(&script, Some(target))?)
            .map_err(|_| ui_text!("backend.live_control.shortcut").to_string());
    }
    if target.to_ascii_lowercase().ends_with(".exe") {
        result.resolved_path = Some(target.into());
    }
    Ok(result)
}
fn get_running_launch_items(_details: bool) -> Result<Vec<LaunchCandidate>, String> {
    #[cfg(windows)]
    {
        if !_details {
            return process::running_executable_paths()
                .map(|paths| {
                    paths
                        .into_iter()
                        .map(|path| {
                            let mut item = candidate(&path);
                            item.kind = "application".into();
                            item.resolved_path = Some(path);
                            item
                        })
                        .collect()
                })
                .map_err(|_| ui_text!("backend.live_control.runningApps").to_string());
        }
        let text = powershell(
            r#"[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); ConvertTo-Json -InputObject @(Get-Process | ForEach-Object {[pscustomobject]@{name=$_.ProcessName;pid=$_.Id;background=($_.MainWindowHandle -eq 0)}}) -Compress"#,
            None,
        )?;
        #[derive(Deserialize)]
        struct RunningProcess {
            name: String,
            pid: u32,
            background: bool,
        }
        let processes: Vec<RunningProcess> = serde_json::from_str(&text)
            .map_err(|_| ui_text!("backend.live_control.runningApps").to_string())?;
        let mut items: Vec<LaunchCandidate> = processes
            .into_iter()
            .filter_map(|entry| {
                process::process_image_path(entry.pid).map(|path| {
                    let mut item = candidate(&path);
                    item.kind = "application".into();
                    item.resolved_path = Some(path);
                    item.process_name = Some(entry.name);
                    item.background = Some(entry.background);
                    item
                })
            })
            .collect();
        items.sort_by_key(|item| (item.target.to_lowercase(), item.background.unwrap_or(true)));
        items.dedup_by(|a, b| a.target.eq_ignore_ascii_case(&b.target));
        let input = serde_json::to_string(&items).map_err(|e| e.to_string())?;
        let text = powershell(
            r#"
[Console]::OutputEncoding=[Text.UTF8Encoding]::new()
$items=ConvertFrom-Json $env:BB_LIVE_TARGET
$installedNames=@{}
$shortcutShell=New-Object -ComObject WScript.Shell
$roots=@([Environment]::GetFolderPath('CommonStartMenu'),[Environment]::GetFolderPath('StartMenu'))
foreach($root in $roots) {
    Get-ChildItem -LiteralPath $root -Filter *.lnk -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
        try {
            $shortcut=$shortcutShell.CreateShortcut($_.FullName)
            if ($shortcut.TargetPath -and !$shortcut.Arguments) {$installedNames[$shortcut.TargetPath]=$_.BaseName}
        } catch {}
    }
}
foreach($item in $items) {
    if ($installedNames.ContainsKey($item.target)) {
        $item.name=$installedNames[$item.target]
        $item.background=$false
    }
    try {
        $version=[Diagnostics.FileVersionInfo]::GetVersionInfo($item.target)
        if ($version.ProductName) {$item.name=$version.ProductName}
        elseif ($version.FileDescription) {$item.name=$version.FileDescription}
    } catch {}
}
ConvertTo-Json -InputObject @($items) -Compress
"#,
            Some(&input),
        )?;
        let mut items: Vec<LaunchCandidate> = serde_json::from_str(&text)
            .map_err(|_| ui_text!("backend.live_control.runningApps").to_string())?;
        items.sort_by_key(|item| (item.background.unwrap_or(true), item.name.to_lowercase()));
        return Ok(items);
    }
    #[cfg(not(windows))]
    Ok(vec![])
}
fn get_installed_launch_items() -> Result<Vec<LaunchCandidate>, String> {
    #[cfg(windows)]
    {
        let script = format!(
            r#"{}
$roots=@([Environment]::GetFolderPath('CommonStartMenu'),[Environment]::GetFolderPath('StartMenu'))
$items=@(foreach($root in $roots){{Get-ChildItem -LiteralPath $root -Filter *.lnk -Recurse -ErrorAction SilentlyContinue | ForEach-Object {{$entry=$_; try {{Read-Candidate $entry.FullName $entry.BaseName}} catch {{[pscustomobject]@{{name=$entry.BaseName;target=$entry.FullName;kind='application'}}}} }} }})
$items+=@(Get-StartApps -ErrorAction SilentlyContinue | ForEach-Object {{[pscustomobject]@{{name=$_.Name;target=('shell:AppsFolder\'+$_.AppID);kind='application';appId=$_.AppID}}}})
ConvertTo-Json -InputObject @($items) -Compress
"#,
            launcher::CANDIDATE_SCRIPT
        );
        let text = powershell(&script, None)?;
        if text.is_empty() {
            return Ok(vec![]);
        }
        let mut items: Vec<LaunchCandidate> = serde_json::from_str(&text)
            .map_err(|_| ui_text!("backend.live_control.installedApps").to_string())?;
        items.sort_by_key(|i| i.name.to_lowercase());
        let mut seen = std::collections::HashSet::new();
        items.retain(|item| {
            seen.insert((
                item.target.to_lowercase(),
                item.args.clone().unwrap_or_default(),
                item.working_directory
                    .clone()
                    .unwrap_or_default()
                    .to_lowercase(),
            ))
        });
        return Ok(items);
    }
    #[cfg(not(windows))]
    Ok(vec![])
}
fn launch_item(item: LaunchItem, mark: impl Fn(&'static str)) -> Result<Value, String> {
    mark("inspect-target");
    let inspected = inspect_target(item.target.clone(), false)?;
    let identity = inspected.target.clone();
    let arguments = [inspected.args.as_deref().unwrap_or(""), item.args.as_str()]
        .into_iter()
        .filter(|args| !args.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let configured_directory = if item.working_directory.is_empty() {
        inspected.working_directory.as_deref().unwrap_or("")
    } else {
        &item.working_directory
    };
    if identity.to_ascii_lowercase().ends_with(".exe") {
        #[cfg(windows)]
        let paths = {
            mark("process-scan");
            process::running_executable_paths().map_err(|e| e.to_string())?
        };
        #[cfg(not(windows))]
        let paths = Vec::new();
        if launcher::already_running(&identity, &arguments, &paths) {
            return Ok(json!({"status":"already-running","target":inspected.target}));
        }
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::{
            Foundation::CloseHandle,
            System::Threading::GetProcessId,
            UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW},
        };
        let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
        mark("prepare-shell");
        let ps1 = inspected.target.to_ascii_lowercase().ends_with(".ps1");
        let file = wide(if ps1 {
            "powershell.exe"
        } else {
            &inspected.target
        });
        let parameters = wide(&if ps1 {
            format!("-NoProfile -File \"{}\" {}", inspected.target, arguments)
        } else {
            arguments.clone()
        });
        let working_directory =
            launcher::working_directory(&inspected.target, configured_directory);
        let directory = working_directory.as_deref().map(wide);
        let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS;
        info.lpFile = file.as_ptr();
        info.lpParameters = parameters.as_ptr();
        info.lpDirectory = directory
            .as_ref()
            .map_or(std::ptr::null(), |value| value.as_ptr());
        info.nShow = 1;
        mark("shell-execute");
        if unsafe { ShellExecuteExW(&mut info) } == 0 {
            return Err(ui_format!(
                "backend.live_control.launchFailed",
                std::io::Error::last_os_error()
            ));
        }
        mark("process-handle");
        let pid = if info.hProcess.is_null() {
            None
        } else {
            let pid = unsafe { GetProcessId(info.hProcess) };
            unsafe { CloseHandle(info.hProcess) };
            Some(pid)
        };
        return Ok(
            json!({"status":if inspected.kind=="application" {"started"}else{"opened"},"target":item.target,"pid":pid}),
        );
    }
    #[cfg(not(windows))]
    Err(ui_text!("backend.live_control.unsupportedPlatform").into())
}
#[tauri::command]
pub async fn live_control_download_replay_file(
    app: tauri::AppHandle,
    state: tauri::State<'_, LiveControlState>,
    url: String,
    path: String,
    task_id: String,
) -> Result<Value, String> {
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut downloads = state
            .downloads
            .lock()
            .map_err(|_| ui_text!("backend.live_control.downloadState").to_string())?;
        if downloads.contains_key(&task_id) {
            return Err(ui_text!("backend.live_control.alreadyDownloading").into());
        }
        downloads.insert(task_id.clone(), cancel.clone());
    }
    let mut received = 0u64;
    let result=async {
    let url=reqwest::Url::parse(&url).map_err(|_|ui_text!("backend.live_control.downloadUrl").to_string())?;
    if !matches!(url.scheme(),"http"|"https") {return Err(ui_text!("backend.live_control.downloadUrl").into());}
    let client=reqwest::Client::builder().user_agent("Mozilla/5.0").connect_timeout(Duration::from_secs(20)).build().map_err(|e|e.to_string())?;
    let mut response=tokio::select!{
        response=tokio::time::timeout(Duration::from_secs(30),client.get(url).send())=>response.map_err(|_|ui_text!("backend.live_control.downloadConnectTimeout").to_string())?.map_err(|e|e.without_url().to_string())?.error_for_status().map_err(|e|ui_format!("backend.live_control.downloadHttp", status = e.status().map(|status|status.as_u16()).unwrap_or(0)))?,
        _=async{while !cancel.load(Ordering::Relaxed){tokio::time::sleep(Duration::from_millis(100)).await;}}=>return Err(ui_text!("backend.live_control.downloadCancelled").to_string()),
    };
    let total=response.content_length();
    // Do not overwrite an existing recording or a previous download.
    let mut file=std::fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e|if e.kind()==std::io::ErrorKind::AlreadyExists {ui_text!("backend.live_control.downloadExists").to_string()}else{ui_format!("backend.live_control.createDownload", e = e)})?;
    let mut bytes=0u64;let mut last=Instant::now();
    loop {
        if cancel.load(Ordering::Relaxed){return Err(ui_text!("backend.live_control.downloadCancelledPartial").to_string());}
        let chunk=tokio::select! {
            chunk=tokio::time::timeout(Duration::from_secs(60),response.chunk())=>chunk.map_err(|_|ui_text!("backend.live_control.downloadTimeoutPartial").to_string())?.map_err(|e|ui_format!("backend.live_control.downloadInterrupted", e = e.without_url()))?,
            _=async{while !cancel.load(Ordering::Relaxed){tokio::time::sleep(Duration::from_millis(100)).await;}}=>return Err(ui_text!("backend.live_control.downloadCancelledPartial").to_string()),
        };
        let Some(chunk)=chunk else {break;};
        file.write_all(&chunk).map_err(|e|ui_format!("backend.live_control.saveReplay", e = e))?;bytes+=chunk.len() as u64;received=bytes;
        if last.elapsed()>=Duration::from_millis(200) {let _=app.emit("live-control:download-progress",json!({"taskId":task_id,"received":bytes,"total":total,"status":"downloading"}));last=Instant::now();}
    }
    file.flush().map_err(|e|e.to_string())?;
    let _=app.emit("live-control:download-progress",json!({"taskId":task_id,"received":bytes,"total":total,"status":"completed"}));
    Ok(json!({"bytes":bytes}))
    }.await;
    state
        .downloads
        .lock()
        .map_err(|_| ui_text!("backend.live_control.downloadState").to_string())?
        .remove(&task_id);
    if let Err(ref error) = result {
        let _=app.emit("live-control:download-progress",json!({"taskId":task_id,"received":received,"status":if cancel.load(Ordering::Relaxed){"cancelled"}else{"failed"},"error":error}));
    }
    result
}
#[tauri::command]
pub fn live_control_cancel_replay_download(
    state: tauri::State<'_, LiveControlState>,
    task_id: String,
) -> Result<(), String> {
    if let Some(cancel) = state
        .downloads
        .lock()
        .map_err(|_| ui_text!("backend.live_control.downloadState").to_string())?
        .get(&task_id)
    {
        cancel.store(true, std::sync::atomic::Ordering::Relaxed);
    }
    Ok(())
}
fn get_obs_local_collections() -> Vec<Value> {
    let Some(appdata) = std::env::var_os("APPDATA") else {
        return vec![];
    };
    let root = std::path::PathBuf::from(appdata).join("obs-studio/basic/scenes");
    let Ok(entries) = std::fs::read_dir(root) else {
        return vec![];
    };
    let mut result = vec![];
    for entry in entries.flatten() {
        if entry.path().extension().is_none_or(|ext| ext != "json") {
            continue;
        }
        let Ok(bytes) = std::fs::read(entry.path()) else {
            continue;
        };
        let Ok(data) = serde_json::from_slice::<Value>(&bytes) else {
            continue;
        };
        let Some(name) = data["name"].as_str() else {
            continue;
        };
        let scenes = data["scene_order"]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|scene| scene["name"].as_str())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        result.push(json!({"name":name,"scenes":scenes}));
    }
    result.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    #[test]
    fn authenticated_connection_reuses_socket_and_keeps_rejected_request_usable() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut ws = tungstenite::accept(stream).unwrap();
            ws.send(Message::Text(json!({"op":0,"d":{"rpcVersion":1,"authentication":{"salt":"salt","challenge":"challenge"}}}).to_string().into())).unwrap();
            let identify: Value =
                serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
            assert_eq!(identify["op"], 1);
            assert_eq!(
                identify["d"]["authentication"],
                "39cfhx7et2iyoMZvoQ6o3OPLNSKgtMmy48GQ7jnvsdE="
            );
            assert!(identify.to_string().find("secret").is_none());
            ws.send(Message::Text(
                json!({"op":2,"d":{"negotiatedRpcVersion":1}})
                    .to_string()
                    .into(),
            ))
            .unwrap();
            for (request_type, success, data) in [
                ("GetVersion", true, json!({"obsVersion":"32.0.0"})),
                ("SetCurrentProgramScene", false, json!({})),
                ("GetStats", true, json!({"cpuUsage":2.5})),
            ] {
                let request: Value =
                    serde_json::from_str(ws.read().unwrap().to_text().unwrap()).unwrap();
                assert_eq!(request["d"]["requestType"], request_type);
                ws.send(Message::Text(
                    json!({"op":5,"d":{"eventType":"Ignored"}})
                        .to_string()
                        .into(),
                ))
                .unwrap();
                ws.send(Message::Text(json!({"op":7,"d":{"requestId":"another-request","requestStatus":{"result":true},"responseData":{}}}).to_string().into())).unwrap();
                ws.send(Message::Text(json!({"op":7,"d":{"requestId":request["d"]["requestId"],"requestStatus":{"result":success,"code":if success {100}else{600},"comment":"scene missing"},"responseData":data}}).to_string().into())).unwrap();
            }
        });
        let (mut socket, version) = connect_obs(ObsConnectionSettings {
            host: "127.0.0.1".into(),
            port,
            password: "secret".into(),
        })
        .unwrap();
        assert_eq!(version["obsVersion"], "32.0.0");
        assert!(obs_rpc(
            &mut socket,
            "SetCurrentProgramScene",
            json!({"sceneName":"missing"})
        )
        .unwrap_err()
        .contains("600"));
        assert_eq!(
            obs_rpc(&mut socket, "GetStats", json!({})).unwrap()["cpuUsage"],
            2.5
        );
        server.join().unwrap();
        assert!(obs_rpc(&mut socket, "GetStats", json!({})).is_err());
    }
}

#[tauri::command]
pub async fn live_control_inspect_launch_target(target: String) -> Result<LaunchCandidate, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_launch_target(target))
        .await
        .map_err(|_| ui_text!("backend.live_control.readTarget").to_string())?
}
#[tauri::command]
pub async fn live_control_get_running_launch_items(
    details: Option<bool>,
) -> Result<Vec<LaunchCandidate>, String> {
    tauri::async_runtime::spawn_blocking(move || get_running_launch_items(details.unwrap_or(true)))
        .await
        .map_err(|_| ui_text!("backend.live_control.readRunning").to_string())?
}
#[tauri::command]
pub async fn live_control_get_installed_launch_items() -> Result<Vec<LaunchCandidate>, String> {
    tauri::async_runtime::spawn_blocking(get_installed_launch_items)
        .await
        .map_err(|_| ui_text!("backend.live_control.readInstalled").to_string())?
}
#[tauri::command]
pub async fn live_control_launch_item(
    item: LaunchItem,
    timing: tauri::ipc::Channel<Value>,
) -> Result<Value, String> {
    let started = Instant::now();
    let mark = move |phase: &'static str| {
        let _ = timing.send(json!({"phase": phase, "elapsedMs": started.elapsed().as_millis()}));
    };
    mark("worker-queue");
    tauri::async_runtime::spawn_blocking(move || {
        let result = launch_item(item, &mark);
        mark("worker-return");
        result
    })
        .await
        .map_err(|_| ui_text!("backend.live_control.launchTask").to_string())?
}
#[tauri::command]
pub async fn live_control_get_obs_local_collections() -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(get_obs_local_collections)
        .await
        .map_err(|_| ui_text!("backend.live_control.readCollections").to_string())
}

#[cfg(all(test, windows))]
mod startup_identity_tests {
    use super::*;

    #[test]
    fn launch_timing_reports_only_stage_and_clock_even_on_error() {
        let (send, receive) = std::sync::mpsc::channel();
        let channel = tauri::ipc::Channel::new(move |message| {
            let tauri::ipc::InvokeResponseBody::Json(body) = message else { panic!("expected JSON") };
            send.send(serde_json::from_str::<Value>(&body).unwrap()).unwrap();
            Ok(())
        });
        let item = LaunchItem {
            target: String::new(),
            args: "private-argument".into(),
            working_directory: "private-directory".into(),
        };
        assert!(tauri::async_runtime::block_on(live_control_launch_item(item, channel)).is_err());
        let records: Vec<_> = receive.try_iter().collect();
        assert_eq!(records.iter().map(|v| v["phase"].as_str().unwrap()).collect::<Vec<_>>(),
                   ["worker-queue", "inspect-target", "worker-return"]);
        assert!(records.iter().all(|v| v.as_object().unwrap().len() == 2 && v["elapsedMs"].is_u64()));
        assert!(records.windows(2).all(|pair| pair[0]["elapsedMs"].as_u64() <= pair[1]["elapsedMs"].as_u64()));
    }

    #[test]
    fn ordinary_shortcut_inspection_preserves_target_arguments_and_directory() {
        let directory = std::env::temp_dir().join(format!("bb-startup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let shortcut = directory.join("Custom shortcut.lnk");
        let target = std::env::var("SystemRoot").unwrap() + "\\System32\\notepad.exe";
        let setup = r#"$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:BB_LIVE_TARGET); $s.TargetPath=$env:SystemRoot+'\System32\notepad.exe'; $s.Arguments='"C:\notes with spaces.txt" /A'; $s.WorkingDirectory=$env:SystemRoot; $s.Save()"#;
        powershell(setup, shortcut.to_str()).unwrap();
        let inspected = inspect_launch_target(shortcut.to_string_lossy().into_owned()).unwrap();
        assert_eq!(inspected.target.to_lowercase(), target.to_lowercase());
        let value = serde_json::to_value(&inspected).unwrap();
        assert_eq!(value["args"], "\"C:\\notes with spaces.txt\" /A");
        assert_eq!(
            value["workingDirectory"],
            std::env::var("SystemRoot").unwrap()
        );
        println!("shortcut fixture retained at {}", shortcut.display());
    }

    #[test]
    fn shortcut_with_window_style_keeps_its_shell_launch_semantics() {
        let directory = std::env::temp_dir().join(format!("bb-startup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let shortcut = directory.join("Minimized.lnk");
        powershell(r#"$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:BB_LIVE_TARGET); $s.TargetPath=$env:SystemRoot+'\System32\notepad.exe'; $s.WindowStyle=7; $s.Save()"#, shortcut.to_str()).unwrap();
        let result = inspect_launch_target(shortcut.to_string_lossy().into_owned()).unwrap();
        assert_eq!(result.target, shortcut.to_string_lossy());
        let resolved = std::env::var("SystemRoot").unwrap() + "\\System32\\notepad.exe";
        assert_eq!(result.resolved_path.as_deref(), Some(resolved.as_str()));
        assert!(result.args.is_none());
        assert!(result.working_directory.is_none());
        assert!(!launcher::already_running(&result.target, "", &[resolved]));
    }

    #[test]
    fn elevated_shortcut_retains_entry_and_file_identity_without_extracting_launch_settings() {
        let directory = std::env::temp_dir().join(format!("bb-startup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let shortcut = directory.join("Elevated.lnk");
        powershell(r#"$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:BB_LIVE_TARGET); $s.TargetPath=$env:SystemRoot+'\System32\notepad.exe'; $s.Arguments='/A'; $s.WorkingDirectory=$env:SystemRoot; $s.Save()"#, shortcut.to_str()).unwrap();
        let mut bytes = std::fs::read(&shortcut).unwrap();
        let flags = u32::from_le_bytes(bytes[20..24].try_into().unwrap()) | 0x2000;
        bytes[20..24].copy_from_slice(&flags.to_le_bytes());
        std::fs::write(&shortcut, bytes).unwrap();
        let result = inspect_launch_target(shortcut.to_string_lossy().into_owned()).unwrap();
        let resolved = std::env::var("SystemRoot").unwrap() + "\\System32\\notepad.exe";
        assert_eq!(result.target, shortcut.to_string_lossy());
        assert_eq!(result.resolved_path.as_deref(), Some(resolved.as_str()));
        assert!(result.args.is_none());
        assert!(result.working_directory.is_none());
        assert!(!launcher::already_running(&result.target, "", &[resolved]));
    }

    #[test]
    fn special_shortcut_without_file_target_has_no_file_identity() {
        let directory = std::env::temp_dir().join(format!("bb-startup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let shortcut = directory.join("Folder.lnk");
        powershell(r#"$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:BB_LIVE_TARGET); $s.TargetPath=$env:SystemRoot; $s.WindowStyle=7; $s.Save()"#, shortcut.to_str()).unwrap();
        let result = inspect_launch_target(shortcut.to_string_lossy().into_owned()).unwrap();
        assert_eq!(result.target, shortcut.to_string_lossy());
        assert!(result.resolved_path.is_none());
        let app = inspect_launch_target("shell:AppsFolder\\Test.App".into()).unwrap();
        assert_eq!(app.app_id.as_deref(), Some("Test.App"));
        assert!(app.resolved_path.is_none());
    }

    #[test]
    fn installed_shortcuts_match_individual_inspection() {
        let started = Instant::now();
        let items = get_installed_launch_items().unwrap();
        assert!(!items.is_empty());
        let shortcut = powershell(r#"[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); Get-ChildItem -LiteralPath ([Environment]::GetFolderPath('CommonStartMenu')) -Filter *.lnk -Recurse | Select-Object -First 1 -ExpandProperty FullName"#, None).unwrap();
        let inspected = inspect_launch_target(shortcut).unwrap();
        assert!(items
            .iter()
            .any(|item| item.target.eq_ignore_ascii_case(&inspected.target)
                && item.args == inspected.args
                && item.working_directory == inspected.working_directory));
        assert!(items.iter().any(|item| item.app_id.is_some()));
        println!(
            "{} installed candidates read in {:?}",
            items.len(),
            started.elapsed()
        );
    }

    #[test]
    fn installed_main_executables_remain_user_apps_without_open_windows() {
        let installed = get_installed_launch_items().unwrap();
        let running = get_running_launch_items(true).unwrap();
        let matched: Vec<_> = running
            .iter()
            .filter(|item| {
                installed.iter().any(|app| {
                    app.target.eq_ignore_ascii_case(&item.target)
                        && app.args.as_deref().unwrap_or("").is_empty()
                })
            })
            .collect();
        assert!(!matched.is_empty());
        for item in matched {
            assert_eq!(
                item.background,
                Some(false),
                "{} ({})",
                item.name,
                item.target
            );
        }
    }

    #[test]
    fn executable_inspection_uses_version_name_even_when_filename_is_unrelated() {
        let directory = std::env::temp_dir().join(format!("bb-startup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let executable = directory.join("Unrelated filename.exe");
        std::fs::copy(
            std::env::var("SystemRoot").unwrap() + "\\System32\\notepad.exe",
            &executable,
        )
        .unwrap();
        let result = inspect_launch_target(executable.to_string_lossy().into_owned()).unwrap();
        assert_ne!(result.name, "Unrelated filename");
        assert!(!result.name.is_empty());
        let launch = inspect_target(executable.to_string_lossy().into_owned(), false).unwrap();
        assert_eq!(launch.target, result.target);
        assert_eq!(launch.resolved_path, result.resolved_path);
    }

    #[test]
    fn batch_metadata_input_supports_many_installed_and_running_paths() {
        let input = "软件路径".repeat(12000);
        assert_eq!(
            powershell("$env:BB_LIVE_TARGET.Length", Some(&input)).unwrap(),
            "48000"
        );
    }

    #[tokio::test]
    async fn running_path_query_omits_friendly_details_and_keeps_executable_paths() {
        let expected = std::env::current_exe().unwrap();
        let items = live_control_get_running_launch_items(Some(false))
            .await
            .unwrap();
        assert!(items.iter().any(|item| Path::new(&item.target) == expected));
        for item in items {
            assert_eq!(item.kind, "application");
            assert_eq!(item.resolved_path.as_deref(), Some(item.target.as_str()));
            assert!(item.process_name.is_none());
            assert!(item.background.is_none());
        }
    }

    #[tokio::test]
    async fn running_candidates_have_real_identity_and_foreground_classification() {
        let items = live_control_get_running_launch_items(None).await.unwrap();
        assert!(!items.is_empty());
        for item in &items {
            let value = serde_json::to_value(item).unwrap();
            assert!(value["processName"].is_string(), "{}", item.target);
            assert!(value["background"].is_boolean(), "{}", item.target);
        }
        println!("{} running executable candidates", items.len());
        for item in items.iter().filter(|item| {
            item.process_name.as_deref().is_some_and(|name| {
                matches!(
                    name,
                    "obs64" | "chrome" | "steam" | "coodesker-x64" | "obs-browser-page"
                )
            })
        }) {
            println!(
                "{} | {} | background={:?}",
                item.name,
                item.process_name.as_deref().unwrap(),
                item.background
            );
        }
    }
}
