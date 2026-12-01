import { invoke } from '@tauri-apps/api/core'
import type { LaunchCandidate, LaunchItem, LaunchResult, ObsConnectionSettings } from './types'
export const obsConnect = (settings: ObsConnectionSettings) => invoke<{obsVersion?:string;obsWebSocketVersion?:string;[key:string]:unknown}>('live_control_obs_connect', { settings })
export const obsDisconnect = () => invoke<void>('live_control_obs_disconnect')
export const obsRequest = <T>(requestType:string, requestData?:Record<string,unknown>) => invoke<T>('live_control_obs_request', { requestType, requestData })
export const getInstalledLaunchItems = () => invoke<LaunchCandidate[]>('live_control_get_installed_launch_items')
export const getRunningLaunchItems = (details=true) => invoke<LaunchCandidate[]>('live_control_get_running_launch_items', { details })
export const inspectLaunchTarget = (target:string) => invoke<LaunchCandidate>('live_control_inspect_launch_target', { target })
export const launchItem = (item:LaunchItem) => invoke<LaunchResult>('live_control_launch_item', { item })
export const getLaunchIcon = (target:string) => invoke<string|null>('live_control_launch_icon', { target })
export const downloadReplayFile = (url:string,path:string,taskId:string) => invoke<{bytes:number}>('live_control_download_replay_file', { url, path, taskId })
export const cancelReplayDownload = (taskId:string) => invoke<void>('live_control_cancel_replay_download', { taskId })
export const getObsLocalCollections = () => invoke<{name:string;scenes:string[]}[]>('live_control_get_obs_local_collections')
