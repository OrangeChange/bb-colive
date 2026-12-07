import type { NativeThemeProjection } from './nativeThemeProjection';

export function startThemeTargets(ports: {
  restoreLive(): Promise<void>;
  restoreWindows(): Promise<void>;
  subscribeLive(apply: (projection:NativeThemeProjection)=>void): Promise<()=>void>;
  apply(projection:NativeThemeProjection): void;
  failed(target:'live'|'windows',error:unknown): void;
}): ()=>void {
  let disposed=false;
  let stop:(()=>void)|undefined;
  void (async()=>{
    try {
      await ports.restoreLive();
      if(disposed)return;
      const unsubscribe=await ports.subscribeLive(projection=>{if(!disposed)ports.apply(projection)});
      if(disposed)unsubscribe();else stop=unsubscribe;
    } catch(error){if(!disposed)ports.failed('live',error)}
  })();
  void ports.restoreWindows().catch(error=>{if(!disposed)ports.failed('windows',error)});
  return ()=>{disposed=true;stop?.()};
}
