import React from 'react';
import {createRoot} from 'react-dom/client';
import {BlcSharedNativePartition} from '../../src/compat/blivechat/BlcSharedNativeFallback';
import {createPortal} from 'react-dom';
import {NativeWidthSurface} from '../../src/components/NativeWidthSurface';
import {mountBlivechatFallbackRoot} from '../../src/compat/blivechat/blivechatFallbackSurface';
import {NativeLayoutFixture} from './nativeLayoutRepair';
export function mountFallback(mode: 'blivechat' | 'blivechat-open' | 'laplace') {
 const host=document.createElement('div');host.dataset.nativeFallbackFixture='true';document.body.appendChild(host);
 const root=createRoot(host);
 if(mode==='laplace') {
  const shadow=mountBlivechatFallbackRoot(host,document,host);
  root.render(createPortal(<NativeWidthSurface className="theme-surface"><NativeLayoutFixture initialState={{theme:'card',target:'live',width:100,baseSize:16,contentScale:.7,avatar:true,baseSizeCase:true}} /></NativeWidthSurface>,shadow));
  return () => {root.unmount();host.remove();};
 }
 root.render(<BlcSharedNativePartition mode={mode} scale={.7}><NativeLayoutFixture initialState={{theme:'card',target:'live',width:100,baseSize:16,contentScale:.7,avatar:true,baseSizeCase:true}} /></BlcSharedNativePartition>);
 return () => {root.unmount();host.remove();};
}
