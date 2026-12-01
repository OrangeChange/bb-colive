pub fn launch_icon(target: &str) -> Option<String> {
    if target.trim().is_empty() || target.contains("://") {
        return None;
    }
    #[cfg(windows)]
    return windows_icon::extract(target);
    #[cfg(not(windows))]
    None
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use base64::{engine::general_purpose::STANDARD, Engine};

    fn assert_png(target: &str) {
        let data = launch_icon(target).expect("Shell icon");
        let bytes = STANDARD
            .decode(data.strip_prefix("data:image/png;base64,").unwrap())
            .unwrap();
        let mut decoder = png::Decoder::new(bytes.as_slice()).read_info().unwrap();
        let mut pixels = vec![0; decoder.output_buffer_size()];
        let frame = decoder.next_frame(&mut pixels).unwrap();
        assert_eq!((frame.width, frame.height), (48, 48));
        assert!(pixels.chunks_exact(4).any(|pixel| pixel[3] > 0));
    }

    #[test]
    fn current_executable_has_a_shell_icon() {
        assert_png(std::env::current_exe().unwrap().to_str().unwrap());
        assert!(launch_icon("https://example.com").is_none());
        assert!(launch_icon("C:/missing-launch-icon-fixture.exe").is_none());
    }

    #[test]
    fn forward_slash_executable_path_has_a_shell_icon() {
        let target = std::env::current_exe().unwrap();
        assert_png(&target.to_string_lossy().replace('\\', "/"));
    }

    #[test]
    #[ignore = "requires isolated process GUI resource counts"]
    fn repeated_reads_release_gdi_and_icon_handles() {
        use windows_sys::Win32::System::Threading::{GetCurrentProcess, GetGuiResources};
        let target = std::env::current_exe().unwrap();
        let target = target.to_str().unwrap();
        assert_png(target);
        let before = unsafe {
            (
                GetGuiResources(GetCurrentProcess(), 0),
                GetGuiResources(GetCurrentProcess(), 1),
            )
        };
        for _ in 0..32 {
            assert_png(target);
        }
        let after = unsafe {
            (
                GetGuiResources(GetCurrentProcess(), 0),
                GetGuiResources(GetCurrentProcess(), 1),
            )
        };
        assert_eq!(after, before);
    }

    #[test]
    #[ignore = "requires a locally installed Shell target"]
    fn installed_shell_target_has_a_real_icon() {
        assert_png(&std::env::var("LIVE_CONTROL_ICON_TARGET").expect("LIVE_CONTROL_ICON_TARGET"));
    }
}

#[cfg(windows)]
mod windows_icon {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::{
        mem::{size_of, zeroed},
        ptr::{null, null_mut},
    };
    use windows_sys::Win32::{
        Graphics::Gdi::*,
        System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::{
            Shell::*,
            WindowsAndMessaging::{DestroyIcon, DrawIconEx, DI_NORMAL, HICON},
        },
    };

    struct Apartment(bool);
    impl Drop for Apartment {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() }
            }
        }
    }
    struct Icon(HICON);
    impl Drop for Icon {
        fn drop(&mut self) {
            unsafe {
                DestroyIcon(self.0);
            }
        }
    }
    struct Canvas {
        dc: HDC,
        bitmap: HBITMAP,
        previous: HGDIOBJ,
        pixels: *mut u8,
    }
    impl Drop for Canvas {
        fn drop(&mut self) {
            unsafe {
                if !self.previous.is_null() {
                    SelectObject(self.dc, self.previous);
                }
                if !self.bitmap.is_null() {
                    DeleteObject(self.bitmap);
                }
                if !self.dc.is_null() {
                    DeleteDC(self.dc);
                }
            }
        }
    }
    const SIDE: usize = 48;
    impl Canvas {
        unsafe fn new() -> Option<Self> {
            let mut canvas = Self {
                dc: CreateCompatibleDC(null_mut()),
                bitmap: null_mut(),
                previous: null_mut(),
                pixels: null_mut(),
            };
            if canvas.dc.is_null() {
                return None;
            }
            let mut info: BITMAPINFO = zeroed();
            info.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
            info.bmiHeader.biWidth = SIDE as i32;
            info.bmiHeader.biHeight = -(SIDE as i32);
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            info.bmiHeader.biCompression = BI_RGB;
            canvas.bitmap = CreateDIBSection(
                canvas.dc,
                &info,
                DIB_RGB_COLORS,
                &mut canvas.pixels as *mut _ as *mut _,
                null_mut(),
                0,
            );
            if canvas.bitmap.is_null() {
                return None;
            }
            canvas.previous = SelectObject(canvas.dc, canvas.bitmap);
            if canvas.previous.is_null() || canvas.previous as isize == -1 {
                canvas.previous = null_mut();
                return None;
            }
            Some(canvas)
        }
        unsafe fn draw(&self, icon: HICON, background: u8) -> Option<Vec<u8>> {
            std::ptr::write_bytes(self.pixels, background, SIDE * SIDE * 4);
            if DrawIconEx(
                self.dc,
                0,
                0,
                icon,
                SIDE as i32,
                SIDE as i32,
                0,
                null_mut(),
                DI_NORMAL,
            ) == 0
            {
                return None;
            }
            GdiFlush();
            Some(std::slice::from_raw_parts(self.pixels, SIDE * SIDE * 4).to_vec())
        }
    }
    pub fn extract(target: &str) -> Option<String> {
        unsafe {
            let _apartment =
                Apartment(CoInitializeEx(null(), COINIT_APARTMENTTHREADED as u32) >= 0);
            let local_path;
            let target = if target.starts_with("shell:") {
                target
            } else {
                local_path = target.replace('/', "\\");
                &local_path
            };
            let wide: Vec<u16> = target.encode_utf16().chain(Some(0)).collect();
            let mut pidl = null_mut();
            if SHParseDisplayName(wide.as_ptr(), null_mut(), &mut pidl, 0, null_mut()) < 0 {
                return None;
            }
            let mut info: SHFILEINFOW = zeroed();
            let result = SHGetFileInfoW(
                pidl.cast(),
                0,
                &mut info,
                size_of::<SHFILEINFOW>() as u32,
                SHGFI_PIDL | SHGFI_ICON | SHGFI_LARGEICON,
            );
            CoTaskMemFree(pidl.cast());
            if info.hIcon.is_null() {
                return None;
            }
            let icon = Icon(info.hIcon);
            if result == 0 {
                return None;
            }
            let canvas = Canvas::new()?;
            let black = canvas.draw(icon.0, 0)?;
            let white = canvas.draw(icon.0, 255)?;
            let mut rgba = Vec::with_capacity(black.len());
            for (b, w) in black.chunks_exact(4).zip(white.chunks_exact(4)) {
                let alpha = 255 - w[0].saturating_sub(b[0]);
                for channel in [2, 1, 0] {
                    rgba.push(if alpha == 0 {
                        0
                    } else {
                        ((b[channel] as u32 * 255 + alpha as u32 / 2) / alpha as u32).min(255) as u8
                    });
                }
                rgba.push(alpha);
            }
            let mut bytes = Vec::new();
            {
                let mut encoder = png::Encoder::new(&mut bytes, SIDE as u32, SIDE as u32);
                encoder.set_color(png::ColorType::Rgba);
                encoder.set_depth(png::BitDepth::Eight);
                encoder.write_header().ok()?.write_image_data(&rgba).ok()?;
            }
            Some(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
        }
    }
}
