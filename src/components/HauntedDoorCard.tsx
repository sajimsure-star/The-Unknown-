import { useState } from 'react';
import { DoorOpen } from 'lucide-react';
import type { HauntedDoor } from '../data/doors';

interface HauntedDoorCardProps {
  door: HauntedDoor;
  isOpening: boolean;
  onOpen: (door: HauntedDoor) => void;
}

export function HauntedDoorCard({ door, isOpening, onOpen }: HauntedDoorCardProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <article
      className="group relative flex flex-col items-stretch justify-between transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1.5"
    >
      {/* Door Frame Outer Shadow & Atmospheric Halo */}
      <div className="relative flex flex-col overflow-hidden bg-[#0a0708] border border-[#3a1216]/70 transition-colors duration-300 group-hover:border-[#9e141c]/90 shadow-[0_24px_60px_rgba(0,0,0,0.88)]">
        {/* Clickable 3D Haunted Door Portal */}
        <button
          type="button"
          onClick={() => onOpen(door)}
          aria-label={`Open ${door.numeral}: ${door.title}`}
          className="door-perspective relative block w-full aspect-[3/4] overflow-hidden bg-[#030203] text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24] focus-visible:ring-inset"
        >
          {/* Abyssal darkness behind the swinging door leaf */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_70%_55%,rgba(145,10,18,0.45)_0%,rgba(12,2,3,0.95)_48%,#000000_85%)]"
          />

          {/* Glowing vertical crimson crack revealed on hover/open */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#c9141e]/55 via-[#6e080e]/20 to-transparent opacity-30 transition-opacity duration-500 group-hover:opacity-100"
          />

          {/* Swinging Door Leaf */}
          <div className={`door-leaf relative h-full w-full ${isOpening ? 'door-opening' : ''}`}>
            {imageError ? (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#17090b] via-[#0c0607] to-[#050303] px-4 text-center">
                <DoorOpen className="mb-3 h-10 w-10 text-[#9e141c]" aria-hidden="true" />
                <span className="font-[family-name:var(--font-display)] text-sm tracking-[0.18em] text-[#d6cdc9]">
                  {door.numeral}
                </span>
                <span className="mt-1 text-sm italic text-[#9e9490]">{door.title}</span>
              </div>
            ) : (
              <img
                src={door.image}
                alt={door.imageAlt}
                referrerPolicy="no-referrer"
                loading="eager"
                onError={() => setImageError(true)}
                className="h-full w-full object-cover object-center contrast-[1.08] brightness-[0.86] transition-all duration-500 group-hover:brightness-100 group-hover:contrast-[1.12]"
              />
            )}

            {/* Subtle lamp flicker veil */}
            <div
              aria-hidden="true"
              style={{ animationDelay: door.flickerDelay }}
              className="animate-lamp-flicker pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_15%,rgba(220,25,35,0.08)_0%,rgba(0,0,0,0.42)_88%)]"
            />

            {/* Measured bottom contrast scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#070506] via-[#070506]/65 to-transparent"
            />

            {/* Subtle blood-red threshold seam glow */}
            <div
              aria-hidden="true"
              style={{
                background: `radial-gradient(ellipse at 50% 100%, ${door.accentGlow} 0%, transparent 72%)`,
              }}
              className="animate-crimson-pulse pointer-events-none absolute inset-x-0 bottom-0 h-16 opacity-60 transition-opacity duration-500 group-hover:opacity-100"
            />
          </div>

          {/* Roman Numeral etched quietly along bottom edge of doorway */}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 px-4 flex items-end justify-between">
            <span className="font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.22em] text-[#e6dcdc] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              {door.numeral}
            </span>
          </div>
        </button>

        {/* Door Identity + Action */}
        <div className="flex flex-1 flex-col justify-between gap-4 border-t border-[#2d0f13]/80 bg-[#0b0708] p-4">
          <div className="min-w-0">
            <h2 className="font-[family-name:var(--font-display)] text-[15px] font-semibold tracking-[0.06em] text-[#e9e2de] truncate">
              {door.title}
            </h2>
            <p className="mt-1 text-[14px] leading-snug italic text-[#a89f9b]">
              {door.whisper}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpen(door)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap bg-[#8f0c14] px-4 py-2.5 font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.18em] text-[#fff6f6] border border-[#c9202a]/70 shadow-[0_0_20px_rgba(165,12,20,0.28)] transition-all duration-200 hover:bg-[#b5121b] hover:border-[#e8343f] hover:shadow-[0_0_28px_rgba(224,27,36,0.52)] active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4752] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0708]"
          >
            <DoorOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>DOOR OPEN</span>
          </button>
        </div>
      </div>
    </article>
  );
}
