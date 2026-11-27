#[tauri::command]
pub async fn diagnostic_webview_memory(window: tauri::WebviewWindow, low: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL};
        use windows::core::Interface;
        let (send, receive) = tokio::sync::oneshot::channel();
        window.with_webview(move |webview| {
            let result = unsafe {
                webview.controller().CoreWebView2()
                    .and_then(|webview| webview.cast::<ICoreWebView2_19>())
                    .and_then(|webview| webview.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL(if low { 1 } else { 0 })))
            }.map_err(|error| error.to_string());
            let _ = send.send(result);
        }).map_err(|error| error.to_string())?;
        receive.await.map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, low);
        Err("仅 Windows 支持此内存诊断".into())
    }
}
