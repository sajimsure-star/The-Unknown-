import { memo, useEffect, useRef } from 'react';

const BANNER_ZONE_ID = '7798037';
const BANNER_SCRIPT_SRC =
  '//gummy-debt.com/bgXCVus.d/G-lr0QYUWDci/ge/mV9pu_ZOUmlNkRPhTacg3dOzTJgGwdMyzbcfttNfzbcR5BOhD/AT0/MfQt';

// Module-level guard prevents duplicate script execution under React StrictMode or re-mounts.
let banner7798037Injected = false;

interface BannerScriptElement extends HTMLScriptElement {
  settings?: Record<string, unknown>;
}

/**
 * Single responsive separate ad zone placement for Zone 7798037.
 * Injects the exact provided script once inside a contained responsive wrapper
 * without modifying Zones 7797917, 7797945, VAST, or any existing Adsterra/Monetag code.
 */
export const BannerAd7798037 = memo(function BannerAd7798037() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (banner7798037Injected) return;
    if (
      document.querySelector(
        `script[data-ad-zone="${BANNER_ZONE_ID}"], script[src="${BANNER_SCRIPT_SRC}"]`,
      )
    ) {
      banner7798037Injected = true;
      return;
    }

    const script = document.createElement('script') as BannerScriptElement;
    script.settings = {};
    script.src = BANNER_SCRIPT_SRC;
    script.async = true;
    script.referrerPolicy = 'no-referrer-when-downgrade';
    script.setAttribute('data-ad-zone', BANNER_ZONE_ID);
    container.appendChild(script);
    banner7798037Injected = true;
  }, []);

  return (
    <section
      aria-label="Sponsored advertisement"
      data-ad-container={BANNER_ZONE_ID}
      className="relative z-10 mx-auto mt-10 w-full max-w-[1440px] px-5 sm:px-8 lg:px-10"
    >
      <div className="flex w-full flex-col items-center border border-[#240e11]/80 bg-[#080506]/75 p-3 sm:p-4">
        <span className="mb-2 self-start text-[11px] uppercase tracking-[0.18em] text-[#9b8e8a]">
          Advertisement
        </span>
        <div
          ref={containerRef}
          className="flex w-full max-w-full min-h-[50px] items-center justify-center overflow-x-auto overflow-y-hidden"
        />
      </div>
    </section>
  );
});
