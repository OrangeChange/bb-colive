import {biliGet} from './api';
import {useSession} from '../stores/session';
import {normalizeOfficialPool} from './officialBlindPool';

export async function getOfficialBlindPool(id:number){
  return normalizeOfficialPool(await biliGet(
    'https://api.live.bilibili.com/xlive/general-interface/v1/blindFirstWin/getInfo?'+new URLSearchParams({gift_id:String(id)}),
    useSession.getState().session?.cookie,
  ),id);
}
