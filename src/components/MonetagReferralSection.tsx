import { memo } from 'react';
import { ExternalLink, Globe } from 'lucide-react';

export const MONETAG_REFERRAL_URL = 'https://monetag.com/?ref_id=v1Rc';

/**
 * Monetag Referral Program link section (plain referral anchor, not an ad script).
 * Opens the exact referral URL in a new browser tab on user click.
 */
export const MonetagReferralSection = memo(function MonetagReferralSection() {
  return (
    <section
      aria-label="Monetag Referral Program"
      className="relative z-10 mx-auto mt-10 w-full max-w-[1440px] px-5 pb-6 sm:px-8 lg:px-10"
    >
      <div className="relative overflow-hidden border border-[#5a1c22]/85 bg-gradient-to-r from-[#0e0607] via-[#130709] to-[#0c0506] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.75)] sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#c81e28] to-transparent"
        />

        <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#731820] bg-[#1c080b]">
              <Globe className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-[family-name:var(--font-display)] text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e04850]">
                Publisher Referral Program
              </p>
              <h2 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.08em] text-[#f4ebe7] sm:text-xl">
                Monetize Your Website With Monetag
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#bfb3ae]">
                Run a website or blog? Join Monetag through our referral link to unlock global monetization formats and start earning from your traffic.
              </p>
            </div>
          </div>

          <a
            href={MONETAG_REFERRAL_URL}
            target="_blank"
            rel="noopener noreferrer sponsored"
            referrerPolicy="no-referrer-when-downgrade"
            className="inline-flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap border border-[#e01b24] bg-[#7f1119] px-6 py-2.5 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.14em] text-[#fff6f6] shadow-[0_0_24px_rgba(200,30,40,0.22)] transition-colors hover:bg-[#a61621] sm:w-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
          >
            <span>Earn with Monetag</span>
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
});
