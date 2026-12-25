import { useId } from 'react';

interface RaiLogoProps {
  size?: number;
  className?: string;
}

export function RaiLogo({ size = 32, className = '' }: RaiLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `rai-grad-${uid}`;
  const shineId = `rai-shine-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14B8A6" />
          <stop offset="55%" stopColor="#0D9488" />
          <stop offset="100%" stopColor="#0F766E" />
        </linearGradient>
        <linearGradient id={shineId} x1="20" y1="2" x2="20" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Outer precision squircle */}
      <rect x="2" y="2" width="36" height="36" rx="11" fill={`url(#${gradId})`} />
      <rect
        x="2.5"
        y="2.5"
        width="35"
        height="35"
        rx="10.5"
        stroke={`url(#${shineId})`}
        strokeWidth="1"
      />

      {/* Architectural R monogram */}
      <path
        d="M12.25 28.5V11.5H20.1C23.55 11.5 25.85 13.45 25.85 16.55C25.85 18.85 24.45 20.6 22.15 21.25L26.5 28.5H22.65L18.75 21.8H15.65V28.5H12.25ZM15.65 18.95H19.65C21.35 18.95 22.35 18.1 22.35 16.65C22.35 15.15 21.35 14.35 19.65 14.35H15.65V18.95Z"
        fill="#FFFFFF"
      />

      {/* Precision neural node / spark */}
      <path
        d="M30.2 8.2L31 10.6L33.4 11.4L31 12.2L30.2 14.6L29.4 12.2L27 11.4L29.4 10.6L30.2 8.2Z"
        fill="#CCFBF1"
      />
    </svg>
  );
}
