import React from 'react';

interface LogoProps {
  className?: string;
  size?: number;
}

export const MaskedMortarboardLogo: React.FC<LogoProps> = ({ className = '', size = 36 }) => {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent-blue)] ring-2 ring-[var(--accent-blue)]/25 p-1.5 ${className}`}
      style={{ width: size, height: size }}
      aria-label="QuadAnon Masked Mortarboard Logo"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        {/* Mortarboard Cap Top Diamond */}
        <path
          d="M20 6L35 13L20 20L5 13L20 6Z"
          fill="#2A2E33"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />

        {/* Tassel */}
        <path
          d="M31 15V24C31 25.5 29.8 26.5 28.5 26.5"
          stroke="#D9A35B"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="28.5" cy="27" r="1.6" fill="#D9A35B" />

        {/* Shield / Incognito Hood Silhouette */}
        <path
          d="M10 16.5V26C10 32.5 20 36 20 36C20 36 30 32.5 30 26V16.5"
          fill="#17191C"
          stroke="#6FA3D2"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Incognito Eyes */}
        <circle cx="16" cy="23.5" r="1.9" fill="#6FA3D2" />
        <circle cx="24" cy="23.5" r="1.9" fill="#6FA3D2" />
      </svg>
    </div>
  );
};
