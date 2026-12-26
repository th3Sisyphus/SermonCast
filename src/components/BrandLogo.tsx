import { useId } from "react";

interface Props {
  size?: number;
  className?: string;
}

export function BrandLogo({ size, className = "" }: Props) {
  const uid = useId().replace(/:/g, "");
  const bgId = `sc-bg-${uid}`;
  const beamId = `sc-beam-${uid}`;
  const clipId = `sc-clip-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="SermonCast logo"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0D172B" />
          <stop offset="55%" stopColor="#0F2744" />
          <stop offset="100%" stopColor="#080C14" />
        </linearGradient>
        <linearGradient id={beamId} x1="16" y1="16" x2="86" y2="86" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.42" />
          <stop offset="38%" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x="2" y="2" width="96" height="96" rx="22" />
        </clipPath>
      </defs>

      <rect x="2" y="2" width="96" height="96" rx="22" fill={`url(#${bgId})`} />

      <g clipPath={`url(#${clipId})`}>
        <polygon points="14.2,19.8 19.8,14.2 104,58 58,104" fill={`url(#${beamId})`} />
        <circle cx="17" cy="17" r="4" fill="#FBBF24" />
        <circle cx="17" cy="17" r="8" fill="#F59E0B" fillOpacity="0.22" />

        {/* Geometric Monogram S */}
        <path
          d="M 35.6 34.6 A 10 10 0 1 0 28 51 A 10 10 0 1 1 20.4 67.4"
          stroke="#F8FAFC"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Geometric Monogram C */}
        <path
          d="M 85.1 36.9 A 20 20 0 1 0 85.1 65.1"
          stroke="#F8FAFC"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
      </g>

      <rect
        x="2"
        y="2"
        width="96"
        height="96"
        rx="22"
        stroke="#38BDF8"
        strokeOpacity="0.28"
        strokeWidth="2"
      />
    </svg>
  );
}
