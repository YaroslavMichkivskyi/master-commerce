import { cx } from '../ui/cx';

// The drawing of the sign-in / sign-up brand panel: a processor on a circuit board — the
// shop sells computer hardware. Inline SVG in the theme's colours (accent, glow, lime):
// the same lines in both themes, other colours; no image to load. Decorative only.

type Tone = 'accent' | 'glow' | 'lime';

const STROKE: Record<Tone, string> = {
  accent: 'text-accent',
  glow: 'text-glow',
  lime: 'text-lime',
};

/** Traces from the chip's pins to the edge of the board, each ending in a via. */
const TRACES: { d: string; end: [number, number]; tone: Tone }[] = [
  // Up.
  { d: 'M160 68V44l-24-24H70', end: [70, 20], tone: 'accent' },
  { d: 'M185 68V26', end: [185, 22], tone: 'glow' },
  { d: 'M215 68V48l30-30h55', end: [300, 18], tone: 'lime' },
  { d: 'M240 68V58l22-22h88', end: [350, 36], tone: 'accent' },
  // Down.
  { d: 'M160 212v24l-24 24H60', end: [60, 260], tone: 'glow' },
  { d: 'M185 212v38', end: [185, 254], tone: 'accent' },
  { d: 'M215 212v28l25 25h80', end: [320, 265], tone: 'accent' },
  { d: 'M240 212v14l30 30h40', end: [310, 256], tone: 'lime' },
  // Left.
  { d: 'M128 100H96L70 74H24', end: [24, 74], tone: 'lime' },
  { d: 'M128 125H40', end: [36, 125], tone: 'accent' },
  { d: 'M128 155H86l-26 26H20', end: [20, 181], tone: 'glow' },
  { d: 'M128 180h-24l-20 20v30', end: [84, 234], tone: 'accent' },
  // Right.
  { d: 'M272 100h28l28-28h52', end: [380, 72], tone: 'glow' },
  { d: 'M272 125h88', end: [364, 125], tone: 'accent' },
  { d: 'M272 155h46l26 26h41', end: [385, 181], tone: 'lime' },
  { d: 'M272 180h18l20 20v40', end: [310, 244], tone: 'glow' },
];

/** Where the pins stand on each side of the chip (140…260 on both axes). */
const PINS = [160, 185, 215, 240];

export function CircuitArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 280"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid meet"
      className={cx('block', className)}
      fill="none"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        {/* One id per page: the panel is drawn once. */}
        <pattern id="circuit-dots" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.2" fill="currentColor" />
        </pattern>
        <linearGradient id="circuit-die" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="currentColor" className="text-accent" />
          <stop offset="0.7" stopColor="currentColor" className="text-glow" />
          <stop offset="1" stopColor="currentColor" className="text-lime" />
        </linearGradient>
      </defs>

      {/* The board: a grid of dots and two soft discs behind everything. */}
      <rect
        width="400"
        height="280"
        fill="url(#circuit-dots)"
        className="text-brand-panel-accent opacity-20"
      />
      <circle cx="340" cy="230" r="44" fill="currentColor" className="text-glow opacity-15" />
      <circle cx="56" cy="40" r="30" fill="currentColor" className="text-lime opacity-15" />

      {TRACES.map(({ d, end, tone }) => (
        <g key={d} stroke="currentColor" className={STROKE[tone]}>
          <path d={d} />
          <circle cx={end[0]} cy={end[1]} r="5" className="fill-brand-panel" />
        </g>
      ))}

      {/* The chip: pins on four sides, the package, the die. */}
      <g stroke="currentColor" className="text-brand-panel-accent">
        {PINS.map((at) => (
          <g key={at}>
            <path d={`M${at} 68v12M${at} 200v12M128 ${at - 60}h12M260 ${at - 60}h12`} />
          </g>
        ))}
        <rect x="140" y="80" width="120" height="120" rx="14" className="fill-brand-panel" />
      </g>
      <rect x="164" y="104" width="72" height="72" rx="8" fill="url(#circuit-die)" />
      <path
        d="M182 140h36M200 122v36"
        stroke="currentColor"
        className="text-brand-panel opacity-60"
      />
    </svg>
  );
}
