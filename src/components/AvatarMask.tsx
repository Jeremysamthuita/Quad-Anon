import React from 'react';
import { AVATAR_STICKER_LIBRARY } from '../data/avatarLibrary';

interface AvatarMaskProps {
  avatarStyle: string;
  size?: number;
  className?: string;
}

export const AvatarMask: React.FC<AvatarMaskProps> = ({
  avatarStyle,
  size = 28,
  className = '',
}) => {
  // Only load images from places we trust
  const storageUrl = import.meta.env.VITE_SUPABASE_URL
    ? `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/`
    : null;
  const allowed = ['data:image/', 'blob:', 'https://api.dicebear.com/'];
  if (storageUrl) allowed.push(storageUrl);

  const isImage = allowed.some((prefix) => avatarStyle?.startsWith(prefix));
  const sticker = AVATAR_STICKER_LIBRARY.find((s) => s.id === avatarStyle);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
      style={{ width: size, height: size, backgroundColor: 'var(--surface-2)' }}
    >
      {isImage ? (
        <img
          src={avatarStyle}
          alt="Avatar"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <span aria-hidden="true" style={{ fontSize: size * 0.6, lineHeight: 1 }}>
          {sticker?.emoji ?? '👻'}
        </span>
      )}
    </span>
  );
};
