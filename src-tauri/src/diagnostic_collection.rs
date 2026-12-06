use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Emitter;

static COLLECTION: OnceLock<Mutex<Option<Collection>>> = OnceLock::new();
const LIMIT: u64 = 32 * 1024 * 1024;
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    id: String,
    scopes: Vec<String>,
    session: Option<String>,
    started_at: u64,
    deadline: u64,
    ended_at: Option<u64>,
    state: String,
    reason: Option<String>,
    bytes: u64,
}
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64 }
fn state() -> &'static Mutex<Option<Collection>> { COLLECTION.get_or_init(|| Mutex::new(None)) }
fn expire(value: &mut Option<Collection>) {
    if let Some(c) = value { if c.state == "collecting" && now() >= c.deadline { c.state = "complete".into(); c.reason = Some("timeout".into()); c.ended_at = Some(c.deadline); } }
}
#[tauri::command]
pub fn diagnostic_collection_status() -> Option<Collection> {
    let mut value = state().lock().ok()?; expire(&mut value); value.clone()
}
#[tauri::command]
pub fn diagnostic_collection_start(app: tauri::AppHandle, scopes: Vec<String>, session: Option<String>) -> Result<Collection, String> {
    let mut value = state().lock().map_err(|_| "collection-unavailable")?;
    expire(&mut value);
    if value.as_ref().is_some_and(|c| c.state == "collecting") { return Err("collection-active".into()); }
    let allowed = ["scene", "translation", "voice", "event-personalization", "floating-windows", "browser-output", "live-control", "review-archive", "debug", "session", "software-updates"];
    let scopes: Vec<String> = allowed.into_iter().filter(|scope| scopes.iter().any(|s| s == scope)).map(str::to_owned).collect();
    if scopes.is_empty() { return Err("collection-scope-required".into()); }
    let t = now();
    let current = Collection { id: format!("collection-{t}"), scopes, session, started_at: t, deadline: t + 300000, ended_at: None, state: "collecting".into(), reason: None, bytes: 0 };
    *value = Some(current.clone());
    let _ = app.emit("diagnostic:collection", &current);
    Ok(current)
}
#[tauri::command]
pub fn diagnostic_collection_stop(app: tauri::AppHandle, reason: String) -> Option<Collection> {
    let mut value = state().lock().ok()?;
    expire(&mut value);
    if let Some(c) = value.as_mut() { if c.state == "collecting" { c.state = "complete".into(); c.reason = Some(if ["manual", "session-changed", "exit", "timeout", "capacity"].contains(&reason.as_str()) { reason } else { "manual".into() }); c.ended_at = Some(now()); } }
    let _ = app.emit("diagnostic:collection", &*value); value.clone()
}

