use super::model::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use serde_json::Value;
use std::{
    io::{Read, Write},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("BB-CoLive-Updater")
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())
}
async fn json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    client
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())
}

fn parse_release_history(value: &Value) -> Result<Vec<HistoryRelease>, String> {
    let releases = value.as_array().ok_or(ui_text!("backend.transport.source_offer"))?;
    Ok(releases.iter().filter_map(|release| {
        if release["draft"].as_bool().unwrap_or(false) || release["prerelease"].as_bool().unwrap_or(false) {
            return None;
        }
        let version = semver::Version::parse(release["tag_name"].as_str()?.trim_start_matches('v')).ok()?;
        if !version.pre.is_empty() { return None; }
        Some(HistoryRelease {
            version: version.to_string(),
            published_at: release["published_at"].as_str().or_else(|| release["created_at"].as_str()).unwrap_or("").into(),
            notes: release["body"].as_str().unwrap_or("").into(),
        })
    }).collect())
}

async fn release_list(client: &reqwest::Client, api: &str) -> Result<Vec<Value>, reqwest::Error> {
    const PAGE_SIZE: usize = 100;
    let mut releases = Vec::new();
    let mut page = 1;
    loop {
        let response = client.get(api)
            .query(&[("per_page", PAGE_SIZE), ("page", page)])
            .send().await?.error_for_status()?;
        // Gitee 从旧到新返回版本，不能根据首页的版本号提前结束。
        let pages = response.headers().get("total_page")
            .and_then(|v| v.to_str().ok()?.parse::<usize>().ok());
        let batch: Vec<Value> = response.json().await?;
        let count = batch.len();
        releases.extend(batch);
        if count == 0 || pages.map_or(count < PAGE_SIZE, |total| page >= total) {
            return Ok(releases);
        }
        page += 1;
    }
}

pub async fn release_history(source: UpdateSource) -> Result<Vec<HistoryRelease>, String> {
    let releases = release_list(&client()?, source.releases_api()).await.map_err(|e| e.to_string())?;
    parse_release_history(&Value::Array(releases))
}

async fn source_offer(
    client: &reqwest::Client,
    source: UpdateSource,
    current: &str,
    kind: PackageKind,
) -> Result<(Option<UpdateOffer>, Option<String>), String> {
    let releases = match release_list(client, source.releases_api()).await {
        Ok(releases) => releases,
        Err(e) if source == UpdateSource::Domestic && matches!(e.status(), Some(reqwest::StatusCode::FORBIDDEN | reqwest::StatusCode::TOO_MANY_REQUESTS)) => {
            return public_domestic_offer(client, &source.release_page(None), current, kind).await;
        }
        Err(e) => return Err(e.to_string()),
    };
    let mut releases: Vec<&Value> = releases
        .iter()
        .filter(|r| {
            !r["draft"].as_bool().unwrap_or(false)
                && !r["prerelease"].as_bool().unwrap_or(false)
                && newer_stable(r["tag_name"].as_str().unwrap_or(""), current)
        })
        .collect();
    releases.sort_by_key(|r| {
        std::cmp::Reverse(
            semver::Version::parse(r["tag_name"].as_str().unwrap_or("").trim_start_matches('v'))
                .ok(),
        )
    });
    let manual = releases
        .first()
        .and_then(|r| r["tag_name"].as_str())
        .map(str::to_owned);
    for release in releases {
        let tag = release["tag_name"].as_str().unwrap();
        let assets = &release["assets"];
        let Some(asset) = assets.as_array().and_then(|items| {
            items
                .iter()
                .find(|a| a["name"].as_str() == Some("update.json"))
        }) else {
            continue;
        };
        let Some(url) = asset["browser_download_url"]
            .as_str()
            .or_else(|| asset["download_url"].as_str())
        else {
            continue;
        };
        let manifest = json(client, url).await?;
        let package = package_from_manifest(&manifest, kind, source, tag)?;
        return Ok((
            Some(UpdateOffer {
                version: tag.trim_start_matches('v').into(),
                tag: tag.into(),
                notes: release["body"].as_str().unwrap_or("").into(),
                kind,
                source,
                release_url: source.release_page(Some(tag)),
                packages: vec![package],
            }),
            manual,
        ));
    }
    Ok((None, manual))
}
async fn public_domestic_offer(
    client: &reqwest::Client,
    release_page: &str,
    current: &str,
    kind: PackageKind,
) -> Result<(Option<UpdateOffer>, Option<String>), String> {
    let latest = client.get(format!("{release_page}/latest")).send().await
        .map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
    let tag = latest.url().path_segments().and_then(|mut segments| segments.next_back())
        .ok_or(ui_text!("backend.transport.source_offer"))?.to_owned();
    let version = semver::Version::parse(tag.trim_start_matches('v')).map_err(|e| e.to_string())?;
    if !version.pre.is_empty() || !newer_stable(&tag, current) { return Ok((None, None)); }
    let response = client.get(format!("{release_page}/download/{tag}/update.json")).send().await
        .map_err(|e| e.to_string())?;
    if response.status() == reqwest::StatusCode::NOT_FOUND { return Ok((None, Some(tag))); }
    let manifest: Value = response.error_for_status().map_err(|e| e.to_string())?
        .json().await.map_err(|e| e.to_string())?;
    let source = UpdateSource::Domestic;
    let package = package_from_manifest(&manifest, kind, source, &tag)?;
    let repository = release_page.trim_end_matches("/releases");
    let notes = match client.get(format!("{repository}/raw/{tag}/docs/releases/{version}.md")).send().await {
        Ok(response) if response.status().is_success() => response.text().await.unwrap_or_default(),
        _ => String::new(),
    };
    Ok((Some(UpdateOffer {
        version: version.to_string(), tag: tag.clone(), notes, kind, source,
        release_url: format!("{release_page}/tag/{tag}"), packages: vec![package],
    }), Some(tag)))
}

