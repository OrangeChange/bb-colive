export interface SubmissionPage {items:{id:string;title:string;status:'processing'|'submitted'|'failed'|'unknown';reason?:string}[];page:number;total:number}
import type {ManagementKind,ManagementPage,ManagementChange,MultiCover,CoverTarget,GlobalMute,GlobalMuteChange} from './management'
export interface LiveRoom {roomId:number;uid:string;name:string;title:string;areaId:number;parentAreaId?:number;areaName?:string;parentAreaName?:string;coverUrl:string;coverStatus?:number;coverReason?:string;titleAuditStatus?:number;titleAuditReason?:string;multiCover?:MultiCover;restriction?:{status:number;reason:string;until:string};announcement:string;liveStatus:number;}
export interface LiveArea {id:number;parentId:number;name:string;parentName:string;}
export interface LiveCover {id:string;url:string;label?:string;status?:number;}
export interface LiveStreamInfo {server:string;key:string;protocol?:string;}
export interface LiveReplay {id:string;liveKey:string;roomId:number;title:string;startTime:number;endTime:number;duration:number;coverUrl:string;canDownload:boolean;canPublish:boolean;canPublishWhole?:boolean;wholePublishReason?:string;reason?:string;raw?:unknown;publishStatus?:'processing'|'submitted'|'failed';recordStatus?:'processing'|'ready'|'failed'|'unknown';publishReason?:string;videoUrl?:string;}
export interface ReplayPage {items:LiveReplay[];page:number;total:number;canPublish:boolean;reason?:string;}
export interface ReplayDownloadState {status:'pending'|'ready'|'failed';url?:string;urls?:string[];progress?:number;message?:string;}
export interface ReplayPublishInput {liveKey:string;title:string;startTime:number;endTime:number;description:string;tags:string[];coverUrl?:string;}
export interface ReplayPublishOptions {allowed:boolean;reason?:string;maxDuration?:number;officialUrl?:string;}
export interface LaunchItem {id:string;name:string;target:string;kind:'application'|'file'|'url';args:string;workingDirectory:string;delaySeconds:number;enabled:boolean;resolvedPath?:string;appId?:string;}
export interface LaunchCandidate {name:string;target:string;kind:'application'|'file'|'url';resolvedPath?:string;appId?:string;icon?:string;args?:string;workingDirectory?:string;processName?:string;background?:boolean;}
export interface LaunchResult {status:'started'|'already-running'|'opened';pid?:number;target:string;}
export interface LaunchBatch {id:string;itemIds:string[];waitSeconds:number;}
export interface StartupPreset {id:string;name:string;items:LaunchItem[];batches?:LaunchBatch[];obsProfile?:string;obsCollection?:string;obsScene?:string;obsSceneCollection?:string;}
export interface ObsConnectionSettings {enabled:boolean;host:string;port:number;password:string;}
export interface ObsStatus {connected:boolean;version?:string;profile?:string;collection?:string;scene?:string;profiles:string[];collections:string[];scenes:string[];streaming:boolean;recording:boolean;stats?:{cpuUsage?:number;memoryUsage?:number;activeFps?:number;renderSkippedFrames?:number;outputSkippedFrames?:number;outputBytes?:number;outputDuration?:number;};error?:string;}
export interface LiveControlSettings {presets:StartupPreset[];activePresetId:string;favoriteAreaIds:number[];titleHistory?:Record<string,string[]>;favoriteLaunchItems?:LaunchCandidate[];recentLaunchItems?:LaunchCandidate[];commonLaunchItems?:Record<string,LaunchCandidate>;obs:ObsConnectionSettings;}
export interface LaunchStep {id:string;label:string;status:'pending'|'running'|'completed'|'skipped'|'failed'|'cancelled';message?:string;}
export interface LaunchRunState {status:'idle'|'running'|'completed'|'partial'|'failed'|'cancelled';mode?:'launch'|'apply-live'|'start-live'|'stop-live';presetName?:string;steps:LaunchStep[];waitingSeconds?:number;current?:string;error?:string;}
export interface LiveControlApi {
 withDiagnostics(context:{requestId?:string;eventId?:string;roomId?:number}):LiveControlApi;
 getSubmissions(page?:number):Promise<SubmissionPage>;
 getGlobalMute():Promise<GlobalMute>;setGlobalMute(change:GlobalMuteChange):Promise<void>;
 getRoomManagement(kind:ManagementKind,page?:number):Promise<ManagementPage>;changeRoomManagement(change:ManagementChange):Promise<void>;setMultiCover(url:string,id?:string):Promise<void>;deleteMultiCover(id:string):Promise<void>;
 getRoom():Promise<LiveRoom>;getAreas():Promise<LiveArea[]>;getCoverHistory():Promise<LiveCover[]>;
 setRoomInfo(patch:{title?:string;areaId?:number;coverUrl?:string}):Promise<void>;
 getAnnouncement():Promise<string>;setAnnouncement(content:string):Promise<void>;
 uploadCover(bytes:number[],mime:string,fileName:string):Promise<string>;
 startLive(areaId:number):Promise<LiveStreamInfo>;stopLive():Promise<void>;
 getOwnRoomId():Promise<number>;
 getReplays(page:number,metadataOnly?:boolean):Promise<ReplayPage>;prepareReplayDownload(liveKey:string):Promise<ReplayDownloadState>;
 getReplayPublishOptions(replay:LiveReplay):Promise<ReplayPublishOptions>;publishWholeReplay(replay:LiveReplay,dynamic?:boolean):Promise<'preparing'|'submitted'>;publishReplay(input:ReplayPublishInput):Promise<unknown>;
}
export interface DownloadProgress {status:'preparing'|'downloading'|'completed'|'failed'|'cancelled';received:number;total?:number;progress?:number;filePath?:string;message?:string;}
export interface LiveControlState {
 room?:LiveRoom;areas:LiveArea[];areaLoadFailed?:boolean;covers:LiveCover[];replays?:ReplayPage;settings:LiveControlSettings;obs:ObsStatus;
 roomDraftDirty?:boolean;stopObsUnconfirmed?:boolean;loading:boolean;busy:boolean;roomStartUncertain?:boolean;hasBoundObs?:boolean;errorSource?:'start-live';error:string;notice:string;run:LaunchRunState;streamInfo?:LiveStreamInfo;verificationUrl?:string;qrCode?:string;verificationRequestId?:string;
 downloads:Record<string,DownloadProgress>;localCollections:{name:string;scenes:string[]}[];
 loadSubmissions(page?:number):Promise<SubmissionPage>;
 syncRoom():Promise<boolean>;refreshRoom():Promise<boolean>;refreshAreas():Promise<boolean>;refreshCovers():Promise<boolean>;
 saveRoom(patch:{title?:string;areaId?:number;coverUrl?:string}):Promise<boolean>;
 saveRoomDetails(patch:{title:string;areaId:number;announcement:string}):Promise<boolean>;
 saveAnnouncement(content:string):Promise<boolean>;saveEditedCover(bytes:number[],mime:string,fileName:string,target?:CoverTarget):Promise<boolean>;saveCoverUrl(url:string,target?:CoverTarget):Promise<boolean>;removeMultiCover(id:string,roomId:number):Promise<boolean>;loadGlobalMute():Promise<GlobalMute>;changeGlobalMute(change:GlobalMuteChange):Promise<boolean>;loadManagement(kind:ManagementKind,page?:number):Promise<ManagementPage>;changeManagement(change:ManagementChange,context?:{requestId?:string;eventId?:string}):Promise<boolean>;
 refreshReplays(page?:number):Promise<boolean>;downloadReplay(replay:LiveReplay):Promise<boolean>;cancelDownload(replayId:string):Promise<boolean>;
 getPublishOptions(replay:LiveReplay):Promise<ReplayPublishOptions>;publishWholeReplay(replay:LiveReplay,dynamic?:boolean):Promise<boolean>;publishReplay(input:ReplayPublishInput):Promise<boolean>;
 setSettings(patch:Partial<LiveControlSettings>):void;savePreset(preset:StartupPreset):void;deletePreset(id:string):void;selectPreset(id:string):void;
 connectObs():Promise<boolean>;disconnectObs():Promise<boolean>;refreshObs():Promise<boolean>;switchScene(name:string):Promise<boolean>;
 startRoom():Promise<boolean>;stopRoom():Promise<boolean>;startObsStream():Promise<boolean>;stopObsStream():Promise<boolean>;
 runItem(item:LaunchItem):Promise<boolean>;runPreset(mode:'launch'|'apply-live'):Promise<boolean>;retryFailedLaunch():Promise<boolean>;startBroadcast():Promise<boolean>;loadObsTarget(profile?:string,collection?:string):Promise<boolean>;cancelRun():void;stopAll():Promise<boolean>;
 clearFeedback():void;
}
