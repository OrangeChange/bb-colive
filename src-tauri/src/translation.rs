use crate::cloud_credentials::{CredentialStore, SystemCredentials};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

fn credential_name(provider: &str) -> Result<String, String> {
    if !["libretranslate", "gemini", "openai", "claude", "deepl", "google", "google-advanced", "microsoft", "baidu", "youdao", "caiyun", "http"].contains(&provider) { return Err("configure".into()); }
    Ok(format!("BB.Translation/{provider}"))
}

#[tauri::command]
pub fn translation_save_key(provider: String, key: String) -> Result<(), String> {
    let name = credential_name(&provider)?;
    if key.trim().is_empty() { SystemCredentials.delete(&name) } else { SystemCredentials.write(&name, key.trim()) }
}

#[tauri::command]
pub fn translation_key_status(provider: String) -> Result<bool, String> {
    Ok(SystemCredentials.read(&credential_name(&provider)?)?.is_some_and(|key| !key.trim().is_empty()))
}

#[tauri::command]
pub fn translation_read_key(provider: String) -> Result<String, String> {
    SystemCredentials.read(&credential_name(&provider)?)?
        .filter(|key| !key.trim().is_empty())
        .ok_or_else(|| "credentials".into())
}

#[derive(Deserialize)]
pub struct TranslationRequest { provider: String, url: String, method: String, body: Option<Value>, options: Option<Value> }

fn signed_body(provider: &str, mut body: Value, key: &str, salt: &str, time: u64) -> Value {
    let q = body["q"].as_str().unwrap_or("").to_owned();
    body["salt"] = json!(salt);
    if provider == "baidu" {
        let app_id = body["appid"].as_str().unwrap_or("");
        body["sign"] = json!(format!("{:x}", md5::compute(format!("{app_id}{q}{salt}{key}"))));
    } else {
        let chars: Vec<char> = q.chars().collect();
        let input = if chars.len() <= 20 { q } else { format!("{}{}{}", chars[..10].iter().collect::<String>(), chars.len(), chars[chars.len()-10..].iter().collect::<String>()) };
        let app_id = body["appKey"].as_str().unwrap_or("");
        body["sign"] = json!(format!("{:x}", Sha256::digest(format!("{app_id}{input}{salt}{time}{key}").as_bytes())));
        body["signType"] = json!("v3");
        body["curtime"] = json!(time.to_string());
    }
    body
}

#[derive(Deserialize)]
struct ServiceAccount { client_email: String, private_key: String }
#[derive(Serialize)]
struct Claims<'a> { iss: &'a str, scope: &'a str, aud: &'a str, iat: u64, exp: u64 }
struct GoogleToken { account: String, token: String, expires: u64 }
static GOOGLE_TOKEN: tokio::sync::Mutex<Option<GoogleToken>> = tokio::sync::Mutex::const_new(None);
async fn google_token(client: &reqwest::Client, credential: &str, now: u64) -> Result<String,String> {
    let account: ServiceAccount = serde_json::from_str(credential).map_err(|_| "configure")?;
    let mut cached = GOOGLE_TOKEN.lock().await;
    if let Some(value) = cached.as_ref() { if value.account == credential && value.expires > now + 60 { return Ok(value.token.clone()); } }
    let claims = Claims { iss:&account.client_email, scope:"https://www.googleapis.com/auth/cloud-translation", aud:"https://oauth2.googleapis.com/token", iat:now, exp:now+3600 };
    let encoding = jsonwebtoken::EncodingKey::from_rsa_pem(account.private_key.as_bytes()).map_err(|_| "credentials")?;
    let assertion = jsonwebtoken::encode(&jsonwebtoken::Header::new(jsonwebtoken::Algorithm::RS256), &claims, &encoding).map_err(|_| "credentials")?;
    let response = client.post("https://oauth2.googleapis.com/token").form(&[("grant_type","urn:ietf:params:oauth:grant-type:jwt-bearer"),("assertion",assertion.as_str())]).send().await.map_err(|_| "network")?;
    if !response.status().is_success() { return Err("credentials".into()); }
    let value: Value = response.json().await.map_err(|_| "empty")?;
    let token = value["access_token"].as_str().ok_or("credentials")?.to_owned();
    *cached = Some(GoogleToken { account:credential.to_owned(), token:token.clone(), expires:now+value["expires_in"].as_u64().unwrap_or(3600) });
    Ok(token)
}

