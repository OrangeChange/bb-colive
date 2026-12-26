use regex::Regex;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    sync::LazyLock,
};

// Only product-defined terms are public. New or custom values get a package-local label.
static TERMS: LazyLock<HashSet<&str>> = LazyLock::new(|| {
    include_str!("diagnostic_terms.txt")
        .split_whitespace()
        .collect()
});
static FIELDS: LazyLock<HashSet<&str>> = LazyLock::new(|| {
    let fields: HashMap<&str, Vec<&str>> =
        serde_json::from_str(include_str!("../../src/diagnostics/recordFields.json")).unwrap();
    fields["base"].iter().chain(&fields["containers"]).copied().chain("
    environment settings diagnostics featureManifest abnormalExit platform webview webviewRuntimeVersion webviewVersionSource
    currentMonitor displayMonitors workArea window maximized audioDevices isDefault live displayOpen displayLocked giftOpen giftLocked revenueSelection revenueWindows workbenchExpanded
    collection healthBeforeFlush flush windowFlush queueFull totalBytes normalBytes detailedBytes dropped written queued streams
    from to includeDetails features snapshots snapshotSchema stages failureHooks activity outcomes settingHistory changedAt previous current key
    translation outputs speech hasGlossary hasStyle liveControl management activePresetIndex presetCount itemCount obsEnabled streaming recording running debug
    general uiScale eventFontSize windowEventFontSize eventDisplayPreferences liveScrollDirection mergeSameDanmu sameDanmuWindowSeconds showGiftWindowEffect
    displayWindowFilters windowAppearance eventExpiry stickyEvents eventStyleSettings startOnBoot autoConnectOnStartup reviewOpenCurrentOwner reviewArchiveRetentionDays reviewOwnerRetentionDays reviewPinnedOwnerRoomIds
    scene layout regions panes filters events themeId styleId binding bindings theme layoutMode columns rows direction padding spacing opacity enabledTypes minPrice
    avatar showAvatar showTime showTimestamp showMedal showGuard showUsername fontWeight lineHeight showPrice showGiftName showGiftPrice animation animationEnabled animationDuration themeAnimationPriority
    voice engine speechRate pitch playbackGain volume eventIntervalSeconds shortcutActions commonMenuActions moreMenuActions personalBroadcast promptIntervalSeconds promptToTtsIntervalSeconds rules speakUsername
    blockBigEmoteDanmu blockLowPriceSuperChat blockLowPriceGuard outputScope monitorDeviceSelected streamDeviceSelected queueMode queueLimit overflowPolicy expiryEnabled expirySeconds eventEnabled priorities customHttpPreset fishAudioFormat hasFishAudioReference
    archive review health writer owner session connection quality recordingStatus stopReason qualityReasons qualityReason favoriteCount nicknameCount readingStateCount pageCount projected actions rawEventCount sourceRawEventCount renderCount sampleRefs ownerMode ownerSessionFilters ownerEventSearch ownerEventResultNavigation lastTargetFound succeeded lastCount lastPathProvided import readingEventKey activeKeys activeFilterKeys filterKeys searchScope sort hasSearchText
    userId uid ownerId obsId presetId profileId sceneId deviceId lastFlushAt lastWriteAt updatedAt createdAt
    ".split_whitespace()).collect()
});
static PRIVATE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)[:/\\@=]|%[0-9a-f]{2}|[a-z0-9_-]{20}|[0-9]{5}|[a-z0-9-]+\.[a-z]{2,}\b|cookie|sessdata|bili_jct|buvid|bearer|token|api.?key|secret|password|authorization|stream.?key|密钥|验证码|密码|推流码|二维码|房间号|\buid\b").unwrap()
});
static VERSION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\d{1,3}\.\d{1,3}\.\d{1,6}(\.\d{1,6})?$").unwrap());
static BUILD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[a-f0-9]{12}(-dirty)?$").unwrap());

pub(super) struct Share {
    origin: i64,
    salt: uuid::Uuid,
}
static UI_FRAMES: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[A-Za-z0-9_-]{8}:[0-9]{1,7}:[0-9]{1,8}(,[A-Za-z0-9_-]{8}:[0-9]{1,7}:[0-9]{1,8}){0,9}$").unwrap()
});
impl Share {
    pub fn new(now: u64) -> Self {
        Self {
            origin: now as i64,
            salt: uuid::Uuid::new_v4(),
        }
    }

