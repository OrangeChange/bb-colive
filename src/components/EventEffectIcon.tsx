/** 图标尺寸与布局由事件语义类控制，按钮只提供手动播放。 */
export function EventEffectIcon({ src, className, label, onPlay }: { src: string | React.ReactElement; className: string; label: string; onPlay?: () => void }) {
  const image = typeof src === "string"
    ? <img className={onPlay ? "event-effect-image" : className} src={src} alt="" draggable={false} />
    : src;
  if (!onPlay) return image;
  return <button type="button" className={`${className} event-effect-trigger`} aria-label={label} title={label}
    onClick={event => { event.stopPropagation(); onPlay(); }}>
    {image}
  </button>;
}