pub async fn check(
    route: UpdateRoute,
    cache: Option<RegionCache>,
    current: &str,
    kind: PackageKind,
) -> Result<CheckResult, String> {
    let client = client()?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let region = if route != UpdateRoute::Auto {
        cache
    } else if cache
        .as_ref()
        .is_some_and(|c| now.saturating_sub(c.checked_at) < 86400)
    {
        cache
    } else {
        json(&client, "https://ipwho.is/?fields=success,country_code")
            .await
            .ok()
            .filter(|v| v["success"].as_bool() == Some(true))
            .and_then(|v| {
                v["country_code"].as_str().map(|s| RegionCache {
                    country_code: s.into(),
                    checked_at: now,
                })
            })
    };
    let source = preferred_source(route, region.as_ref().map(|r| r.country_code.as_str()));
    let first = source_offer(&client, source, current, kind).await;
    let second = if route == UpdateRoute::Auto {
        Some((
            source.other(),
            source_offer(&client, source.other(), current, kind).await,
        ))
    } else {
        None
    };
    let mut successes = Vec::new();
    let mut errors = Vec::new();
    for (result_source, result) in std::iter::once((source, first)).chain(second) {
        match result {
            Ok(v) => successes.push((result_source, v)),
            Err(e) => errors.push(e),
        }
    }
    if successes.is_empty() {
        return Err(ui_format!("backend.transport.check",
            errors.join("；")));
    }
    let mut offers: Vec<UpdateOffer> = successes
        .iter()
        .filter_map(|(_, (o, _))| o.clone())
        .collect();
    offers.sort_by_key(|o| std::cmp::Reverse(semver::Version::parse(&o.version).ok()));
    let mut offer = offers.first().cloned();
    if let Some(chosen) = offer.as_mut() {
        for alternate in offers
            .iter()
            .skip(1)
            .filter(|o| o.version == chosen.version)
        {
            chosen.packages.extend(alternate.packages.clone());
        }
    }
    let resolved = offer.as_ref().map_or(successes[0].0, |o| o.source);
    let release_url = offer
        .as_ref()
        .map_or_else(|| resolved.release_page(None), |o| o.release_url.clone());
    Ok(CheckResult {
        source: resolved,
        region,
        offer,
        manual_version: successes
            .into_iter()
            .filter_map(|(_, (_, v))| v)
            .max_by_key(|v| semver::Version::parse(v.trim_start_matches('v')).ok()),
        release_url,
    })
}
fn decode(value: &str) -> Result<String, String> {
    String::from_utf8(STANDARD.decode(value.trim()).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}
pub fn verify_bytes(bytes: &[u8], public: &str, signature: &str) -> Result<(), String> {
    PublicKey::decode(&decode(public)?)
        .map_err(|e| e.to_string())?
        .verify(
            bytes,
            &Signature::decode(&decode(signature)?).map_err(|e| e.to_string())?,
            true,
        )
        .map_err(|e| e.to_string())
}
pub fn verify_file(path: &Path, size: u64, public: &str, signature: &str) -> Result<(), String> {
    let key = PublicKey::decode(&decode(public)?).map_err(|e| e.to_string())?;
    let signature = Signature::decode(&decode(signature)?).map_err(|e| e.to_string())?;
    let mut verifier = key.verify_stream(&signature).map_err(|e| e.to_string())?;
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut received = 0u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if count == 0 {
            break;
        }
        verifier.update(&buffer[..count]);
        received += count as u64;
    }
    if received != size {
        return Err(ui_text!("backend.transport.download2").into());
    }
    verifier
        .finalize()
        .map_err(|_| ui_text!("backend.transport.download3").into())
}

