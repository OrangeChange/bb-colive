import {observeNativeWidths} from '../../themes/nativeWidthQueries';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { mountBlivechatFallbackRoot, type BlivechatFallbackStyle } from './blivechatFallbackSurface';

export function BlcSharedNativePartition({ children, scale, mode }: { children: ReactNode; scale: number; mode: 'blivechat' | 'blivechat-open' }) {
  const host = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (element) setRoot(mountBlivechatFallbackRoot(element, element.ownerDocument, element));
  }, []);
  useLayoutEffect(() => root ? observeNativeWidths(root) : undefined, [root]);
  return <div ref={host} className="blc-shared-native-partition" style={{ height: '100%', minHeight: 0 }}>
    {root && createPortal(<>
      <style>{`.event-area{padding:0!important;${mode === 'blivechat' ? 'scrollbar-width:var(--blc-source-scrollbar-width,thin);' : ''}}.event-row-slot[data-index]>.event-row-slot-content{display:flow-root;margin:0!important;padding:0!important}.event-row-slot{overflow:visible;contain:layout}`}</style>
      <div data-feed-coordinate-scale={scale} style={{ height: '100%', minHeight: 0 }}>{children}</div>
    </>, root)}
  </div>;
}

export function BlcSharedNativeFallback({ children, areaRef, eventStyle, pendingHeight }: {
  children: ReactNode;
  areaRef: RefObject<HTMLElement | null>;
  eventStyle: BlivechatFallbackStyle;
  pendingHeight: number;
}) {
  const host=useRef<HTMLDivElement>(null);
  const [root,setRoot]=useState<ShadowRoot | null>(null);
  useLayoutEffect(()=>{
    if(host.current && areaRef.current) setRoot(mountBlivechatFallbackRoot(host.current,host.current.ownerDocument,areaRef.current,eventStyle));
  },[areaRef,eventStyle.scope,eventStyle.css]);
  useLayoutEffect(() => root ? observeNativeWidths(root) : undefined, [root]);
  return <div ref={host} className="blc-shared-native-fallback" style={{minHeight:root ? undefined : pendingHeight}}>
    {root && createPortal(<div className="event-area theme-surface theme-target-live live" data-style-api="1" data-event-style-scope={eventStyle.scope}>{children}</div>,root)}
  </div>;
}
