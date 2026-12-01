use crate::cloud_credentials::{CredentialStore, SystemCredentials};
use serde::Deserialize;
use serde_json::Value;

fn credential_name(provider: &str) -> Result<String, String> {
    if !["libretranslate", "gemini", "openai"].contains(&provider) { return Err("configure".into()); }
    Ok(format!("BB.Translation/{provider}"))
}

#[tauri::command]
pub fn translation_save_key(provider: String, key: String) -> Result<(), String> {
    let name = credential_name(&provider)?;
    if key.trim().is_empty() { SystemCredentials.delete(&name) } else { SystemCredentials.write(&name, key.trim()) }
}

#[derive(Deserialize)]
pub struct TranslationRequest { provider: String, url: String, method: String, body: Option<Value> }

#[tauri::command]
pub async fn translation_request(request: TranslationRequest) -> Result<Value, String> {
    let url = reqwest::Url::parse(&request.url).map_err(|_| "configure")?;
    if !["https", "http"].contains(&url.scheme()) { return Err("configure".into()); }
    if request.provider == "mymemory" && url.host_str() != Some("api.mymemory.translated.net") { return Err("configure".into()); }
    let key = if request.provider == "mymemory" { None } else { SystemCredentials.read(&credential_name(&request.provider)?)? };
    if ["gemini", "openai"].contains(&request.provider.as_str()) && key.is_none() { return Err("configure".into()); }
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(25)).build().map_err(|_| "network")?;
    let mut body = request.body.unwrap_or(Value::Null);
    let mut builder = if request.method == "GET" { client.get(url) } else { client.post(url) };
    if let Some(key) = key {
        builder = match request.provider.as_str() {
            "gemini" => builder.header("x-goog-api-key", key),
            "openai" => builder.bearer_auth(key),
            "libretranslate" => { body["api_key"] = Value::String(key); builder },
            _ => return Err("configure".into()),
        };
    }
    if request.method != "GET" { builder = builder.json(&body); }
    let response = builder.send().await.map_err(|error| if error.is_timeout() { "timeout" } else { "network" })?;
    match response.status().as_u16() {
        401 | 403 => return Err("credentials".into()),
        429 => return Err("quota".into()),
        200..=299 => {},
        _ => return Err("service".into()),
    }
    response.json().await.map_err(|_| "empty".into())
}
