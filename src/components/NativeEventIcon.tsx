import lottery from '../assets/events/lottery.png';
import redpocket from '../assets/events/redpocket.webp';
import guardRedpocket from '../assets/events/guard-redpocket.webp';
import batteryRedpocket from '../assets/events/battery-redpocket.webp';
import superchat from '../assets/events/superchat.png';
import { SoundIcon } from './SoundIcon';

const marks = { lottery: 'pouch', redpocket: 'pocket', superchat: 'letter' } as const;
const images = { lottery, redpocket, superchat };

export function NativeEventIcon({ kind, rpType, visible = true, line, seal }: { kind: keyof typeof images; rpType?: number; visible?: boolean; line?: boolean; seal?: boolean }) {
  if (!visible) return null;
  if (seal) return <svg className="event-icon seal" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 21S1.5 14.6 1.8 8.5C2.1 1 10 1.7 12 7c2.3-5.2 10-5.4 10.2 1.1C22.3 14.2 12 21 12 21Z"
      fill="#ff985b" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
  </svg>;
  const src = kind !== 'redpocket' ? images[kind] : rpType === 2 ? guardRedpocket : rpType === 3 || rpType === 5 ? batteryRedpocket : redpocket;
  return <span className={`event-icon native-event-icon${kind === "redpocket" ? rpType === 2 ? " guard-pocket" : rpType === 3 || rpType === 5 ? " battery-pocket" : " standard-pocket" : ""}`} aria-hidden="true">
    {line ? <SoundIcon kind={marks[kind]} /> : <img src={src} alt="" draggable={false} />}
  </span>;
}
