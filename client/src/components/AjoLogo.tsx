import React from 'react';

export const AjoLogo: React.FC<{ size?: number }> = ({ size = 40 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="22" fill="#0d1711" stroke="#22c55e" strokeOpacity="0.35" strokeWidth="1.5" />
    <circle cx="24" cy="7.5" r="3" fill="#22c55e" />
    <circle cx="38" cy="15.5" r="2.6" fill="#4ade80" />
    <circle cx="38" cy="32.5" r="2.6" fill="#22c55e" />
    <circle cx="24" cy="40.5" r="3" fill="#4ade80" />
    <circle cx="10" cy="32.5" r="2.6" fill="#22c55e" />
    <circle cx="10" cy="15.5" r="2.6" fill="#4ade80" />
    <path
      d="M24 10.5V14M35.5 17L32 19M35.5 31L32 29M24 37.5V34M12.5 31L16 29M12.5 17L16 19"
      stroke="#22c55e"
      strokeWidth="1.4"
      strokeOpacity="0.65"
    />
    <path
      d="M24 14L31.5 17.5V24C31.5 29 28.2 32.8 24 34.5C19.8 32.8 16.5 29 16.5 24V17.5L24 14Z"
      fill="#166534"
      stroke="#86efac"
      strokeWidth="1.3"
    />
    <path
      d="M20.5 24L23 26.5L27.8 21.5"
      stroke="#ffffff"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const SegmentedRing: React.FC<{
  total: number;
  paidCount: number;
  minePaid: boolean;
  size?: number;
  strokeWidth?: number;
  centerLabel?: React.ReactNode;
}> = ({
  total,
  paidCount,
  minePaid,
  size = 64,
  strokeWidth = 6,
  centerLabel,
}) => {
  const safeTotal = Math.max(1, Math.min(total || 1, 16));
  const scaledPaid =
    total > 16
      ? Math.round((paidCount / total) * safeTotal)
      : Math.min(paidCount, safeTotal);
  const r = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  const gap = safeTotal > 1 ? 4 : 0;
  const segLen = Math.max(2, circ / safeTotal - gap);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {Array.from({ length: safeTotal }).map((_, idx) => {
          const rot = -90 + (360 / safeTotal) * idx;
          const isMeSeg = minePaid && idx === 0 && scaledPaid > 0;
          const isPaid = idx < scaledPaid;
          const stroke = isMeSeg
            ? 'var(--c-lilac)'
            : isPaid
              ? 'currentColor'
              : 'var(--c-border)';
          return (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={stroke}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={`${segLen} ${circ}`}
              transform={`rotate(${rot} ${cx} ${cy})`}
              opacity={isPaid || isMeSeg ? 1 : 0.8}
            />
          );
        })}
      </svg>
      {centerLabel && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          {centerLabel}
        </div>
      )}
    </div>
  );
};

export const ScoreGaugeArc: React.FC<{ score: number }> = ({ score }) => {
  const clamped = Math.max(0, Math.min(1000, score));
  const pct = clamped / 1000;
  // Semi-circle arc from 180deg (left) to 0deg (right), center (120, 110), radius 86
  const cx = 120;
  const cy = 110;
  const r = 86;
  const startAngle = Math.PI;
  const endAngle = 0;
  const currentAngle = Math.PI * (1 - pct);
  const dotX = cx + r * Math.cos(currentAngle);
  const dotY = cy - r * Math.sin(currentAngle);

  const arcPath = (a1: number, a2: number) => {
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy - r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy - r * Math.sin(a2);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };

  const label =
    clamped >= 800
      ? 'Excellent'
      : clamped >= 600
        ? 'Good'
        : clamped >= 450
          ? 'Fair'
          : 'Building';

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-[240px] h-[132px]">
        <svg viewBox="0 0 240 132" className="w-full h-full">
          <path
            d={arcPath(startAngle, endAngle)}
            fill="none"
            stroke="var(--c-surface-2)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          {pct > 0.01 && (
            <path
              d={arcPath(startAngle, currentAngle)}
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
          )}
          <circle
            cx={dotX}
            cy={dotY}
            r="8"
            fill="var(--c-lilac)"
            stroke="var(--c-surface)"
            strokeWidth="3"
          />
        </svg>
        <div className="absolute inset-x-0 bottom-3 flex flex-col items-center">
          <div className="num text-4xl font-extrabold tracking-tight leading-none">
            {clamped}
          </div>
          <div className="text-xs font-semibold text-[var(--c-muted)] mt-1">
            {label}
          </div>
        </div>
      </div>
      <div className="w-[200px] flex justify-between text-xs text-[var(--c-muted)] num -mt-1">
        <span>0</span>
        <span>1,000</span>
      </div>
    </div>
  );
};