pub async fn download(
    package: &UpdatePackage,
    destination: &Path,
    public: &str,
    cancel: &AtomicBool,
    signal: &tokio::sync::Notify,
    mut progress: impl FnMut(u64, u64),
) -> Result<(), String> {
    let key = PublicKey::decode(&decode(public)?).map_err(|e| e.to_string())?;
    let signature = Signature::decode(&decode(&package.signature)?).map_err(|e| e.to_string())?;
    let mut verifier = key.verify_stream(&signature).map_err(|e| e.to_string())?;
    let client = reqwest::Client::builder()
        .user_agent("BB-CoLive-Updater")
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let response = tokio::select! {
        _ = cancelled(cancel,signal) => return Err(ui_text!("backend.transport.download").into()),
        response = client.get(&package.url).send() => response,
    };
    let mut response = response
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    let mut file = std::fs::File::create(destination).map_err(|e| e.to_string())?;
    let mut received = 0;
    loop {
        let chunk = tokio::select! {
            _ = cancelled(cancel,signal) => return Err(ui_text!("backend.transport.download").into()),
            chunk = response.chunk() => chunk.map_err(|e|e.to_string())?,
        };
        let Some(chunk) = chunk else { break };
        if cancel.load(Ordering::Relaxed) {
            return Err(ui_text!("backend.transport.download").into());
        }
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        verifier.update(&chunk);
        received += chunk.len() as u64;
        progress(received, package.size);
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(ui_text!("backend.transport.download").into());
    }
    if received != package.size {
        return Err(ui_text!("backend.transport.download2").into());
    }
    verifier
        .finalize()
        .map_err(|_| ui_text!("backend.transport.download3").to_string())?;
    file.sync_all().map_err(|e| e.to_string())
}
async fn cancelled(cancel: &AtomicBool, signal: &tokio::sync::Notify) {
    let notified = signal.notified();
    tokio::pin!(notified);
    notified.as_mut().enable();
    if !cancel.load(Ordering::Relaxed) {
        notified.await;
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cached_file_rechecks_signature_and_size() {
        let root = std::env::temp_dir().join(format!("bb-colive-recheck-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("package");
        let bytes = include_bytes!("../../../tests/fixtures/software-update/payload.txt");
        let public = include_str!("../../update-public.key");
        let signature = include_str!("../../../tests/fixtures/software-update/payload.txt.sig");
        std::fs::write(&path, bytes).unwrap();
        verify_file(&path, bytes.len() as u64, public, signature).unwrap();
        assert!(verify_file(&path, bytes.len() as u64 + 1, public, signature).is_err());
        let mut changed = bytes.to_vec();
        changed[0] ^= 1;
        std::fs::write(&path, &changed).unwrap();
        assert!(verify_file(&path, bytes.len() as u64, public, signature).is_err());
        std::fs::write(&path, &bytes[..bytes.len() - 1]).unwrap();
        assert!(verify_file(&path, bytes.len() as u64, public, signature).is_err());
        assert!(verify_file(&root.join("missing"), bytes.len() as u64, public, signature).is_err());
    }
    #[test]
    fn signed_fixture_accepts_original_and_rejects_modified_content() {
        let public = include_str!("../../update-public.key");
        let signature = include_str!("../../../tests/fixtures/software-update/payload.txt.sig");
        let payload = include_bytes!("../../../tests/fixtures/software-update/payload.txt");
        assert!(verify_bytes(payload, public, signature).is_ok());
        assert!(verify_bytes(b"changed", public, signature).is_err());
    }
    #[test]
    fn download_checks_signature_size_and_cancellation() {
        use std::io::{Read, Write};
        use std::net::TcpListener;
        let payload = include_bytes!("../../../tests/fixtures/software-update/payload.txt");
        for mode in ["valid", "size"] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let address = listener.local_addr().unwrap();
            let server = std::thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0; 4096];
                let _ = stream.read(&mut request);
                let header = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    payload.len()
                );
                let _ = stream.write_all(header.as_bytes());
                let _ = stream.write_all(payload);
            });
            let package = UpdatePackage {
                source: UpdateSource::Domestic,
                url: format!("http://{address}/update"),
                signature: if mode == "signature" {
                    "invalid".into()
                } else {
                    include_str!("../../../tests/fixtures/software-update/payload.txt.sig")
                        .trim()
                        .into()
                },
                size: payload.len() as u64 + if mode == "size" { 1 } else { 0 },
            };
            let path =
                std::env::temp_dir().join(format!("bb-colive-download-{}", uuid::Uuid::new_v4()));
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap();
            let result = runtime.block_on(download(
                &package,
                &path,
                include_str!("../../update-public.key"),
                &AtomicBool::new(false),
                &tokio::sync::Notify::new(),
                |_, _| {},
            ));
            assert_eq!(result.is_ok(), mode == "valid", "{mode}: {result:?}");
            server.join().unwrap();
        }
    }
    #[test]
    fn cancellation_interrupts_a_stalled_download() {
        use std::{
            io::{Read, Write},
            net::TcpListener,
            sync::{mpsc, Arc},
            time::Instant,
        };
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let (started_tx, started_rx) = mpsc::channel();
        let (done_tx, done_rx) = mpsc::channel();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0; 4096];
            let _ = stream.read(&mut request);
            stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 40\r\n\r\n")
                .unwrap();
            started_tx.send(()).unwrap();
            let _ = done_rx.recv_timeout(Duration::from_secs(5));
        });
        let cancel = Arc::new(AtomicBool::new(false));
        let signal = Arc::new(tokio::sync::Notify::new());
        let cancelled = cancel.clone();
        let notified = signal.clone();
        let trigger = std::thread::spawn(move || {
            started_rx.recv().unwrap();
            cancelled.store(true, Ordering::Relaxed);
            notified.notify_waiters();
        });
        let package = UpdatePackage {
            source: UpdateSource::Domestic,
            url: format!("http://{address}/update"),
            signature: include_str!("../../../tests/fixtures/software-update/payload.txt.sig")
                .trim()
                .into(),
            size: 40,
        };
        let path = std::env::temp_dir().join(format!("bb-colive-cancel-{}", uuid::Uuid::new_v4()));
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let started = Instant::now();
        let result = runtime.block_on(download(
            &package,
            &path,
            include_str!("../../update-public.key"),
            &cancel,
            &signal,
            |_, _| {},
        ));
        let elapsed = started.elapsed();
        done_tx.send(()).unwrap();
        trigger.join().unwrap();
        server.join().unwrap();
        assert_eq!(result.unwrap_err(), "下载已取消");
        assert!(elapsed < Duration::from_secs(2), "取消不应等待读取超时");
    }
}