    fn alias(&self, raw: &str) -> Value {
        let hash = Sha256::new()
            .chain_update(self.salt.as_bytes())
            .chain_update(raw)
            .finalize();
        format!("ref-{:.24}", format!("{hash:x}")).into()
    }

    pub fn clean(&mut self, value: &mut Value, details: bool) {
        self.visit("", value, details);
    }

    fn visit(&mut self, key: &str, v: &mut Value, details: bool) -> bool {
        if v.is_null() {
            return true;
        }
        if matches!(
            key,
            "t" | "timestamp"
                | "markedAt"
                | "windowStart"
                | "windowEnd"
                | "from"
                | "to"
                | "startedAt"
                | "endedAt"
                | "deadline"
                | "startTime"
                | "endTime"
                | "createdAt"
                | "changedAt"
                | "updatedAt"
                | "lastFlushAt"
                | "lastWriteAt"
                | "start"
                | "end"
        ) {
            let Some(mut n) = v.as_i64().or_else(|| v.as_str()?.parse().ok()) else {
                return false;
            };
            if n <= 0 {
                return false;
            }
            if n < 100_000_000_000
                && matches!(
                    key,
                    "t" | "timestamp" | "startTime" | "endTime" | "start" | "end"
                )
            {
                n *= 1000
            }
            *v = (n - self.origin).into();
            return true;
        }
        match v {
            Value::Object(o) => {
                let note = o.get("note").is_some_and(Value::is_string);
                let feature = o.contains_key("snapshotSchema");
                let collection = key == "collection";
                o.retain(|k, x| {
                    if matches!(
                        k.as_str(),
                        "windowX" | "windowY" | "monitorWorkAreaX" | "monitorWorkAreaY"
                    ) {
                        return false;
                    }
                    if matches!(
                        k.as_str(),
                        "text" | "content" | "original" | "translated" | "reasonText"
                    ) || (k == "translation" && x.is_string())
                    {
                        return details && x.as_str().is_some_and(|s| !PRIVATE.is_match(s));
                    }
                    if k == "id" && feature {
                        return x.as_str().is_some_and(|s| TERMS.contains(s));
                    }
                    if k == "id" && collection {
                        return self.visit("collectionId", x, details);
                    }
                    (FIELDS.contains(k.as_str()) || TERMS.contains(k.as_str()))
                        && self.visit(k, x, details)
                });
                if note {
                    o.insert("hasNote".into(), true.into());
                }
            }
            Value::Array(a) => a.retain_mut(|x| self.visit(key, x, details)),
            _ if matches!(
                key,
                "id" | "uid"
                    | "userId"
                    | "roomId"
                    | "ownerId"
                    | "reviewPinnedOwnerRoomIds"
                    | "collectionId"
                    | "markerId"
                    | "connectionId"
                    | "sessionId"
                    | "eventId"
                    | "eventIds"
                    | "eventKey"
                    | "archiveSessionId"
                    | "archiveId"
                    | "runtimeId"
                    | "requestId"
                    | "batchId"
                    | "stepId"
                    | "sourceRef"
                    | "renderRef"
                    | "obsId"
                    | "presetId"
                    | "profileId"
                    | "sceneId"
                    | "deviceId"
                    | "readingEventKey"
                    | "sampleRefs"
                    | "ruleKey"
            ) =>
            {
                *v = match v.as_str() {
                    Some(raw) => self.alias(raw),
                    None => self.alias(&v.to_string()),
                };
            }
            Value::String(s) => {
                if matches!(key, "jsFrames" | "componentFrames") {
                    return UI_FRAMES.is_match(s);
                }
                if TERMS.contains(s.as_str())
                    || (matches!(
                        key,
                        "key" | "keys" | "changedKeys" | "field" | "truncatedFields"
                    ) && FIELDS.contains(s.as_str()))
                    || (matches!(key, "version" | "appVersion" | "webviewRuntimeVersion")
                        && VERSION.is_match(s))
                    || (key == "buildId" && BUILD.is_match(s))
                {
                    return true;
                }
                if matches!(key, "code" | "remoteCode" | "httpStatus")
                    && s.len() <= 9
                    && s.parse::<i32>().is_ok()
                {
                    return true;
                }
                *v = self.alias(s);
            }
            Value::Number(n) if n.as_f64().is_some_and(|x| x.abs() >= 100_000_000_000.) => {
                return false
            }
            _ => (),
        }
        true
    }
}
