import { useState } from 'react';
import { DoorOpen, Lock } from 'lucide-react';
import type { HauntedDoor } from '../data/doors';
import { formatCountdown } from '../utils/doorLocks';

interface HauntedDoorCardProps {
  door: HauntedDoor;
  isOpening: boolean;
  lockedUntil: number | null;
  now: number;
  onOpen: (door: HauntedDoor) => void;
}

export function HauntedDoorCard({ door, isOpening, lockedUntil, now, onOpen }: HauntedDoorCardProps) {
  const [imageError, setImageError] = useState(false);

  const remainingMs = lockedUntil !== null ? Math.max(0, lockedUntil - now) : 0;
  const isLocked = remainingMs > 0;
  const countdownText = formatCountdown(remainingMs);

  const handleTriggerOpen = () => {
    if (isLocked) return;
    onOpen(door);
  };

  return (
    <article
      data-door-id={door.id}
      data-door-locked={isLocked ? 'true' : 'false'}
      className={`group relative flex flex-col items-stretch justify-between transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isLocked ? '' : 'hover:-translate-y-1.5'
      }`}
    >
      {/* Door Frame Outer Shadow & Atmospheric Halo */}
      <div
        className={`relative flex flex-col overflow-hidden bg-[#0a0708] border transition-colors duration-300 shadow-[0_24px_60px_rgba(0,0,0,0.88)] ${
          isLocked
            ? 'border-[#2f1e20]/80'
            : 'border-[#3a1216]/70 group-hover:border-[#9e141c]/90'
        }`}
      >
        {/* Clickable 3D Haunted Door Portal (disabled when locked) */}
        <button
          type="button"
          onClick={handleTriggerOpen}
          disabled={isLocked}
          aria-disabled={isLocked}
          aria-label={
            isLocked
              ? `${door.numeral}: ${door.title} is locked. This door will be available again in ${countdownText}.`
              : `Open ${door.numeral}: ${door.title}`
          }
          className={`door-perspective relative block w-full aspect-[3/4] overflow-hidden bg-[#030203] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24] focus-visible:ring-inset ${
            isLocked ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          {/* Abyssal darkness behind the swinging door leaf */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_70%_55%,rgba(145,10,18,0.45)_0%,rgba(12,2,3,0.95)_48%,#000000_85%)]"
          />

          {/* Glowing vertical crimson crack revealed on hover/open when unlocked */}
          {!isLocked && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#c9141e]/55 via-[#6e080e]/20 to-transparent opacity-30 transition-opacity duration-500 group-hover:opacity-100"
            />
          )}

          {/* Swinging Door Leaf */}
          <div
            className={`door-leaf relative h-full w-full ${isOpening && !isLocked ? 'door-opening' : ''} ${
              isLocked ? 'door-locked' : ''
            }`}
          >
            {imageError ? (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#17090b] via-[#0c0607] to-[#050303] px-4 text-center">
                {isLocked ? (
                  <Lock className="mb-3 h-10 w-10 text-[#9e141c]" aria-hidden="true" />
                ) : (
                  <DoorOpen className="mb-3 h-10 w-10 text-[#9e141c]" aria-hidden="true" />
                )}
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
                className={`h-full w-full object-cover object-center transition-all duration-500 ${
                  isLocked
                    ? 'grayscale-[55%] brightness-[0.4] contrast-[1.04]'
                    : 'contrast-[1.08] brightness-[0.86] group-hover:brightness-100 group-hover:contrast-[1.12]'
                }`}
              />
            )}

            {/* Subtle lamp flicker veil (unlocked doors only) */}
            {!isLocked && (
              <div
                aria-hidden="true"
                style={{ animationDelay: door.flickerDelay }}
                className="animate-lamp-flicker pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_15%,rgba(220,25,35,0.08)_0%,rgba(0,0,0,0.42)_88%)]"
              />
            )}

            {/* Measured bottom contrast scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#070506] via-[#070506]/65 to-transparent"
            />

            {/* Subtle blood-red threshold seam glow (unlocked doors only) */}
            {!isLocked && (
              <div
                aria-hidden="true"
                style={{
                  background: `radial-gradient(ellipse at 50% 100%, ${door.accentGlow} 0%, transparent 72%)`,
                }}
                className="animate-crimson-pulse pointer-events-none absolute inset-x-0 bottom-0 h-16 opacity-60 transition-opacity duration-500 group-hover:opacity-100"
              />
            )}
          </div>

          {/* Locked 24-Hour Seal Overlay */}
          {isLocked && (
            <div
              role="status"
              aria-live="off"
              className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_46%,rgba(14,5,6,0.72)_0%,rgba(4,2,3,0.88)_75%)] px-4 text-center"
            >
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-[#a11b24]/80 bg-[#180709]/95 shadow-[0_0_28px_rgba(184,15,24,0.38)]">
                <Lock className="h-7 w-7 text-[#e01b24]" aria-hidden="true" />
              </div>

              <span className="font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.22em] text-[#e7dada]">
                LOCKED
              </span>

              <p className="mt-2.5 max-w-[190px] text-[13px] leading-snug text-[#d4cac6]">
                This door will be available again in{' '}
                <span className="block mt-1 font-[family-name:var(--font-display)] text-base font-bold tracking-[0.1em] text-[#ff4d57] tabular-nums">
                  {countdownText}
                </span>
              </p>
            </div>
          )}

          {/* Roman Numeral etched quietly along bottom edge of doorway */}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex items-end justify-between px-4">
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
              {isLocked
                ? `This door will be available again in ${countdownText}.`
                : door.whisper}
            </p>
          </div>

          {isLocked ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap border border-[#3d2124] bg-[#140b0c] px-4 py-2.5 font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.16em] text-[#9f8f8f] cursor-not-allowed"
            >
              <Lock className="h-4 w-4 shrink-0 text-[#c9141e]" aria-hidden="true" />
              <span className="tabular-nums">LOCKED · {countdownText}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTriggerOpen}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap bg-[#8f0c14] px-4 py-2.5 font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.18em] text-[#fff6f6] border border-[#c9202a]/70 shadow-[0_0_20px_rgba(165,12,20,0.28)] transition-all duration-200 hover:bg-[#b5121b] hover:border-[#e8343f] hover:shadow-[0_0_28px_rgba(224,27,36,0.52)] active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4752] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0708]"
            >
              <DoorOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>DOOR OPEN</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