#[cfg(test)]
mod public_release_tests {
    use super::*;
    use axum::{routing::get, response::Redirect, Json, Router};

    #[test]
    fn history_keeps_published_stable_versions_and_release_metadata() {
        let releases = parse_release_history(&serde_json::json!([
            {"tag_name":"v1.7.1","body":"四语说明","published_at":"2026-12-04T23:36:14Z"},
            {"tag_name":"v1.8.0-beta.1","body":"预览","prerelease":true},
            {"tag_name":"v1.8.0","body":"草稿","draft":true},
            {"tag_name":"v1.6.0","body":"旧版","created_at":"2026-12-02T16:23:13Z"}
        ])).unwrap();
        assert_eq!(releases.len(), 2);
        assert_eq!(releases[0].version,"1.7.1");
        assert_eq!(releases[0].notes,"四语说明");
        assert_eq!(releases[0].published_at,"2026-12-04T23:36:14Z");
        assert_eq!(releases[1].published_at, "2026-12-02T16:23:13Z");
    }

    #[tokio::test]
    async fn domestic_pages_include_late_releases_and_propagate_errors() {
        use axum::{extract::Query, http::StatusCode};
        use std::collections::HashMap;
        let routes = Router::new()
            .route("/releases", get(|Query(q): Query<HashMap<String, usize>>| async move {
                assert_eq!(q["per_page"], 100);
                let page = q["page"];
                let end = (page * 100).min(205);
                Json(((page - 1) * 100..end).map(|i| serde_json::json!({
                    "tag_name": format!("v1.{i}.0")
                })).collect::<Vec<_>>())
            }))
            .route("/limited", get(|Query(q): Query<HashMap<String, usize>>| async move {
                if q["page"] == 1 {
                    Ok(([("total_page", "2")], Json(serde_json::json!([{"tag_name":"v1.0.0"}]))))
                } else {
                    Err(StatusCode::TOO_MANY_REQUESTS)
                }
            }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let root = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, routes).await.unwrap(); });
        let client = client().unwrap();
        let all = release_list(&client, &format!("{root}/releases")).await.unwrap();
        assert_eq!(all.len(), 205);
        assert_eq!(all[204]["tag_name"], "v1.204.0");
        let err = release_list(&client, &format!("{root}/limited")).await.unwrap_err();
        assert_eq!(err.status(), Some(StatusCode::TOO_MANY_REQUESTS));
        task.abort();
    }

    #[tokio::test]
    #[ignore = "访问公开更新线路，手动验收"]
    async fn domestic_upgrade_from_1_10_0() {
        for kind in [PackageKind::Installer, PackageKind::Portable] {
            let result = check(UpdateRoute::Domestic, None, "1.10.0", kind).await.unwrap();
            let offer = result.offer.unwrap();
            assert_eq!(offer.source, UpdateSource::Domestic);
            assert!(newer_stable(&offer.version, "1.10.0"));
            println!("{kind:?}: {}", offer.version);
        }
    }

    async fn server(manifest: bool) -> (String, tokio::task::JoinHandle<()>) {
        let mut routes = Router::new()
            .route("/releases/latest", get(|| async { Redirect::temporary("/releases/tag/v1.7.1") }))
            .route("/releases/tag/v1.7.1", get(|| async { "release" }))
            .route("/raw/v1.7.1/docs/releases/1.7.1.md", get(|| async { "修复\n<details><summary>English</summary>Fixed</details>" }));
        if manifest {
            routes = routes.route("/releases/download/v1.7.1/update.json", get(|| async { Json(serde_json::json!({
                "version":"1.7.1", "platforms": {
                    "windows-x86_64-installer":{"url":"https://example.com/setup.exe","signature":"signed","size":100},
                    "windows-x86_64-portable":{"url":"https://example.com/portable.zip","signature":"signed","size":200}
                }
            })) }));
        }
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let root = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, routes).await.unwrap(); });
        (root, task)
    }

    #[tokio::test]
    async fn public_release_keeps_package_kind_notes_and_signature() {
        let (root, task) = server(true).await;
        for (kind, expected_size) in [(PackageKind::Installer,100), (PackageKind::Portable,200)] {
            let (offer, manual) = public_domestic_offer(&client().unwrap(), &format!("{root}/releases"), "1.7.0", kind).await.unwrap();
            let offer = offer.unwrap();
            assert_eq!(offer.version,"1.7.1");
            assert_eq!(manual.as_deref(),Some("v1.7.1"));
            assert_eq!(offer.source,UpdateSource::Domestic);
            assert_eq!(offer.packages[0].signature,"signed");
            assert_eq!(offer.packages[0].size,expected_size);
            assert!(offer.notes.contains("<summary>English</summary>"));
        }
        task.abort();
    }

    #[tokio::test]
    async fn public_release_does_not_offer_current_version() {
        let (root, task) = server(true).await;
        let (offer, manual) = public_domestic_offer(&client().unwrap(), &format!("{root}/releases"), "1.7.1", PackageKind::Installer).await.unwrap();
        assert!(offer.is_none()); assert!(manual.is_none()); task.abort();
    }

    #[tokio::test]
    async fn public_release_waits_for_uploaded_manifest() {
        let (root, task) = server(false).await;
        let (offer, manual) = public_domestic_offer(&client().unwrap(), &format!("{root}/releases"), "1.7.0", PackageKind::Installer).await.unwrap();
        assert!(offer.is_none()); assert_eq!(manual.as_deref(),Some("v1.7.1")); task.abort();
    }
}