fn response_error(status: u16, body: &Value) -> &'static str {
    let detail = body["message"].as_str().or(body["error"].as_str()).or(body.pointer("/error/message").and_then(Value::as_str)).unwrap_or("").to_lowercase();
    let model_error = body.pointer("/error/code").and_then(Value::as_str) == Some("model_not_found")
        || (detail.contains("model") && (status == 404 || ["invalid model", "model name", "model not found", "model does not exist", "model is not supported", "model is not available", "model is unavailable", "access to model", "access to the model"].iter().any(|phrase| detail.contains(phrase))));
    match status {
        400 | 404 if model_error => "modelUnavailable",
        401 | 403 => "credentials",
        429 | 456 => "quota",
        400 => {
            if detail.contains("glossary") || detail.contains("dictionary") || detail.contains("category") || detail.contains("domain") || detail.contains("formality") || detail.contains("style") {
                "terminology"
            } else if (detail.contains("language") || detail.contains("source_lang") || detail.contains("target_lang") || detail.contains("trans_type")) &&
                (detail.contains("not supported") || detail.contains("unsupported") || detail.contains("invalid")) {
                "languageUnsupported"
            } else { "service" }
        },
        _ => "service",
    }
}

async fn send_request(request: TranslationRequest, key: Option<String>) -> Result<Value, String> {
    let url = reqwest::Url::parse(&request.url).map_err(|_| "configure")?;
    if !["https", "http"].contains(&url.scheme()) { return Err("configure".into()); }
    if request.provider == "mymemory" && url.host_str() != Some("api.mymemory.translated.net") { return Err("configure".into()); }
    if !["mymemory", "openai", "libretranslate", "http"].contains(&request.provider.as_str()) && key.is_none() { return Err("configure".into()); }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(25)).build().map_err(|_| "network")?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "service")?.as_secs();
    let options = request.options.unwrap_or(json!({}));
    let option = |name: &str| options[name].as_str().unwrap_or("");
    let mut body = request.body.unwrap_or(Value::Null);
    let mut builder = if request.method == "GET" { client.get(url) } else { client.post(url) };
    if let Some(key) = key {
        builder = match request.provider.as_str() {
            "gemini" => builder.header("x-goog-api-key", key),
            "openai" => builder.bearer_auth(key),
            "claude" => builder.header("x-api-key", key).header("anthropic-version", "2023-06-01"),
            "deepl" => builder.header("Authorization", format!("DeepL-Auth-Key {key}")),
            "google" if option("edition") == "advanced" => builder.bearer_auth(google_token(&client,&key,now).await?),
            "google" => builder.header("x-goog-api-key", key),
            "microsoft" => { let value = builder.header("Ocp-Apim-Subscription-Key", key); if option("region").is_empty() { value } else { value.header("Ocp-Apim-Subscription-Region",option("region")) } },
            "caiyun" => builder.header("X-Authorization",format!("token {key}")),
            "baidu" | "youdao" => { body = signed_body(&request.provider,body,&key,&uuid::Uuid::new_v4().to_string(),now); builder },
            "libretranslate" => { body["api_key"] = json!(key); builder },
            "http" => { let header = if option("authHeader").is_empty() { "Authorization" } else { option("authHeader") }; builder.header(header,format!("{}{key}",option("authPrefix"))) },
            _ => return Err("configure".into()),
        };
    }
    if request.method != "GET" {
        builder = if ["baidu","youdao"].contains(&request.provider.as_str()) { builder.form(&body) } else { builder.json(&body) };
    }
    let response = builder.send().await.map_err(|error| if error.is_timeout() { "timeout" } else { "network" })?;
    if !response.status().is_success() {
        let status=response.status().as_u16();
        let body=response.json::<Value>().await.unwrap_or(Value::Null);
        return Err(response_error(status,&body).into());
    }
    response.json().await.map_err(|_| "empty".into())
}

