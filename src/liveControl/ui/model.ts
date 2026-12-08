export function cropRectangle(width:number,height:number,zoom:number,x:number,y:number,ratio=4/3) {
 const cropWidth=Math.min(width,height*ratio)/Math.max(1,zoom)
 const cropHeight=cropWidth/ratio
 return {x:(width-cropWidth)*Math.max(0,Math.min(1,x)),y:(height-cropHeight)*Math.max(0,Math.min(1,y)),width:cropWidth,height:cropHeight}
}
export function validClip(start:number,end:number,duration:number,maxDuration?:number) {
 return Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start&&end<=duration&&(!maxDuration||end-start<=maxDuration)
}
export function moveItem<T>(items:readonly T[],index:number,direction:-1|1):T[] {
 const next=[...items],target=index+direction
 if(index<0||index>=next.length||target<0||target>=next.length)return next
 ;[next[index],next[target]]=[next[target],next[index]]
 return next
}

export function clipPublishRange(replayStart:number,start:number,end:number) {
 return {startTime:replayStart+start,endTime:replayStart+end}
}

export interface RoomDraft {roomId:number;title:string;areaId:number;announcement:string}
export function syncRoomDraft(current:RoomDraft|null,previous:RoomDraft|null,next:RoomDraft):RoomDraft {
 if(!current||!previous||current.roomId!==next.roomId)return next
 return {roomId:next.roomId,title:current.title===previous.title?next.title:current.title,areaId:current.areaId===previous.areaId?next.areaId:current.areaId,announcement:current.announcement===previous.announcement?next.announcement:current.announcement}
}
export function dropItem<T extends {id:string}>(items:readonly T[],id:string,targetId:string,before:boolean):T[] {
 const from=items.findIndex(item=>item.id===id),target=items.findIndex(item=>item.id===targetId)
 if(from<0||target<0||from===target)return [...items]
 const next=[...items],insertion=target+(before?0:1)
 const [item]=next.splice(from,1)
 next.splice(insertion-(from<insertion?1:0),0,item)
 return next
}

export function panCrop(width:number,height:number,zoom:number,position:{x:number;y:number},dx:number,dy:number,displayWidth:number,ratio=4/3) {
 const crop=cropRectangle(width,height,zoom,position.x,position.y,ratio),scale=crop.width/Math.max(1,displayWidth)
 const offset=(at:number,delta:number,remaining:number)=>remaining>0?Math.max(0,Math.min(1,at-delta*scale/remaining)):.5
 return {x:offset(position.x,dx,width-crop.width),y:offset(position.y,dy,height-crop.height)}
}
export function zoomCrop(width:number,height:number,from:number,to:number,position:{x:number;y:number},ratio=4/3) {
 const old=cropRectangle(width,height,from,position.x,position.y,ratio),next=cropRectangle(width,height,to,.5,.5,ratio)
 const offset=(center:number,size:number,total:number)=>total>size?Math.max(0,Math.min(1,(center-size/2)/(total-size))):.5
 return {x:offset(old.x+old.width/2,next.width,width),y:offset(old.y+old.height/2,next.height,height)}
}
export function collectTitles(...groups:readonly string[][]):string[] {return [...new Set(groups.flat().map(value=>value.trim()).filter(Boolean))].slice(0,50)}
export function filterAreas<T extends {parentName:string;name:string}>(areas:readonly T[],query:string):T[] {const search=query.trim().toLocaleLowerCase();return areas.filter(area=>`${area.parentName} ${area.name}`.toLocaleLowerCase().includes(search))}


export function formatClipTime(seconds:number):string {
 const total=Math.max(0,Math.floor(seconds))
 return [Math.floor(total/3600),Math.floor(total/60)%60,total%60].map(value=>String(value).padStart(2,'0')).join(':')
}
export function parseClipTime(value:string):number {
 const match=/^(\d+):([0-5]\d):([0-5]\d)$/.exec(value.trim())
 return match?Number(match[1])*3600+Number(match[2])*60+Number(match[3]):NaN
}
