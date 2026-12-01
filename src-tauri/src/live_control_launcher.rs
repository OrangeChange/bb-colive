#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn skip_only_same_executable_without_arguments() {
        assert!(already_running(
            "C:\\Apps\\OBS.exe",
            "",
            &["c:/apps/obs.exe".into()]
        ));
        assert!(!already_running(
            "https://example.com",
            "",
            &["C:/Apps/browser.exe".into()]
        ));
        assert!(!already_running(
            "C:/Apps/obs.exe",
            "--profile Other",
            &["C:/Apps/obs.exe".into()]
        ));
        assert!(!already_running("C:/test.cmd", "", &["C:/test.cmd".into()]));
    }
    #[test]
    fn supported_targets_have_correct_kinds() {
        assert_eq!(target_kind("https://example.com/a"), "url");
        assert_eq!(target_kind("C:/test.EXE"), "application");
        assert_eq!(target_kind("C:/test.lnk"), "application");
        assert_eq!(target_kind("C:/test.ps1"), "application");
        assert_eq!(target_kind("C:/test.pdf"), "file");
    }
}
pub fn target_kind(target: &str) -> &'static str {
    if target.contains("://") {
        return "url";
    }
    match std::path::Path::new(target)
        .extension()
        .and_then(|x| x.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "exe" | "lnk" | "bat" | "cmd" | "ps1" => "application",
        _ => "file",
    }
}
pub fn already_running(target: &str, args: &str, running: &[String]) -> bool {
    if !args.trim().is_empty() || !target.to_ascii_lowercase().ends_with(".exe") {
        return false;
    }
    let normalize = |value: &str| value.replace('\\', "/").to_lowercase();
    running
        .iter()
        .any(|path| normalize(path) == normalize(target))
}
#[cfg(test)]
mod working_directory_tests {
    use super::*;
    #[test]
    fn executable_and_scripts_default_to_target_parent() {
        for extension in ["exe", "EXE", "bat", "cmd", "ps1"] {
            let target = format!("D:/Program Files/OBS/bin/64bit/program.{extension}");
            assert_eq!(
                working_directory(&target, ""),
                Some("D:/Program Files/OBS/bin/64bit".into())
            );
        }
    }
    #[test]
    fn explicit_directory_wins_and_shell_targets_keep_their_own_defaults() {
        assert_eq!(
            working_directory("D:/OBS/obs64.exe", "D:/Custom"),
            Some("D:/Custom".into())
        );
        for target in [
            "D:/Menu/OBS.lnk",
            "https://example.test/a.exe",
            "D:/video.mp4",
            "D:/site.url",
            "shell:AppsFolder\\app",
        ] {
            assert_eq!(working_directory(target, ""), None, "{target}");
        }
    }
}

pub fn working_directory(target: &str, configured: &str) -> Option<String> {
    if !configured.is_empty() {
        return Some(configured.into());
    }
    if target.contains("://") || target.starts_with("shell:") {
        return None;
    }
    let path = std::path::Path::new(target);
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    if !matches!(extension.as_str(), "exe" | "bat" | "cmd" | "ps1") {
        return None;
    }
    path.parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .map(|parent| parent.to_string_lossy().into_owned())
}

#[cfg(windows)]
pub const CANDIDATE_SCRIPT: &str = r#"
[Console]::OutputEncoding=[Text.UTF8Encoding]::new()
$shortcutShell=New-Object -ComObject WScript.Shell
function Read-Candidate([string]$path, [string]$name) {
    $target=$path; $arguments=$null; $directory=$null; $resolved=$null
    if ([IO.Path]::GetExtension($path) -ieq '.lnk') {
        $shortcut=$shortcutShell.CreateShortcut($path)
        $destination=$shortcut.TargetPath
        if ($destination -and [IO.Path]::IsPathRooted($destination) -and (Test-Path -LiteralPath $destination -PathType Leaf)) {$resolved=$destination}
        $bytes=[IO.File]::ReadAllBytes($path)
        $runAs=($bytes.Length -ge 24 -and (([BitConverter]::ToUInt32($bytes,20) -band 0x2000) -ne 0))
        if (!$runAs -and $shortcut.WindowStyle -eq 1 -and $destination -and [IO.Path]::IsPathRooted($destination) -and (Test-Path -LiteralPath $destination)) {
            $target=$destination
            $arguments=$shortcut.Arguments; $directory=$shortcut.WorkingDirectory
        }
    }
    $extension=[IO.Path]::GetExtension($target).ToLowerInvariant()
    $kind=if($extension -in @('.exe','.lnk','.bat','.cmd','.ps1')){'application'}else{'file'}
    if ($extension -eq '.exe') {
        $resolved=$target
        $version=[Diagnostics.FileVersionInfo]::GetVersionInfo($target)
        if (!$name) { $name=$version.ProductName; if (!$name) {$name=$version.FileDescription} }
    }
    if (!$name) {$name=[IO.Path]::GetFileNameWithoutExtension($path)}
    [pscustomobject]@{name=$name;target=$target;kind=$kind;resolvedPath=$resolved;args=$arguments;workingDirectory=$directory}
}
"#;
