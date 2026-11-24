export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-label="Atlântica Energia">
      <defs>
        <linearGradient id="bm-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF7A62" />
          <stop offset="1" stopColor="#FE5F45" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="15" fill="#0B2026" stroke="rgba(254,95,69,0.45)" />
      <path d="M32 11 L53 53 H42.6 L38.4 43.6 H25.6 L21.4 53 H11 Z M28.6 35.6 H35.4 L32 27.4 Z" fill="url(#bm-g)" />
      <path d="M14 47 Q32 39 50 47" stroke="#00B4D8" strokeWidth="2" fill="none" opacity="0.9" />
    </svg>
  );
}
