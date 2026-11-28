#[tauri::command]
pub async fn capture_theme_thumbnail_viewport(window: tauri::WebviewWindow) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::sync::{Arc, Mutex};
        use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
        use windows::core::HSTRING;
        let (send, receive) = tokio::sync::oneshot::channel();
        let sender = Arc::new(Mutex::new(Some(send)));
        window.with_webview(move |webview| {
            let completed = sender.clone();
            let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, response| {
                let value = result.map_err(|error| error.to_string()).and_then(|_| {
                    let response: serde_json::Value = serde_json::from_str(&response).map_err(|error| error.to_string())?;
                    response["data"].as_str().map(str::to_owned).ok_or_else(|| "thumbnail-capture-empty".to_owned())
                });
                if let Some(send) = completed.lock().unwrap().take() { let _ = send.send(value); }
                Ok(())
            }));
            let result = unsafe {
                webview.controller().CoreWebView2().and_then(|view| view.CallDevToolsProtocolMethod(
                    &HSTRING::from("Page.captureScreenshot"),
                    &HSTRING::from(r#"{"format":"png","fromSurface":false}"#),
                    &handler,
                ))
            };
            if let Err(error) = result {
                if let Some(send) = sender.lock().unwrap().take() { let _ = send.send(Err(error.to_string())); }
            }
        }).map_err(|error| error.to_string())?;
        tokio::time::timeout(std::time::Duration::from_secs(10), receive).await
            .map_err(|_| "thumbnail-capture-timeout".to_owned())?
            .map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = window;
        Err("thumbnail-capture-unavailable".into())
    }
}
