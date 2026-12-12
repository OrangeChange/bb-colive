const strokes = {
  gift: [
    "M3.6 10v10.7h16.8V10M2 7h20v4H2ZM12 7v13",
    "M12 7C6.5-3 1.4 6.5 8.2 7M12 7c5.5-10 10.6-.5 3.8 0"
  ],
  free: [
    "M19.8 12c-1.1 3-4.6 5.9-8.8 8.8C7.6 18.4 1.8 14 1.8 9.3c0-5.3 6.5-6.4 9.2-1.5.7-1.4 1.8-2.3 3-2.8",
    "M19 1.8q.5 3.7 3.6 4.1Q19.7 6.5 19 10q-.7-3.5-3.6-4.1 3.1-.4 3.6-4.1Z"
  ],
  blind: [
    "M4.5 14v5l7.5 3 7.5-3v-5M12 16v5.4",
    "m1.5 12 3-3.1 7.5 2.6 7.5-2.6 3 3.1-7.2 2.8L12 11.5l-3.3 3.3Z",
    "M12 1q.6 3 3.1 3.5Q12.5 5 12 8q-.5-3-3.1-3.5Q11.4 4 12 1ZM4.7 4v1m14-1v1"
  ],
  anchor: [
    "M18.7 6.9a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 1 1 5.4 0ZM16 9.6V27.8M10.7 12.7h10.6",
    "M5.3 17.6C6.2 22.4 10.7 26.4 16 27.8c5.3-1.4 9.8-5.4 10.7-10.2",
    "M4 22.4 5.3 17.6l4.5 1.7M22.2 19.3l4.5-1.7 1.3 4.8"
  ],
  admiral: [
    "M16 4C17 7 18.1 8.1 21.5 9.2 18.3 10.1 17.1 11.2 16 14.5 14.9 11.2 13.7 10.1 10.5 9.2 13.9 8.1 15 7 16 4Z",
    "M16 14.5V28M11.1 17.4h9.8",
    "M6.4 20.1C7.3 24 10.8 26.5 16 28c5.2-1.5 8.7-4 9.6-7.9M4.3 23.5l1.9-4.1 4 1.8m11.6 0 4-1.8 1.9 4.1"
  ],
  letter: [
    "M10.5 5H4a2 2 0 0 0-2 2v11.5a2 2 0 0 0 2 2h15.5a2 2 0 0 0 2-2v-7.8",
    "m2.6 7 8.1 6a1.9 1.9 0 0 0 2.1 0l3.3-2.4",
    "M18 1.7q.8 3.8 4.3 4.4Q18.6 7 18 10.7q-.7-3.8-4.3-4.6Q17.2 5.5 18 1.7Z"
  ],
  pouch: ["M9.2 7 6.8 2.8 12 4l5.2-1.2L14.8 7M7.5 7.3h9", "M9 7.5C2 12.4-1 21 12 21S22 12.4 15 7.5M12 11v6m-3-3h6"],
  pocket: ["M2.5 2.5h19v19h-19ZM2.5 7q9.5 6 19 0", "M14.2 11a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 1 1 4.4 0Z"],
  governor: [
    "M18 10.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM16 12.5V23M12.5 15h7",
    "M9.5 17.5C10 20 13 22 16 23c3-1 6-3 6.5-5.5",
    "M9 20l.5-2.5 2.5.8M20 18.3l2.5-.8.5 2.5",
  ],
};

type Mark = keyof typeof strokes | "wave" | "fleet";

export function SoundIcon({ kind, className = "" }: { kind: Mark; className?: string }) {
  if (kind === "wave") {
    return <svg className="wave" viewBox="0 0 32 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      {[3, 9, 16, 6, 12, 7, 3].map((height, i) =>
        <path key={i} d={`M${1.6 + i * 4.8} ${10 - height / 2}v${height}`} style={{ animationDelay: `${70 + i * 28}ms` }} />
      )}
    </svg>;
  }

  if (kind === "fleet") {
    return <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className="ink">
        <path pathLength="1" d="M15 3v17M11 7 4 18h7M18.5 6c5 3.5 7.5 7.6 8.5 12h-8.5" />
        <path pathLength="1" d="M2.5 21.5h27l-4.5 5H7z" />
      </g>
      <path className="ripple" d="M3.5 29c3 1 5 .9 8-1 3 2.4 6 2.4 9 0 3 1.9 5 2 8 1" strokeWidth="1.45" />
      <path className="star" d="M25.5 1.5Q26.2 5.2 30 6q-3.8.7-4.5 4.5Q24.8 6.7 21 6q3.8-.8 4.5-4.5Z" fill="currentColor" stroke="none" />
    </svg>;
  }

  const guard = kind === "anchor" || kind === "admiral" || kind === "governor";
  return <svg className={`ink ${className}`} viewBox={guard ? "0 0 32 32" : "0 0 24 24"} fill="none" stroke="currentColor"
    strokeWidth={guard ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {strokes[kind].map(d => <path key={d} d={d} pathLength="1" />)}
    {kind === "governor" && <g className="governor-ring">
      <path pathLength="1" d="M16 5A11 11 0 0 0 16 27" />
      <path pathLength="1" d="M16 5A11 11 0 0 1 16 27" />
      <path className="governor-ticks" d="M16 5V2M16 27v3M6.5 10.5 4 9M25.5 10.5 28 9M6.5 21.5 4 23M25.5 21.5 28 23" />
    </g>}
  </svg>;
}
