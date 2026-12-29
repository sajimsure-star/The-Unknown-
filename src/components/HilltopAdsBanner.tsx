import { memo, useEffect, useRef } from 'react';

const HILLTOPADS_ZONE_ID = '7797917';
const HILLTOPADS_BANNER_SRC =
  '//gummy-debt.com/btXfV.s/dfGEll0-Y/Wucd/PeDm/9NuQZ/U/ljkEPaTtc/3/O_TQcA5/MgTvchtBNoztcq5/NIzekOyLMEQm';

// Module-level guard prevents duplicate script execution under React StrictMode or re-mounts.
let hilltopBannerInjected = false;

interface HilltopScriptElement extends HTMLScriptElement {
  settings?: Record<string, unknown>;
}

/**
 * Single responsive Banner Ad placement for HilltopAds Zone 7797917.
 * Injects the exact provided script once inside a contained responsive wrapper
 * without modifying any existing Adsterra or Monetag integrations.
 */
export const HilltopAdsBanner = memo(function HilltopAdsBanner() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (hilltopBannerInjected) return;
    if (
      document.querySelector(
        `script[data-hilltopads-zone="${HILLTOPADS_ZONE_ID}"], script[src="${HILLTOPADS_BANNER_SRC}"]`,
      )
    ) {
      hilltopBannerInjected = true;
      return;
    }

    const script = document.createElement('script') as HilltopScriptElement;
    script.settings = {};
    script.src = HILLTOPADS_BANNER_SRC;
    script.async = true;
    script.referrerPolicy = 'no-referrer-when-downgrade';
    script.setAttribute('data-hilltopads-zone', HILLTOPADS_ZONE_ID);
    container.appendChild(script);
    hilltopBannerInjected = true;
  }, []);

  return (
    <section
      aria-label="Sponsored banner advertisement"
      data-hilltopads-container={HILLTOPADS_ZONE_ID}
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
