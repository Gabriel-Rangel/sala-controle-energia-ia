// Ícones SVG inline (sem dependências externas).
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 16, p: P) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  ...p,
});

export const IconPlay = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none" /></svg>
);
export const IconPause = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /></svg>
);
export const IconReset = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M4 12a8 8 0 1 0 2.3-5.6" /><path d="M4 4v4h4" /></svg>
);
export const IconClose = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M6 6l12 12M18 6L6 18" /></svg>
);
export const IconSearch = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
);
export const IconExternal = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);
export const IconExplode = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><rect x="3" y="9" width="4" height="6" rx="1" /><rect x="10" y="7" width="4" height="10" rx="1" /><rect x="17" y="9" width="4" height="6" rx="1" /></svg>
);
export const IconXray = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><circle cx="12" cy="12" r="8" /><path d="M12 4v16M4 12h16" strokeDasharray="2 2" /></svg>
);
export const IconPin = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" /><circle cx="12" cy="11" r="2" /></svg>
);
export const IconRotate = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" /></svg>
);
export const IconTarget = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></svg>
);
export const IconBolt = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M13 3L5 14h6l-1 7 8-11h-6z" /></svg>
);
export const IconFlame = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z" /></svg>
);
export const IconWell = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 3v18M8 7h8M9 11h6M7 21h10" /><rect x="10" y="13" width="4" height="6" rx="1" /></svg>
);
export const IconFan = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><circle cx="12" cy="12" r="2" /><path d="M12 10c0-4 1-6 3-6s2 3-1 6M14 12c4 0 6 1 6 3s-3 2-6-1M12 14c0 4-1 6-3 6s-2-3 1-6M10 12c-4 0-6-1-6-3s3-2 6 1" /></svg>
);
export const IconTransformer = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><rect x="5" y="9" width="14" height="11" rx="1" /><path d="M8 9V4M12 9V3M16 9V4M5 13H3M5 17H3M21 13h-2M21 17h-2" /></svg>
);
export const IconGraph = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="9" cy="18" r="2.5" /><path d="M8.2 7.2l7.5 1M7 8.3l1.5 7.3M16.5 10l-5.8 6.3" /></svg>
);
export const IconAgent = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><rect x="5" y="7" width="14" height="11" rx="3" /><path d="M12 7V4M9 12h.01M15 12h.01M9.5 15h5" /></svg>
);
export const IconHeart = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M3 12h4l2-4 3 8 2-4h7" /></svg>
);
export const IconGrid = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M4 20l4-16M12 20l2-16M20 20l-4-16M3 9h18M3 15h18" /></svg>
);
export const IconCheck = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconSpark = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" /></svg>
);
export const IconArrowLeft = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
);
export const IconCube = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></svg>
);
export const IconGenie = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M4 18c3 0 4-2 8-2s5 2 8 2" /><path d="M12 16c-3 0-5-2-5-5a5 5 0 0 1 10 0c0 3-2 5-5 5z" /><path d="M12 3v3" /></svg>
);
export const IconStack = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></svg>
);

export function classIcon(classe: string, size = 18) {
  switch (classe) {
    case 'BCS':
      return <IconWell size={size} />;
    case 'COMPRESSOR':
      return <IconFan size={size} />;
    case 'TURBINA_GAS':
      return <IconFlame size={size} />;
    case 'TRANSFORMADOR':
      return <IconTransformer size={size} />;
    default:
      return <IconCube size={size} />;
  }
}