fn private_string(s: &str) -> bool {
    let lower = s.to_lowercase();
    lower.contains("http://") || lower.contains("https://") || lower.contains("file://") || s.contains(":\\") || s.contains(":/") || s.contains("\\\\") || lower.contains("bearer ")
        || ["token=", "token:", "api_key=", "api_key:", "password=", "secret=", "cookie:"].iter().any(|word| lower.contains(word))
}
pub fn sanitize_record(record: &Value, detailed: bool) -> Value {
    static FIELDS: OnceLock<Value> = OnceLock::new();
    let fields = FIELDS.get_or_init(|| serde_json::from_str(include_str!("../../src/diagnostics/recordFields.json")).expect("diagnostic fields"));
    fn has(fields: &Value, group: &str, key: &str) -> bool { fields[group].as_array().is_some_and(|items| items.iter().any(|v| v.as_str() == Some(key))) }
    fn walk(value: &Value, fields: &Value, detailed: bool, nested: bool) -> Value {
        match value {
            Value::Object(object) => {
                let mut result = serde_json::Map::new();
                for (key, value) in object {
                    if nested && key == "sessionId" { continue; }
                    if !has(fields,"base",key) && !has(fields,"containers",key) && !(detailed && has(fields,"content",key)) { continue; }
                    if value.as_str().is_some_and(private_string) { continue; }
                    result.insert(key.clone(), walk(value, fields, detailed, true));
                }
                Value::Object(result)
            },
            Value::Array(items) => Value::Array(items.iter().take(100).filter(|v| !v.as_str().is_some_and(private_string)).map(|v| walk(v, fields, detailed, true)).collect()),
            Value::String(s) => { let mut end = s.len().min(8192); while !s.is_char_boundary(end) { end -= 1; } Value::String(s[..end].into()) },
            _ => value.clone(),
        }
    }
    let mut result = walk(record, fields, detailed, false);
    fn oversized(value: &Value) -> bool {
        match value {
            Value::String(s) => s.len() > 8192,
            Value::Array(a) => a.len() > 100 || a.iter().any(oversized),
            Value::Object(o) => o.values().any(oversized),
            _ => false,
        }
    }
    if oversized(record) { result["truncated"] = true.into(); }
    if record["kind"].as_str() == Some("marker") {
        if let Some(note) = record.get("note").filter(|v| v.as_str().is_some_and(|s| !private_string(s))) {
            result["note"] = walk(note, fields, false, true);
        }
    }
    if serde_json::to_vec(&result).map_or(0, |v| v.len()) > 65536 {
        if let Some(object) = result.as_object_mut() { object.retain(|_, v| !v.is_object() && !v.is_array() && v.as_str().is_none_or(|s| s.len() <= 256)); object.insert("truncated".into(), Value::Bool(true)); }
    }
    result
}
pub fn prepare_write(record: &Value) -> Value {
    let mut value = state().lock().unwrap_or_else(|e| e.into_inner());
    expire(&mut value);
    let detailed = value.as_ref().is_some_and(|c| {
        let within = record["t"].as_u64().is_some_and(|t| t >= c.started_at && t <= c.ended_at.unwrap_or(c.deadline));
        c.reason.as_deref() != Some("capacity") && within && record["collectionId"].as_str() == Some(&c.id)
            && record["collectionScope"].as_str().is_some_and(|scope| c.scopes.iter().any(|s| s == scope))
    });
    let mut output = sanitize_record(record, detailed);
    if detailed {
        let bytes = serde_json::to_vec(&output).map_or(0, |v| v.len() as u64);
        if let Some(c) = value.as_mut() {
            if c.bytes + bytes > LIMIT { c.state = "complete".into(); c.reason = Some("capacity".into()); c.ended_at = Some(now()); output = sanitize_record(record, false); }
            else { c.bytes += bytes; }
        }
    }
    if !detailed || value.as_ref().is_some_and(|c| c.reason.as_deref() == Some("capacity")) {
        if let Some(object) = output.as_object_mut() { object.remove("detailSchemaVersion"); }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn normal_and_legacy_records_exclude_content() {
        let record = json!({"t":1,"kind":"source","sessionId":"launch-test","cmd":"DANMU_MSG","data":{"text":"private","cookie":"secret","count":2,"sessionId":"credential"}});
        let value = sanitize_record(&record, false);
        assert_eq!(value["cmd"], "DANMU_MSG");
        assert_eq!(value["sessionId"], "launch-test");
        assert_eq!(value["data"]["count"],2);
        assert!(value["data"].get("text").is_none());
        assert!(value["data"].get("sessionId").is_none());
        assert!(!value.to_string().contains("secret"));
    }
    #[test]
    fn detailed_records_exclude_urls_and_credentials() {
        let value = sanitize_record(&json!({"text":"hello","data":{"content":"world","url":"https://a?token=x","token":"x"}}),true);
        assert_eq!(value["text"],"hello"); assert_eq!(value["data"]["content"],"world");
        assert!(value["data"].get("url").is_none()); assert!(value["data"].get("token").is_none());
    }
}
