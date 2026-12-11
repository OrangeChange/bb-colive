import {useLayoutEffect,useRef,type HTMLAttributes} from 'react';
import {observeNativeWidths} from '../themes/nativeWidthQueries';
/** 原生回退沿用原有容器，独立管理跨文档的尺寸监听。 */
export function NativeWidthSurface(props: HTMLAttributes<HTMLDivElement>) {
 const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>ref.current ? observeNativeWidths(ref.current) : undefined,[]);
 return <div {...props} ref={ref}/>;
}
