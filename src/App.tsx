import { useCallback, useEffect, useState } from 'react';
import { Lock, LogIn, Volume2, VolumeX } from 'lucide-react';
import { HauntedDoorCard } from './components/HauntedDoorCard';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { AdsterraSection, SponsoredLinkCard } from './components/AdsterraAds';
import { ShareWebsiteButton } from './components/ShareWebsite';
import { ContentProtection } from './components/ContentProtection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LuckyDrawSection } from './components/LuckyDrawSection';
import { MonetagDirectLinkCard } from './components/MonetagDirectLinkCard';
import { MonetagReferralSection } from './components/MonetagReferralSection';
import { HilltopAdsBanner } from './components/HilltopAdsBanner';
import { BannerAd7797945 } from './components/BannerAd7797945';
import { BannerAd7798037 } from './components/BannerAd7798037';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { testConnection } from './lib/firebase';
import { subscribeAdminSignInVisible } from './lib/adminSwitchClient';
import { CORRIDOR_BACKDROP, HAUNTED_DOORS, type HauntedDoor } from './data/doors';
import { horrorAudio } from './utils/horrorAudio';
import {
  clearGlobalLockIfExpired,
  formatCountdown,
  GLOBAL_LOCK_STORAGE_KEY,
  loadActiveGlobalLock,
  LOCK_MESSAGE,
  lockAllDoorsFor24Hours,
  type GlobalDoorLock,
} from './utils/doorLocks';

