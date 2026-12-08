import {getUiLanguage} from '../i18n';

const messages={
wholeUnavailable:["平台未开放这场回放的整场投稿，请查看片段投稿是否可用，或前往平台处理。", "平台未開放這場回放的整場投稿，請查看片段投稿是否可用，或前往平台處理。", "Full replay publishing is unavailable for this replay. Check whether clip publishing is available, or visit the platform.", "このアーカイブは全編投稿を利用できません。クリップ投稿が利用可能か確認するか、プラットフォームで手続きしてください。"],
wholeAlreadySubmitted:["这场回放已投稿，请前往创作中心查看。", "這場回放已投稿，請前往創作中心查看。", "This replay has already been submitted. Check Creator Center.", "このアーカイブは投稿済みです。クリエイターセンターをご確認ください。"],
wholeNotReady:["这场回放暂不可整场投稿，请刷新或前往平台查看。", "這場回放暫不可整場投稿，請重新整理或前往平台查看。", "This replay is not ready for full publishing. Refresh or check the platform.", "現在このアーカイブは全編投稿できません。更新するかプラットフォームをご確認ください。"],
wholeFailed:["整场投稿未成功，请刷新后重试。", "整場投稿未成功，請重新整理後重試。", "Full replay submission failed. Refresh and try again.", "全編投稿に失敗しました。更新して再試行してください。"],

 publishBanned:['平台禁止此场回放投稿','平台禁止此場回放投稿','The platform does not allow publishing this replay.','このアーカイブは投稿できません。'],
 loginExpired:['登录已失效，请重新登录','登入已失效，請重新登入','Your session expired. Sign in again.','ログインの有効期限が切れました。再度ログインしてください。'],
 requestHttp:['平台请求失败（{status}），请稍后重试','平台請求失敗（{status}），請稍後重試','The platform request failed ({status}). Try again later.','リクエストに失敗しました（{status}）。時間をおいて再試行してください。'],
 requestFailed:['平台请求失败，请稍后重试','平台請求失敗，請稍後重試','The platform request failed. Try again later.','リクエストに失敗しました。時間をおいて再試行してください。'],
 platformRejected:['平台未接受请求（{code}），请检查直播间状态后重试','平台未接受請求（{code}），請檢查直播間狀態後重試','The platform rejected the request ({code}). Check your room status and try again.','リクエストが拒否されました（{code}）。ルームの状態を確認して再試行してください。'],
 noRoom:['当前账号尚未开通直播间','目前帳號尚未開通直播間','This account has no live room.','このアカウントには配信ルームがありません。'],
 roomOwner:['房间不属于当前登录账号','房間不屬於目前登入帳號','This room does not belong to the signed-in account.','このルームはログイン中のアカウントのものではありません。'],
 publishUnavailable:['当前账号未开放回放片段投稿','目前帳號未開放回放片段投稿','Replay clip publishing is not enabled for this account.','このアカウントではアーカイブのクリップ投稿が有効になっていません。'],
 replayFailed:['回放生成失败，请稍后重试','回放產生失敗，請稍後重試','Replay preparation failed. Try again later.','アーカイブの生成に失敗しました。時間をおいて再試行してください。'],
 replayPending:['平台正在合成回放，请稍后刷新','平台正在合成回放，請稍後重新整理','The platform is preparing the replay. Refresh later.','アーカイブを生成しています。しばらくしてから更新してください。'],
 uploadHttp:['封面上传失败（{status}），请稍后重试','封面上傳失敗（{status}），請稍後重試','Cover upload failed ({status}). Try again later.','カバーのアップロードに失敗しました（{status}）。時間をおいて再試行してください。'],
 uploadFailed:['封面上传失败','封面上傳失敗','Cover upload failed.','カバーのアップロードに失敗しました。'],
 noCoverUrl:['平台未返回封面地址，请重新上传','平台未回傳封面網址，請重新上傳','The platform returned no cover URL. Upload it again.','カバーのURLを取得できませんでした。再度アップロードしてください。'],
 verification:['平台要求完成实名认证后再开播','平台要求完成實名認證後再開播','Complete the platform identity verification before going live.','配信開始前にプラットフォームの本人確認を完了してください。'],
 noStreamUrl:['平台未返回推流地址，请检查直播间状态','平台未回傳推流位址，請檢查直播間狀態','The platform returned no streaming address. Check your room status.','配信先URLを取得できませんでした。ルームの状態を確認してください。'],
 refreshReplays:['请刷新回放列表后重试','請重新整理回放清單後重試','Refresh the replay list and try again.','アーカイブ一覧を更新して再試行してください。'],
 downloadUnavailable:['此场回放暂时无法下载','此場回放暫時無法下載','This replay is currently unavailable for download.','このアーカイブは現在ダウンロードできません。'],
 unsupportedMetadata:['回放片段投稿暂不支持简介和标签，请清空后提交，或在创作中心编辑','回放片段投稿暫不支援簡介和標籤，請清空後提交，或在創作中心編輯','Clip publishing does not support descriptions or tags. Clear them before submitting, or edit them in Creator Center.','クリップ投稿では説明とタグを設定できません。空欄で投稿するか、クリエイターセンターで編集してください。'],
 invalidRange:['请选择该场直播时间范围内的有效片段','請選擇該場直播時間範圍內的有效片段','Choose a valid clip within this broadcast.','この配信の時間内で有効なクリップ範囲を選択してください。'],
 wholeProcessing:["整场投稿正在处理，请稍后刷新状态。", "整場投稿正在處理，請稍後重新整理狀態。", "The full replay submission is processing. Refresh its status shortly.", "全編の投稿を処理中です。しばらくしてから状態を更新してください。"],
} as const;
type Key=keyof typeof messages;
export const apiMessages=Object.fromEntries(Object.entries(messages).map(([key,value])=>['liveControl.api.'+key,{'zh-CN':value[0],'zh-Hant':value[1],en:value[2],ja:value[3]}])) as Record<`liveControl.api.${Key}`,Record<'zh-CN'|'zh-Hant'|'en'|'ja',string>>;
export function ac(key:Key,params?:Readonly<Record<string,unknown>>):string {
 const text=apiMessages[`liveControl.api.${key}`][getUiLanguage()];
 return text.replace(/\{(\w+)\}/g,(placeholder,name:string)=>params&&Object.prototype.hasOwnProperty.call(params,name)?String(params[name]):placeholder);
}
export function platformApiText(value:unknown,fallback:Key,params?:Readonly<Record<string,unknown>>):string {
 return getUiLanguage()==='zh-CN'&&typeof value==='string'&&value.trim()?value:ac(fallback,params);
}
