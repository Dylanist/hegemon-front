import type { SVGProps } from 'react';

// Hand-drawn period icons: a nobori banner for troops, a koban for gold, a
// gunbai war fan for upgrades, a hōroku fire bomb and so on.

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: P) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const Icon = {
  Troops: (p: P) => (
    <Svg {...p}>
      <path d="M6 22V2" strokeWidth={2.2} />
      <path d="M6 3h11v13H6" fill="currentColor" fillOpacity={0.18} />
      <path d="M9 7h5M9 11h5" />
    </Svg>
  ),
  Gold: (p: P) => (
    <Svg {...p}>
      <ellipse cx="12" cy="12" rx="7" ry="9.5" fill="currentColor" fillOpacity={0.15} />
      <path d="M9 7.5h6M9 12h6M9 16.5h6" />
    </Svg>
  ),
  Salt: (p: P) => (
    <Svg {...p}>
      <path d="M3 20c2.5-7 6-11 9-11s6.5 4 9 11z" fill="currentColor" fillOpacity={0.15} />
      <path d="M12 3v3M9.5 4.5l5 0" />
    </Svg>
  ),
  Castle: (p: P) => (
    <Svg {...p}>
      <path d="M5 21h14l-1.5-5h-11z" />
      <path d="M3 16h18l-4-4H7z" fill="currentColor" fillOpacity={0.15} />
      <path d="M6 12h12l-6-7z" fill="currentColor" fillOpacity={0.15} />
    </Svg>
  ),
  Market: (p: P) => (
    <Svg {...p}>
      <path d="M3 6h18" strokeWidth={2.2} />
      <path d="M5 6v9M9.5 6v11M14.5 6v11M19 6v9" />
      <path d="M4 21h16" />
    </Svg>
  ),
  Port: (p: P) => (
    <Svg {...p}>
      <path d="M3 15h18l-3 5H6z" fill="currentColor" fillOpacity={0.18} />
      <path d="M11 3v12" />
      <path d="M11 4l7 9h-7" fill="currentColor" fillOpacity={0.15} />
    </Svg>
  ),
  Cannon: (p: P) => (
    <Svg {...p}>
      <path d="M3 13l14-7 2 4-14 7z" fill="currentColor" fillOpacity={0.2} />
      <circle cx="9" cy="17" r="3.5" />
      <path d="M19.5 5.5l1.5-1M20.5 8.5h1.5" />
    </Svg>
  ),
  Menu: (p: P) => (
    <Svg {...p}>
      <path d="M4 7h16M4 12h16M4 17h16" strokeWidth={2.2} />
    </Svg>
  ),
  Fan: (p: P) => (
    <Svg {...p}>
      <path d="M12 3c5 0 8 3.5 8 8s-3.5 7-8 7-8-2.5-8-7 3-8 8-8z" fill="currentColor" fillOpacity={0.15} />
      <path d="M12 18v4M10 22h4M12 6v8" />
      <circle cx="12" cy="10" r="2" />
    </Svg>
  ),
  Scroll: (p: P) => (
    <Svg {...p}>
      <path d="M6 4h12v16H6z" fill="currentColor" fillOpacity={0.12} />
      <path d="M4 4h16M4 20h16M9 8h6M9 12h6M9 16h3" />
    </Svg>
  ),
  Seal: (p: P) => (
    <Svg {...p}>
      <rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor" fillOpacity={0.15} />
      <path d="M8 9h8M12 9v7M8 16h8" />
    </Svg>
  ),
  Spy: (p: P) => (
    <Svg {...p}>
      <path d="M3 11c3-6 15-6 18 0" />
      <path d="M2 12h20" strokeWidth={2.2} />
      <path d="M7 15c1.5 2 8.5 2 10 0" />
      <circle cx="12" cy="15.5" r="1.2" fill="currentColor" />
    </Svg>
  ),
  Spear: (p: P) => (
    <Svg {...p}>
      <path d="M4 20L18 6" strokeWidth={2.2} />
      <path d="M15 4l5-1-1 5-3 1z" fill="currentColor" fillOpacity={0.3} />
    </Svg>
  ),
  Withdraw: (p: P) => (
    <Svg {...p}>
      <path d="M10 6L4 12l6 6" />
      <path d="M4 12h10a6 6 0 0 1 6 6" />
    </Svg>
  ),
  Bomb: (p: P) => (
    <Svg {...p}>
      <circle cx="11" cy="14" r="7" fill="currentColor" fillOpacity={0.18} />
      <path d="M15 8.5l2.5-2.5M18 3.5l1 1.2M20.5 6l-1.5.4" />
    </Svg>
  ),
  Play: (p: P) => (
    <Svg {...p}>
      <path d="M7 4l13 8-13 8z" fill="currentColor" />
    </Svg>
  ),
  Pause: (p: P) => (
    <Svg {...p}>
      <path d="M8 4v16M16 4v16" strokeWidth={3} />
    </Svg>
  ),
  Close: (p: P) => (
    <Svg {...p}>
      <path d="M5 5l14 14M19 5L5 19" />
    </Svg>
  ),
  Sound: (p: P) => (
    <Svg {...p}>
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fillOpacity={0.15} />
      <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
    </Svg>
  ),
  Mute: (p: P) => (
    <Svg {...p}>
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fillOpacity={0.15} />
      <path d="M17 9l5 6M22 9l-5 6" />
    </Svg>
  ),
  Help: (p: P) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14" />
      <circle cx="12" cy="17.5" r=".6" fill="currentColor" />
    </Svg>
  ),
  Hourglass: (p: P) => (
    <Svg {...p}>
      <path d="M6 3h12M6 21h12M7 3c0 6 10 6 10 9s-10 3-10 9M17 3c0 6-10 6-10 9" />
    </Svg>
  ),
};
