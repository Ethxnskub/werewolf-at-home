import { useState } from 'react';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .map((part) => Array.from(part)[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export const avatarUrl = (id: string) => `/api/avatars/${encodeURIComponent(id)}`;

/** Whether to show the picture: there is one, and it loaded. */
function usePicture(avatar: string | null | undefined) {
  const [broken, setBroken] = useState<string | null>(null);
  return avatar && avatar !== broken ? { src: avatarUrl(avatar), onError: () => setBroken(avatar) } : null;
}

/** A player's round icon: their picture, or their initials. */
export function Avatar({ name, avatar, className }: { name: string; avatar?: string | null; className: string }) {
  const picture = usePicture(avatar);
  return (
    <span className={className} aria-hidden="true">
      {picture ? <img className="photo" alt="" draggable={false} {...picture} /> : initials(name)}
    </span>
  );
}

/** The seat number alone, or on a small badge over the player's picture. */
export function SeatContent({ seatNo, avatar }: { seatNo: number | string; avatar?: string | null }) {
  const picture = usePicture(avatar);
  if (!picture) return <>{seatNo}</>;
  return (
    <>
      <img className="photo" alt="" draggable={false} {...picture} />
      <span className="photo-seat">{seatNo}</span>
    </>
  );
}

export function Seat({ player }: { player: { seatNo: number; avatar?: string | null } | undefined }) {
  return (
    <span className="seat">
      <SeatContent seatNo={player?.seatNo ?? '?'} avatar={player?.avatar} />
    </span>
  );
}