export default function App() {
  const [activeDoor, setActiveDoor] = useState<HauntedDoor | null>(null);
  const [openingDoorId, setOpeningDoorId] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());
  const [globalLock, setGlobalLock] = useState<GlobalDoorLock | null>(() =>
    loadActiveGlobalLock(Date.now()),
  );
  const [adminSwitchStatus, setAdminSwitchStatus] = useState<'loading' | 'visible' | 'hidden'>('loading');
  const [adminOpen, setAdminOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const normalizedPath = window.location.pathname.replace(/\/+$/, '');
    return (
      normalizedPath === '/admin' ||
      window.location.hash === '#admin' ||
      params.get('admin') === '1'
    );
  });

  // Boot Firestore connectivity check, subscribe to backend email-controlled Admin Sign-In switch,
  // and watch for private /admin, #admin, or ?admin=1 login routes
  useEffect(() => {
    void testConnection();
    const unsubSwitch = subscribeAdminSignInVisible(
      (visible) => {
        setAdminSwitchStatus(visible ? 'visible' : 'hidden');
      },
      () => {
        // Fail closed on error so login buttons stay hidden from public visitors
        setAdminSwitchStatus('hidden');
      },
    );

    const checkAdminRoute = () => {
      const params = new URLSearchParams(window.location.search);
      const normalizedPath = window.location.pathname.replace(/\/+$/, '');
      setAdminOpen(
        normalizedPath === '/admin' ||
          window.location.hash === '#admin' ||
          params.get('admin') === '1',
      );
    };

    window.addEventListener('hashchange', checkAdminRoute);
    window.addEventListener('popstate', checkAdminRoute);
    return () => {
      unsubSwitch();
      window.removeEventListener('hashchange', checkAdminRoute);
      window.removeEventListener('popstate', checkAdminRoute);
    };
  }, []);

  const handleCloseAdmin = useCallback(() => {
    setAdminOpen(false);
    try {
      const url = new URL(window.location.href);
      const normalizedPath = url.pathname.replace(/\/+$/, '');
      if (normalizedPath === '/admin') url.pathname = '/';
      if (url.hash === '#admin') url.hash = '';
      if (url.searchParams.has('admin')) url.searchParams.delete('admin');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore history errors
    }
  }, []);

  const isGlobalLocked = globalLock !== null && globalLock.expiresAt > now;
  const globalRemainingMs = isGlobalLocked && globalLock ? globalLock.expiresAt - now : 0;

  // Keep global lock synchronized across tabs, refreshes, and mobile tab wake-ups
  useEffect(() => {
    const syncLock = () => {
      const currentTime = Date.now();
      setNow(currentTime);
      setGlobalLock(loadActiveGlobalLock(currentTime));
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === GLOBAL_LOCK_STORAGE_KEY) {
        syncLock();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLock();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', syncLock);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', syncLock);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Real-time 1-second countdown ticker (runs only while the 24-hour waiting period is active)
  useEffect(() => {
    if (!globalLock) return;

    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      setGlobalLock((prev) => clearGlobalLockIfExpired(prev, currentTime));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [globalLock]);

  // Stop ambient drone while a door's video is playing so video audio is completely unobstructed
  useEffect(() => {
    if (activeDoor) {
      horrorAudio.stopAmbient();
    } else if (soundEnabled) {
      horrorAudio.startAmbient();
    }
  }, [activeDoor, soundEnabled]);

  useEffect(() => {
    return () => {
      horrorAudio.stopAmbient();
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next && !activeDoor) {
        horrorAudio.startAmbient();
      } else {
        horrorAudio.stopAmbient();
      }
      return next;
    });
  }, [activeDoor]);

  const handleOpenDoor = useCallback(
    (door: HauntedDoor) => {
      const currentTime = Date.now();
      // Re-verify persisted global 24-hour lock before allowing entry to any door
      const existingLock = loadActiveGlobalLock(currentTime);
      if (existingLock) {
        setNow(currentTime);
        setGlobalLock(existingLock);
        return;
      }

      const nextLock = lockAllDoorsFor24Hours(door.id, currentTime);
      setNow(currentTime);
      setGlobalLock(nextLock);

      if (soundEnabled) {
        horrorAudio.stopAmbient();
        horrorAudio.playDoorOpenEffect();
      }
      setOpeningDoorId(door.id);
      // Launch immediately inside the click gesture so unmuted video playback works cleanly
      setActiveDoor(door);
    },
    [soundEnabled],
  );

  const handleClosePlayer = useCallback(() => {
    const currentTime = Date.now();
    setNow(currentTime);
    setGlobalLock(loadActiveGlobalLock(currentTime));
    setActiveDoor(null);
    setOpeningDoorId(null);
  }, []);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#040304] text-[#ddd6d2]">
      {/* Fixed Haunted Stone Corridor Backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src={CORRIDOR_BACKDROP}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-35 scale-105"
        />
        {/* Deep Obsidian & Crimson Atmospheric Scrim */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_18%,rgba(120,8,14,0.22)_0%,rgba(6,3,4,0.82)_55%,#030203_96%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#040203]/85 via-[#060304]/45 to-[#030203]" />

        {/* Subtle Drifting Fog Veils */}
        <div
          className="animate-fog-slow absolute -inset-x-24 bottom-0 h-[48vh]"
          style={{
            background:
              'radial-gradient(ellipse 65% 50% at 30% 80%, rgba(160, 145, 145, 0.12), transparent 72%), radial-gradient(ellipse 55% 45% at 75% 88%, rgba(145, 16, 24, 0.16), transparent 70%)',
          }}
        />
        <div
          className="animate-fog-reverse absolute -inset-x-24 bottom-0 h-[36vh]"
          style={{
            background:
              'radial-gradient(ellipse 70% 55% at 55% 95%, rgba(130, 120, 122, 0.1), transparent 70%)',
          }}
        />

        {/* Cinema Film Grain & Heavy Corner Vignette */}
        <div className="horror-grain absolute inset-0 opacity-60" />
        <div className="absolute inset-0 shadow-[inset_0_0_160px_rgba(0,0,0,0.94)]" />
      </div>

      {/* Minimal Top Bar */}
      <header className="relative z-20 mx-auto flex w-full max-w-[1440px] items-center justify-between gap-8 px-6 py-5 sm:px-10">
        <a
          href="#doors"
          className="blood-title font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.2em] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
        >
          THE UNKNOWN
        </a>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium tracking-[0.06em] text-[#b8aea8]">
          <a href="#doors" className="hover:text-[#f2eae6] transition-colors whitespace-nowrap shrink-0">
            The Five Doors
          </a>
          <a href="#lucky-draw" className="hover:text-[#f2eae6] transition-colors whitespace-nowrap shrink-0">
            Lucky Draw
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {adminSwitchStatus === 'visible' && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 border border-[#731820] bg-[#1e070a]/90 px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.14em] text-[#f5e7e5] transition-colors hover:border-[#e01b24] hover:bg-[#2f0a0e] hover:text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
            >
              <LogIn className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
              <span>Admin Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 border border-[#3e161a] bg-[#0e0607]/85 px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.14em] text-[#dfd5d1] transition-colors hover:border-[#9e141c] hover:text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-[#e01b24]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-[#9e9390]" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
          </button>
        </div>
      </header>

      {/* Main Haunted Hallway */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center px-5 pb-16 pt-4 sm:px-8 lg:px-10">
        {/* Hero Masthead */}
        <section className="mx-auto mb-10 max-w-2xl text-center sm:mb-14">
          <h1
            className="blood-title font-[family-name:var(--font-display)] font-black uppercase tracking-[0.18em] leading-[1.06]"
            style={{ fontSize: 'clamp(2.5rem, 6vw, 5rem)', textWrap: 'balance' }}
          >
            THE UNKNOWN
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[#beb4af] sm:text-xl">
            Five sealed doors stand in the dark. Each hides its own terror—choose carefully before you open one.
          </p>
          <div className="mt-6 flex flex-col items-center">
            <ShareWebsiteButton />
          </div>
        </section>

        {/* Exactly 5 Haunted Doors */}
        <section id="doors" aria-label="Five haunted doors" className="w-full">
          {isGlobalLocked && globalLock && (
            <div
              role="status"
              aria-live="polite"
              className="mx-auto mb-8 flex max-w-2xl flex-col items-center gap-2 border border-[#731820]/85 bg-[#120608]/92 px-5 py-4 text-center shadow-[0_12px_36px_rgba(0,0,0,0.75)] sm:flex-row sm:justify-between sm:text-left"
            >
              <div className="flex items-center gap-3">
                <Lock className="h-5 w-5 shrink-0 text-[#e01b24]" aria-hidden="true" />
                <p className="text-[15px] leading-snug text-[#e8ded9]">{LOCK_MESSAGE}</p>
              </div>
              <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.12em] text-[#ff4d57] tabular-nums whitespace-nowrap shrink-0">
                {formatCountdown(globalRemainingMs)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5 lg:gap-5 xl:gap-6">
            {HAUNTED_DOORS.map((door) => (
              <HauntedDoorCard
                key={door.id}
                door={door}
                isOpening={openingDoorId === door.id}
                lockedUntil={isGlobalLocked && globalLock ? globalLock.expiresAt : null}
                now={now}
                onOpen={handleOpenDoor}
              />
            ))}
          </div>
        </section>

        {/* THE UNKNOWN – Lucky Mobile Draw Section */}
        <ErrorBoundary fallbackTitle="Lucky Mobile Draw Unavailable">
          <LuckyDrawSection />
        </ErrorBoundary>

        {/* Monetag Direct Link (single click-to-open placement) */}
        <MonetagDirectLinkCard />

        {/* HilltopAds Banner Ad (Zone 7797917 — single responsive placement) */}
        <HilltopAdsBanner />

        {/* Dedicated Responsive Adsterra Integration Section */}
        <AdsterraSection />

        {/* Banner Ad (Zone 7797945 — single responsive placement) */}
        <BannerAd7797945 />

        {/* Monetag Referral Program Link Section */}
        <MonetagReferralSection />

        {/* Separate Ad Zone (Zone 7798037 — single responsive placement) */}
        <BannerAd7798037 />
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col items-center justify-between gap-4 border-t border-[#291013]/60 px-6 py-6 text-center text-sm tracking-[0.06em] text-[#8d827e] sm:flex-row sm:text-left">
        <p>THE UNKNOWN — Once opened, keep your eyes on the dark.</p>
        <SponsoredLinkCard compact />
      </footer>

      {/* Fullscreen Embedded Video Player Overlay */}
      {activeDoor && <VideoPlayerModal door={activeDoor} onClose={handleClosePlayer} />}

      {/* Private Administrator Dashboard (only accessible via #admin or ?admin=1) */}
      {adminOpen && (
        <ErrorBoundary fallbackTitle="Admin Dashboard Unavailable">
          <AdminDashboardModal onClose={handleCloseAdmin} />
        </ErrorBoundary>
      )}

      {/* Client-Side Copy & Visibility Privacy Protection */}
      <ContentProtection />
    </div>
  );
}
