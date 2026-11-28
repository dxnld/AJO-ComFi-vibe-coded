import React from 'react';

interface Props {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const SpiderEmptyState: React.FC<Props> = ({
  title,
  body,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <svg
        width="136"
        height="136"
        viewBox="0 0 136 136"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="mb-5"
        aria-hidden="true"
      >
        {/* Octagonal cobweb */}
        <path
          d="M68 12V124M12 68H124M28.4 28.4L107.6 107.6M107.6 28.4L28.4 107.6"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />
        <polygon
          points="68,14 106,30 122,68 106,106 68,122 30,106 14,68 30,30"
          stroke="currentColor"
          strokeOpacity="0.3"
          strokeWidth="1.2"
          fill="none"
        />
        <polygon
          points="68,30 95,41 106,68 95,95 68,106 41,95 30,68 41,41"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          fill="none"
        />
        <polygon
          points="68,46 84,52 90,68 84,84 68,90 52,84 46,68 52,52"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          fill="none"
        />
        {/* Black spider centered on web */}
        <ellipse
          cx="68"
          cy="74"
          rx="10"
          ry="12"
          fill="#050706"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
        <circle
          cx="68"
          cy="58"
          r="6.5"
          fill="#050706"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
        <path
          d="M62 60C54 54 46 53 42 46M60 65C50 63 44 65 38 62M60 70C50 72 44 77 39 81M62 76C54 83 49 90 46 97M74 60C82 54 90 53 94 46M76 65C86 63 92 65 98 62M76 70C86 72 92 77 97 81M74 76C82 83 87 90 90 97"
          stroke="#050706"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M62 60C54 54 46 53 42 46M60 65C50 63 44 65 38 62M60 70C50 72 44 77 39 81M62 76C54 83 49 90 46 97M74 60C82 54 90 53 94 46M76 65C86 63 92 65 98 62M76 70C86 72 92 77 97 81M74 76C82 83 87 90 90 97"
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
      </svg>
      <h3 className="font-display text-lg font-bold text-[var(--c-text)]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-xs text-sm text-[var(--c-muted)] leading-relaxed">
        {body}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary mt-5 min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