#[tauri::command]
pub async fn translation_request(request: TranslationRequest) -> Result<Value, String> {
    let key = if request.provider == "mymemory" { None } else { SystemCredentials.read(&credential_name(if request.provider == "google" && request.options.as_ref().and_then(|value| value["edition"].as_str()) == Some("advanced") { "google-advanced" } else { &request.provider })?)? };
    send_request(request,key).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn language_failures_are_distinct_from_terminology_and_authentication() {
        assert_eq!(response_error(400,&json!({"error":"Language is not supported"})),"languageUnsupported");
        assert_eq!(response_error(400,&json!({"message":"Value for target_lang not supported"})),"languageUnsupported");
        assert_eq!(response_error(400,&json!({"message":"Glossary language pair is not supported"})),"terminology");
        assert_eq!(response_error(401,&json!({"error":"Invalid key"})),"credentials");
        assert_eq!(response_error(429,&Value::Null),"quota");
    }
    #[test]
    fn model_failures_are_distinct_from_other_configuration_errors() {
        for (status, body) in [
            (400, json!({"error":{"message":"Invalid model name: Gemini translation"}})),
            (404, json!({"error":{"message":"models/unknown is not found for API version v1beta, or is not supported for generateContent"}})),
            (404, json!({"error":{"code":"model_not_found","message":"The model does not exist or you do not have access to it"}})),
        ] {
            assert_eq!(response_error(status, &body), "modelUnavailable");
        }
        assert_eq!(response_error(403, &json!({"error":{"message":"Permission denied for model"}})), "credentials");
        assert_eq!(response_error(404, &json!({"error":{"message":"Endpoint not found"}})), "service");
        assert_eq!(response_error(400, &json!({"message":"Invalid temperature for model"})), "service");
    }
    #[test]
    fn service_signatures_match_protocols() {
        let body=signed_body("baidu",json!({"appid":"2015063000000001","q":"apple"}),"12345678","1435660288",0);
        assert_eq!(body["sign"],format!("{:x}",md5::compute("2015063000000001apple143566028812345678")));
        let body=signed_body("youdao",json!({"appKey":"app","q":"abcdefghijklmnopqrstuvwxyz"}),"secret","salt",100);
        assert_eq!(body["sign"],format!("{:x}",Sha256::digest(b"appabcdefghij26qrstuvwxyzsalt100secret")));
        assert_eq!(body["signType"],"v3");
    }
    #[tokio::test]
    async fn dedicated_authentication_and_form_encoding() {
        for provider in ["gemini","deepl","google","microsoft","baidu","youdao","caiyun","claude","openai","libretranslate","http"] {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let address=listener.local_addr().unwrap();
            let server=std::thread::spawn(move || {
                use std::io::{Read,Write};
                let (mut stream,_) = listener.accept().unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
                let mut bytes=Vec::new();
                loop {
                    let mut buffer=[0;4096];let count=stream.read(&mut buffer).unwrap();if count==0 {break;}bytes.extend_from_slice(&buffer[..count]);
                    if let Some(end)=bytes.windows(4).position(|value|value==b"\r\n\r\n") {
                        let headers=String::from_utf8_lossy(&bytes[..end]).to_lowercase();
                        let length=headers.lines().find_map(|line|line.strip_prefix("content-length: ").and_then(|value|value.parse::<usize>().ok())).unwrap_or(0);
                        if bytes.len()>=end+4+length {break;}
                    }
                }
                stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").unwrap();
                String::from_utf8(bytes).unwrap()
            });
            let request=TranslationRequest {provider:provider.into(),url:format!("http://{address}/translate"),method:"POST".into(),body:Some(json!({"q":"hello & world","appid":"app","appKey":"app"})),options:Some(json!({"region":"eastasia","authHeader":"X-Token","authPrefix":"Token "}))};
            assert_eq!(send_request(request,Some("synthetic-key".into())).await.unwrap(),json!({}));
            let sent=server.join().unwrap().to_lowercase();
            let expected=match provider {"deepl"=>"authorization: deepl-auth-key synthetic-key","google" | "gemini"=>"x-goog-api-key: synthetic-key","microsoft"=>"ocp-apim-subscription-region: eastasia","caiyun"=>"x-authorization: token synthetic-key","claude"=>"anthropic-version: 2023-06-01","openai"=>"authorization: bearer synthetic-key","http"=>"x-token: token synthetic-key","libretranslate"=>"api_key",_=>"application/x-www-form-urlencoded"};
            assert!(sent.contains(expected),"{provider}: {sent}");
            if ["baidu","youdao"].contains(&provider) { assert!(sent.contains("q=hello+%26+world")); assert!(sent.contains("sign=")); }
        }
    }

}
