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
    "M19 5.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM16 8.5V29M10 12h12",
    "M4 17.5C5 23 10 27.5 16 29c6-1.5 11-6 12-11.5",
    "M2.5 23 4 17.5l5 2M23 19.5l5-2 1.5 5.5"
  ],
  admiral: [
    "M16 1.5C17.1 4.9 18.4 6.2 22.3 7.5 18.6 8.5 17.3 9.8 16 13.5 14.7 9.8 13.4 8.5 9.7 7.5 13.6 6.2 14.9 4.9 16 1.5Z",
    "M16 13.5V29M10.4 16.9h11.2",
    "M5 20C6 24.4 10 27.3 16 29c6-1.7 10-4.6 11-9M2.6 23.8l2.2-4.7 4.6 2.1m13.2 0 4.6-2.1 2.2 4.7"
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

type Mark = keyof typeof strokes | "wave";

export function SoundIcon({ kind, className = "" }: { kind: Mark; className?: string }) {
  if (kind === "wave") {
    return <svg className="wave" viewBox="0 0 32 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      {[3, 9, 16, 6, 12, 7, 3].map((height, i) =>
        <path key={i} d={`M${1.6 + i * 4.8} ${10 - height / 2}v${height}`} style={{ animationDelay: `${70 + i * 28}ms` }} />
      )}
    </svg>;
  }

  const guard = kind === "anchor" || kind === "admiral" || kind === "governor";
  return <svg className={`ink ${className}`} viewBox={guard ? "0 0 32 32" : "0 0 24 24"} fill="none" stroke="currentColor"
    strokeWidth={guard ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {strokes[kind].map(d => <path key={d} d={d} pathLength="1" />)}
    {kind === "governor" && <g>
      <path pathLength="1" d="M16 5A11 11 0 0 0 16 27" />
      <path pathLength="1" d="M16 5A11 11 0 0 1 16 27" />
      <path d="M16 5V2M16 27v3M6.5 10.5 4 9M25.5 10.5 28 9M6.5 21.5 4 23M25.5 21.5 28 23" />
    </g>}
  </svg>;
}
