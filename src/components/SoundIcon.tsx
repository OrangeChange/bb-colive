const anchor = [
  "M14.3 4.5a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0ZM12 7v14M7.4 9.5h9.2",
  "M3.1 13.2c.6 4.1 4.2 7 8.9 8.3 4.7-1.3 8.3-4.2 8.9-8.3",
];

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
    ...anchor,
    "m1.7 17 1.2-4 3.7 1.6M17.4 14.6l3.7-1.6 1.2 4"
  ],
  admiral: [
    "M16 1.5C17.1 4.9 18.4 6.2 22.3 7.5 18.6 8.5 17.3 9.8 16 13.5 14.7 9.8 13.4 8.5 9.7 7.5 13.6 6.2 14.9 4.9 16 1.5Z",
    "M16 13.5V29M10.4 16.9h11.2",
    "M5 20C6 24.4 10 27.3 16 29c6-1.7 10-4.6 11-9M2.6 23.8l2.2-4.7 4.6 2.1m13.2 0 4.6-2.1 2.2 4.7"
  ],
  letter: [
    "M10.5 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h15.5a2 2 0 0 0 2-2v-6.3",
    "m2.6 7 8.1 6a1.9 1.9 0 0 0 2.1 0l3.3-2.4",
    "M18 1.7q.8 3.8 4.3 4.4Q18.6 7 18 10.7q-.7-3.8-4.3-4.6Q17.2 5.5 18 1.7Z"
  ],
  pouch: ["M9.2 7 6.8 2.8 12 4l5.2-1.2L14.8 7M7.5 7.3h9", "M9 7.5C2 12.4-1 21 12 21S22 12.4 15 7.5M12 11v6m-3-3h6"],
  pocket: ["M4 3h16v18H4ZM4 7q8 6 16 0", "M14 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z"],
  governor: [
    ...anchor,
    "M3 16.4 3.3 13l3.6 1.1M17.1 14.1l3.6-1.1.3 3.4",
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

  const viewBox = kind === "admiral" ? "0 0 32 32" : kind === "governor" ? "-8 -8 40 40" : "0 0 24 24";
  const width = kind === "admiral" ? 2.1 : kind === "governor" ? 2.35 : 1.65;
  return <svg className={`ink ${className}`} viewBox={viewBox} fill="none" stroke="currentColor"
    strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {strokes[kind].map(d => <path key={d} d={d} pathLength="1" />)}
    {kind === "governor" && <g strokeWidth="2.25">
      <path pathLength="1" d="M12-3A15 15 0 0 0 12 27" />
      <path pathLength="1" d="M12-3A15 15 0 0 1 12 27" />
      <path strokeWidth="2.8" d="M12-3v-3.3M12 27v3.3M-1 4.5l-2.8-1.65M25 4.5l2.8-1.65M-1 19.5l-2.8 1.65M25 19.5l2.8 1.65" />
    </g>}
  </svg>;
}
