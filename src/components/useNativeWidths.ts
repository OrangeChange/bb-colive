import {useLayoutEffect} from 'react';
import {observeNativeWidths} from '../themes/nativeWidthQueries';
function findArea(document: Document, scope: string): HTMLElement | null {
 const area = document.querySelector<HTMLElement>(`[data-event-style-scope="${scope}"]`);
 if (area) return area;
 for (const frame of document.querySelectorAll('iframe')) {
  if (frame.contentDocument) {
   const framedArea = findArea(frame.contentDocument, scope);
   if (framedArea) return framedArea;
  }
 }
 return null;
}
export function useNativeWidths(scope: string, configuration = "") {
 useLayoutEffect(()=>{
  const element = findArea(document, scope);
  return element ? observeNativeWidths(element) : undefined;
 },[scope,configuration]);
}
