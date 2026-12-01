#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn limited_query_reads_current_executable_path() {
        let expected = std::env::current_exe().unwrap();
        let actual = process_image_path(std::process::id()).expect("current process path");
        assert_eq!(std::path::PathBuf::from(actual), expected);
    }
    #[test]
    fn lightweight_path_enumeration_includes_current_executable() {
        let expected = std::env::current_exe().unwrap();
        assert!(running_executable_paths()
            .unwrap()
            .iter()
            .any(|path| std::path::Path::new(path) == expected));
    }
    #[test]
    fn exited_process_does_not_become_a_launch_candidate() {
        assert_eq!(process_image_path(u32::MAX), None);
    }
}

pub fn process_image_path(pid: u32) -> Option<String> {
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
        },
    };
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle.is_null() {
        return None;
    }
    let mut buffer = vec![0u16; 32768];
    let mut length = buffer.len() as u32;
    let success =
        unsafe { QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut length) };
    unsafe { CloseHandle(handle) };
    if success == 0 {
        return None;
    }
    Some(String::from_utf16_lossy(&buffer[..length as usize]))
}

pub fn running_executable_paths() -> Result<Vec<String>, std::io::Error> {
    #[link(name = "kernel32")]
    extern "system" {
        fn K32EnumProcesses(process_ids: *mut u32, bytes: u32, bytes_needed: *mut u32) -> i32;
    }
    let mut ids = vec![0u32; 1024];
    loop {
        let bytes = (ids.len() * std::mem::size_of::<u32>()) as u32;
        let mut needed = 0;
        if unsafe { K32EnumProcesses(ids.as_mut_ptr(), bytes, &mut needed) } == 0 {
            return Err(std::io::Error::last_os_error());
        }
        if needed < bytes {
            ids.truncate(needed as usize / std::mem::size_of::<u32>());
            return Ok(ids.into_iter().filter_map(process_image_path).collect());
        }
        ids.resize(ids.len() * 2, 0);
    }
}
