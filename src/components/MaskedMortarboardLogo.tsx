import React from 'react';

interface LogoProps {
  className?: string;
  size?: number;
}

export const MaskedMortarboardLogo: React.FC<LogoProps> = ({ className = '', size = 36 }) => {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center bg-transparent ${className}`}
      style={{ width: size, height: size }}
      aria-label="QuadAnon Logo"
    >
      <img
        src="/logo-light.png"
        alt="QuadAnon"
        className="h-full w-full object-contain dark:hidden"
        draggable={false}
      />
      <img
        src="/logo-dark.png"
        alt="QuadAnon"
        className="hidden h-full w-full object-contain dark:block"
        draggable={false}
      />
    </div>
  );
};
