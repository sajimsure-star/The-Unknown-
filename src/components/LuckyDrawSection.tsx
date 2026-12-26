import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileText,
  Gift,
  Link2,
  MessageCircle,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { BD_DISTRICTS } from '../data/bdDistricts';
import {
  ANDROID_PRIZE_GALLERY,
  buildReferralShareUrl,
  captureReferralCodeFromUrl,
  checkReferralCode,
  createInitialPublicSummary,
  fetchMyReferralStatus,
  getPrizeImageById,
  loadTrackingTokenLocal,
  REFERRAL_TARGET,
  registerParticipant,
  subscribeReferralPublicStatus,
  WINNERS_COUNT,
  type MyReferralStatus,
  type ReferralPublicSummary,
} from '../services/referralService';
import { AnnualDrawSessionsPanel } from './AnnualDrawSessionsPanel';

const MILESTONES = [25, 50, 75, 100];

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function formatDateTimeDisplay(ms: number): string {
  try {
    return new Date(ms).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function LuckyDrawSection() {
  const [summary, setSummary] = useState<ReferralPublicSummary>(() => createInitialPublicSummary());
  const [syncError, setSyncError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Captured referral code from URL
  const [capturedRefCode] = useState<string>(() => captureReferralCodeFromUrl());
  const [referrerInfo, setReferrerInfo] = useState<{ valid: boolean; referrerName?: string } | null>(null);

  // Registration form state
  const formOpenedAtRef = useRef<number>(Date.now());
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedToken, setSubmittedToken] = useState('');

  // Status & Referral Sharing Panel
  const [lookupInput, setLookupInput] = useState<string>(() => loadTrackingTokenLocal());
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [myStatus, setMyStatus] = useState<MyReferralStatus | null>(null);

  // Rules accordion
  const [rulesOpen, setRulesOpen] = useState(false);

  // Live SSE subscription to public campaign progress (non-PII)
  useEffect(() => {
    const unsub = subscribeReferralPublicStatus(
      (next) => {
        setSummary(next);
        setSyncError('');
      },
      () => {
        setSyncError('Unable to sync live campaign counter right now. Please refresh.');
      },
    );
    return () => unsub();
  }, []);

  // Validate captured ?ref=CODE against backend
  useEffect(() => {
    if (!capturedRefCode) {
      setReferrerInfo(null);
      return;
    }
    let active = true;
    void checkReferralCode(capturedRefCode).then((result) => {
      if (active) setReferrerInfo(result);
    });
    return () => {
      active = false;
    };
  }, [capturedRefCode]);

  const handleLookupStatus = useCallback(async (tokenToFetch: string) => {
    const cleaned = tokenToFetch.trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Enter your personal tracking code.');
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    try {
      const status = await fetchMyReferralStatus(cleaned);
      setMyStatus(status);
      setLookupInput(cleaned);
    } catch (error) {
      setMyStatus(null);
      setLookupError(
        error instanceof Error ? error.message : 'No registration found for that tracking code.',
      );
    } finally {
      setLookupLoading(false);
    }
  }, []);

  // Auto-load saved tracking token on mount and refresh whenever live summary updates
  useEffect(() => {
    const saved = loadTrackingTokenLocal();
    if (saved) {
      void handleLookupStatus(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!myStatus || !lookupInput.trim()) return;
    let active = true;
    void fetchMyReferralStatus(lookupInput)
      .then((fresh) => {
        if (active) setMyStatus(fresh);
      })
      .catch(() => {
        // Keep current status on transient error
      });
    return () => {
      active = false;
    };
    // Only re-fetch when public counters change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.verifiedParticipantsCount, summary.totalEligibleReferrals, summary.drawCompleted]);

  const handleCopy = useCallback(async (text: string, key: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    }
  }, []);

  const handleSubmitRegistration = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');

    if (summary.campaignClosed) {
      setFormError('This campaign has reached 100 verified participants and is now closed.');
      return;
    }
    if (!district) {
      setFormError('Please select your District (জেলা).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerParticipant({
        fullName: fullName.trim(),
        mobileNumber: mobileNumber.trim(),
        district,
        thana: thana.trim(),
        fullAddress: fullAddress.trim(),
        referredByCode: referrerInfo?.valid ? capturedRefCode : undefined,
        website: honeypot,
        formOpenedAtMs: formOpenedAtRef.current,
      });

      setSubmittedToken(result.lookupToken);
      setLookupInput(result.lookupToken);
      setFullName('');
      setMobileNumber('');
      setDistrict('');
      setThana('');
      setFullAddress('');
      setHoneypot('');
      await handleLookupStatus(result.lookupToken);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Registration failed. Please check your details.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNativeShare = useCallback(async (shareUrl: string) => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopy(shareUrl, 'share-url');
      return;
    }
    try {
      await navigator.share({
        title: 'THE UNKNOWN – Free Android Smartphone Lucky Draw',
        text: 'Join THE UNKNOWN free Lucky Draw for a chance to win one of 5 Android smartphones!',
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  }, [handleCopy]);

  const campaignProgressPct = useMemo(() => {
    const target = summary.targetParticipants || REFERRAL_TARGET;
    return Math.min(100, Math.round((summary.verifiedParticipantsCount / target) * 100));
  }, [summary.verifiedParticipantsCount, summary.targetParticipants]);

  const myShareUrl = useMemo(() => {
    return myStatus?.referralCode ? buildReferralShareUrl(myStatus.referralCode) : '';
  }, [myStatus?.referralCode]);

  const myReferralPct = useMemo(() => {
    if (!myStatus) return 0;
    const target = myStatus.targetReferrals || REFERRAL_TARGET;
    return Math.min(100, Math.round((myStatus.verifiedReferralCount / target) * 100));
  }, [myStatus]);

  const shareMessage = myShareUrl
    ? `Join THE UNKNOWN Free Lucky Draw — 5 Android smartphones for 5 lucky winners! Register with my link: ${myShareUrl}`
    : '';

  const winningPrizeIds = useMemo(() => {
    return new Set(summary.drawResult?.winners.map((w) => w.prizeId) ?? []);
  }, [summary.drawResult]);

  return (
    <section
      id="lucky-draw"
      aria-labelledby="lucky-draw-heading"
      className="relative mx-auto mt-20 w-full max-w-[1360px] scroll-mt-10 border border-[#4c161b]/75 bg-[#090405]/92 px-5 py-10 shadow-[0_24px_70px_rgba(0,0,0,0.88)] sm:px-8 sm:py-12 lg:px-10"
    >
      {/* Top Crimson Hairline Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#c81e28] to-transparent"
      />

      {/* Section Header */}
      <div className="mx-auto max-w-3xl text-center">
        <p className="font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.26em] text-[#e04850]">
          100% Free Referral Campaign · No Payment Required
        </p>
        <h2
          id="lucky-draw-heading"
          className="blood-title mt-2 font-[family-name:var(--font-display)] text-2xl font-black uppercase tracking-[0.14em] sm:text-4xl"
        >
          THE UNKNOWN – LUCKY MOBILE DRAW
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-[#c9beb8] sm:text-lg">
          Register completely free and share your unique referral link. When{' '}
          <strong className="font-semibold text-[#f5ece8]">
            {summary.targetParticipants || REFERRAL_TARGET} unique participants
          </strong>{' '}
          are verified, the campaign closes automatically and{' '}
          <strong className="font-semibold text-[#f5ece8]">
            {summary.winnersCount || WINNERS_COUNT} different winners
          </strong>{' '}
          each win <strong className="font-semibold text-[#f5ece8]">1 Android smartphone</strong>.
        </p>
      </div>

      {/* 5 Fixed Annual Draw Sessions & Live Countdown Timers */}
      <AnnualDrawSessionsPanel />

      {/* 5 Android Smartphones Prize Gallery */}
      <div className="mt-9">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#3a161a] pb-3">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
            <h3 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.16em] text-[#f4ebe7]">
              Official Prize Gallery — 5 Android Smartphones (5 Winners)
            </h3>
          </div>
          <span className="text-xs uppercase tracking-[0.12em] text-[#b9ada7]">
            1 smartphone awarded per distinct winner
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {ANDROID_PRIZE_GALLERY.map((prize, idx) => {
            const isDrawnWinner = winningPrizeIds.has(prize.id);
            return (
              <article
                key={prize.id}
                className={`group relative flex flex-col overflow-hidden border bg-[#0e0708]/95 transition-colors ${
                  isDrawnWinner
                    ? 'border-[#4ade80] shadow-[0_0_24px_rgba(74,222,128,0.18)]'
                    : 'border-[#331417] hover:border-[#7a242c]'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#050304] lg:aspect-square">
                  <img
                    src={prize.image}
                    alt={prize.label}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b0506] via-transparent to-transparent" />
                  <span className="absolute left-2.5 top-2.5 border border-[#7a242c] bg-[#1a0507]/92 px-2 py-0.5 font-[family-name:var(--font-display)] text-[10px] font-bold uppercase tracking-[0.14em] text-[#f0d8d5]">
                    Prize #{idx + 1}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <h4 className="font-[family-name:var(--font-display)] text-sm font-bold leading-snug tracking-[0.06em] text-[#f4ebe7]">
                      {prize.label}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#b9aea8]">{prize.subtitle}</p>
                  </div>
                  <p className="mt-2.5 text-[11px] uppercase tracking-[0.12em] text-[#86efac]">
                    Free Entry · Android
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Live Public Transparency Metrics */}
      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <UserCheck className="mx-auto h-5 w-5 text-[#e04850]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-[11px] uppercase tracking-[0.14em] text-[#afa39e]">
            Verified Participants
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black text-[#f6eeea] tabular-nums">
            {summary.verifiedParticipantsCount} / {summary.targetParticipants}
          </p>
        </div>

        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <Users className="mx-auto h-5 w-5 text-[#e04850]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-[11px] uppercase tracking-[0.14em] text-[#afa39e]">
            Verified Referrals
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black text-[#f6eeea] tabular-nums">
            {summary.totalEligibleReferrals}
          </p>
        </div>

        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <Clock className="mx-auto h-5 w-5 text-[#fbbf24]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-[11px] uppercase tracking-[0.14em] text-[#afa39e]">
            Pending Review
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black text-[#fde68a] tabular-nums">
            {summary.pendingCount}
          </p>
        </div>

        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <Smartphone className="mx-auto h-5 w-5 text-[#4ade80]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-[11px] uppercase tracking-[0.14em] text-[#afa39e]">
            Total Prizes
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#bbf7d0]">
            {summary.winnersCount} Android Phones
          </p>
        </div>
      </div>

      {/* Campaign Progress Toward 100 Verified Participants */}
      <div className="mt-6 border border-[#4c191f] bg-[#0d0506]/95 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.18em] text-[#e8dcd7]">
            Campaign Progress Toward Automatic Draw
          </span>
          <span className="font-[family-name:var(--font-display)] text-sm font-black text-[#ff6c75] tabular-nums">
            {summary.verifiedParticipantsCount} / {summary.targetParticipants} ({campaignProgressPct}%)
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={summary.verifiedParticipantsCount}
          aria-valuemin={0}
          aria-valuemax={summary.targetParticipants}
          aria-label="Campaign progress toward 100 verified participants"
          className="mt-3 h-3 w-full overflow-hidden border border-[#4c161b] bg-[#140709]"
        >
          <div
            className="h-full bg-gradient-to-r from-[#7f1119] via-[#c81e28] to-[#ff5862] transition-all duration-700"
            style={{ width: `${campaignProgressPct}%` }}
          />
        </div>

        <div className="mt-2.5 grid grid-cols-4 text-[11px] font-semibold uppercase tracking-[0.12em] tabular-nums">
          {MILESTONES.map((step) => {
            const reached = summary.verifiedParticipantsCount >= step;
            return (
              <span
                key={step}
                className={`${step === 100 ? 'text-right' : step === 25 ? 'text-left' : 'text-center'} ${
                  reached ? 'text-[#4ade80]' : 'text-[#8c7e79]'
                }`}
              >
                {step} / 100
              </span>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border border-[#44191e] bg-[#120708] px-4 py-2.5 text-center text-sm text-[#e4d7d2]">
          {summary.drawCompleted ? (
            <>
              <Trophy className="h-4 w-4 shrink-0 text-[#4ade80]" aria-hidden="true" />
              <span>Campaign completed! All 5 winning participants have been automatically drawn below.</span>
            </>
          ) : summary.campaignClosed ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#fbbf24]" aria-hidden="true" />
              <span>Target of 100 verified participants reached — entries are now closed.</span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#e04850]" aria-hidden="true" />
              <span>
                {syncError ||
                  'Entries are open & free. Every submission is manually reviewed before receiving a unique referral link.'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* 5 Lucky Winners Announcement Section */}
      {summary.drawCompleted && summary.drawResult && (
        <div className="mt-8 border border-[#2d7a4a] bg-[#08150d]/95 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d4f31] pb-4">
            <div className="flex items-center gap-2.5">
              <Award className="h-6 w-6 text-[#4ade80]" aria-hidden="true" />
              <div>
                <h3 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.14em] text-[#f0fdf4] sm:text-xl">
                  Official 5 Lucky Winners Announced
                </h3>
                <p className="mt-0.5 text-xs uppercase tracking-[0.12em] text-[#86efac]">
                  Draw Completed: {formatDateTimeDisplay(summary.drawResult.drawnAtMs)} ·{' '}
                  {summary.drawResult.totalEligibleParticipants} Eligible Participants
                </p>
              </div>
            </div>
            <span className="border border-[#4ade80]/60 bg-[#0b2a17] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[#bbf7d0]">
              Server-Verified CSPRNG
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {summary.drawResult.winners.map((winner) => (
              <article
                key={`${winner.rank}-${winner.referralCode}`}
                className="flex flex-col overflow-hidden border border-[#2d6a45] bg-[#050d08]"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#040906]">
                  <img
                    src={getPrizeImageById(winner.prizeId)}
                    alt={winner.prizeLabel}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-center"
                  />
                  <span className="absolute left-2.5 top-2.5 border border-[#4ade80] bg-[#061c0f]/95 px-2.5 py-0.5 font-[family-name:var(--font-display)] text-[11px] font-black uppercase tracking-[0.12em] text-[#bbf7d0]">
                    Winner #{winner.rank}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5 text-center">
                  <div>
                    <p className="font-[family-name:var(--font-display)] text-base font-bold text-white">
                      {winner.displayName}
                    </p>
                    <p className="mt-0.5 text-xs text-[#a5d6b7]">{winner.district}</p>
                    <p className="mt-1.5 font-mono text-[11px] text-[#86efac]">
                      {winner.referralCode}
                    </p>
                  </div>
                  <p className="mt-3 border-t border-[#1d4f31] pt-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#dcfce7]">
                    {winner.prizeLabel}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <p
            className="mt-5 truncate border border-[#1d4f31] bg-[#040a06] px-3 py-2 font-mono text-[11px] text-[#86efac]"
            title={summary.drawResult.randomSeedHash}
          >
            SHA-256 Draw Proof: {summary.drawResult.randomSeedHash}
          </p>
        </div>
      )}

      {/* Main Split: Free Registration Form + My Referral Status & Share Panel */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* LEFT: Free Participant Registration Form */}
        <div className="border border-[#3a171b] bg-[#0c0506]/95 p-5 sm:p-7">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.12em] text-[#f2e8e4]">
              Free Participation Form
            </h3>
          </div>
          <p className="mt-1.5 text-sm text-[#b9ada7]">
            Submit your genuine information below. Duplicate phone numbers, repeat devices, fake entries, and self-referrals are blocked automatically.
          </p>

          {referrerInfo?.valid && capturedRefCode && (
            <div className="mt-4 flex items-center gap-2.5 border border-[#2d5a3e] bg-[#08150d] px-3.5 py-2.5 text-xs text-[#bbf7d0]">
              <Link2 className="h-4 w-4 shrink-0 text-[#4ade80]" aria-hidden="true" />
              <span>
                Invited by <strong className="text-white">{referrerInfo.referrerName}</strong>{' '}
                (<span className="font-mono">{capturedRefCode}</span>). Your registration counts toward their verified referrals once approved.
              </span>
            </div>
          )}

          {summary.campaignClosed ? (
            <div className="mt-5 border border-[#731820] bg-[#1a0709] p-5 text-sm text-[#ffccd0]">
              <p className="font-[family-name:var(--font-display)] font-bold uppercase tracking-[0.12em] text-white">
                Campaign Closed to New Entries
              </p>
              <p className="mt-2 leading-relaxed text-[#d9c7c4]">
                The target of {summary.targetParticipants} verified unique participants has been reached. No further submissions are accepted for this campaign.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitRegistration} className="mt-5 space-y-4">
              {/* Hidden anti-bot honeypot field */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="ref-website-field">Website</label>
                <input
                  id="ref-website-field"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="reg-fullname"
                  className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#d6c9c4]"
                >
                  Full Name
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="mt-1.5 min-h-[42px] w-full border border-[#441d21] bg-[#060304] px-3.5 text-sm text-[#f4ece8] placeholder:text-[#7a6e6a] focus:border-[#c81e28] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-mobile"
                  className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#d6c9c4]"
                >
                  Mobile Number
                </label>
                <input
                  id="reg-mobile"
                  type="tel"
                  required
                  minLength={10}
                  maxLength={18}
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="e.g. 01XXXXXXXXX"
                  className="mt-1.5 min-h-[42px] w-full border border-[#441d21] bg-[#060304] px-3.5 text-sm text-[#f4ece8] placeholder:text-[#7a6e6a] focus:border-[#c81e28] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-district"
                    className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#d6c9c4]"
                  >
                    District (জেলা)
                  </label>
                  <select
                    id="reg-district"
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full border border-[#441d21] bg-[#060304] px-3 text-sm text-[#f4ece8] focus:border-[#c81e28] focus:outline-none"
                  >
                    <option value="">Select District (জেলা)</option>
                    {BD_DISTRICTS.map((d) => (
                      <option key={d.en} value={d.en}>
                        {d.en} ({d.bn})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="reg-thana"
                    className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#d6c9c4]"
                  >
                    Thana / Upazila (থানা / উপজেলা)
                  </label>
                  <input
                    id="reg-thana"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={thana}
                    onChange={(e) => setThana(e.target.value)}
                    placeholder="Enter Thana / Upazila"
                    className="mt-1.5 min-h-[42px] w-full border border-[#441d21] bg-[#060304] px-3.5 text-sm text-[#f4ece8] placeholder:text-[#7a6e6a] focus:border-[#c81e28] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-address"
                  className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#d6c9c4]"
                >
                  Full Address
                </label>
                <textarea
                  id="reg-address"
                  required
                  minLength={8}
                  maxLength={400}
                  rows={2}
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="Village / Road, House, Post Office"
                  className="mt-1.5 w-full border border-[#441d21] bg-[#060304] p-3 text-sm text-[#f4ece8] placeholder:text-[#7a6e6a] focus:border-[#c81e28] focus:outline-none"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 border border-[#8a1e27] bg-[#21090c] p-3 text-sm text-[#ff878e]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {submittedToken && (
                <div
                  role="status"
                  className="space-y-2 border border-[#2d5a3e] bg-[#08150d] p-4 text-sm text-[#bbf7d0]"
                >
                  <div className="flex items-center gap-2 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.12em] text-[#4ade80]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Registration Submitted for Verification</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#d4efe0]">
                    Save your personal tracking code below. Once the administrator verifies your registration, your unique referral sharing link will unlock automatically.
                  </p>
                  <div className="flex items-center justify-between gap-2 border border-[#2d5a3e] bg-[#040c07] px-3 py-2">
                    <span className="font-mono text-xs font-bold text-white sm:text-sm">
                      {submittedToken}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(submittedToken, 'submitted-token')}
                      className="inline-flex items-center gap-1 text-xs uppercase tracking-[0.1em] text-[#86efac] hover:text-white cursor-pointer"
                    >
                      {copiedKey === 'submitted-token' ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 border border-[#e01b24] bg-[#7f1119] px-6 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.18em] text-white transition-colors hover:bg-[#a61621] cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Submitting...' : 'Submit Free Entry'}</span>
              </button>
              <p className="text-center text-[11px] text-[#9e918c]">
                Your mobile number and full address are strictly private and visible only to the authorized administrator for verification and prize delivery.
              </p>
            </form>
          )}
        </div>

        {/* RIGHT: Check Status & Unique Referral Sharing Panel */}
        <div className="flex flex-col border border-[#3a171b] bg-[#0c0506]/95 p-5 sm:p-7">
          <div className="flex items-center gap-2.5">
            <Share2 className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.12em] text-[#f2e8e4]">
              My Status &amp; Referral Link
            </h3>
          </div>
          <p className="mt-1.5 text-sm text-[#b9ada7]">
            Check your approval status, copy your personal referral link, and track your verified referrals toward 100.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLookupStatus(lookupInput);
            }}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Tracking code (e.g. CHK-...)"
              aria-label="Personal tracking code"
              className="min-h-[42px] flex-1 border border-[#441d21] bg-[#060304] px-3.5 text-sm text-[#f4ece8] placeholder:text-[#7a6e6a] focus:border-[#c81e28] focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookupLoading}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 border border-[#731820] bg-[#1c090c] px-5 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-[#f2e8e4] hover:border-[#e01b24] hover:bg-[#2a0d11] cursor-pointer disabled:opacity-60"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{lookupLoading ? 'Checking...' : 'Check'}</span>
            </button>
          </form>

          {lookupError && (
            <p role="alert" className="mt-3 flex items-center gap-2 text-xs text-[#ff878e]">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{lookupError}</span>
            </p>
          )}

          {myStatus ? (
            <div className="mt-5 flex-1 space-y-5 border border-[#4a1a20] bg-[#120709] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#341418] pb-3.5">
                <div>
                  <p className="font-[family-name:var(--font-display)] text-base font-bold text-white">
                    {myStatus.displayName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#b5a9a4]">
                    {myStatus.thana}, {myStatus.district}
                  </p>
                </div>
                <span
                  className={`border px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${
                    myStatus.status === 'approved'
                      ? 'border-[#4ade80] bg-[#0b2a17] text-[#bbf7d0]'
                      : myStatus.status === 'rejected'
                        ? 'border-[#8a1e27] bg-[#2a0b0f] text-[#ff9da3]'
                        : 'border-[#fbbf24]/70 bg-[#261d06] text-[#fde68a]'
                  }`}
                >
                  {myStatus.status === 'approved'
                    ? 'Approved'
                    : myStatus.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Verification'}
                </span>
              </div>

              {myStatus.status === 'pending' && (
                <p className="text-sm leading-relaxed text-[#d4c8c3]">
                  Your registration is awaiting administrator review. As soon as your account is approved, your unique referral ID, share buttons, and live referral counter will appear here.
                </p>
              )}

              {myStatus.status === 'rejected' && (
                <p className="text-sm text-[#ff878e]">
                  Reason: {myStatus.rejectionReason || 'Registration could not be verified.'}
                </p>
              )}

              {myStatus.status === 'approved' && myStatus.referralCode && (
                <div className="space-y-4">
                  {/* Unique Referral Code & Link */}
                  <div className="space-y-2 border border-[#2d5a3e] bg-[#07150d] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-[family-name:var(--font-display)] text-[11px] font-bold uppercase tracking-[0.16em] text-[#86efac]">
                        Your Unique Referral ID
                      </span>
                      <span className="font-mono text-sm font-black text-white">
                        {myStatus.referralCode}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 border border-[#234731] bg-[#040c07] px-3 py-2">
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#d4efe0]">
                        {myShareUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(myShareUrl, 'my-share-url')}
                        className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold uppercase tracking-[0.1em] text-[#86efac] hover:text-white cursor-pointer"
                      >
                        {copiedKey === 'my-share-url' ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Share Action Buttons (Anchor links — no window.open) */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(shareMessage)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-[#25d366]/50 bg-[#072613] px-3 text-xs font-bold uppercase tracking-[0.08em] text-[#bbf7d0] hover:bg-[#0d3b1e]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>

                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(myShareUrl)}&quote=${encodeURIComponent(shareMessage)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-[#38bdf8]/45 bg-[#071f2e] px-3 text-xs font-bold uppercase tracking-[0.08em] text-[#bae6fd] hover:bg-[#0c3147]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Messenger</span>
                    </a>

                    <a
                      href={`https://t.me/share/url?url=${encodeURIComponent(myShareUrl)}&text=${encodeURIComponent('Join THE UNKNOWN free Android smartphone Lucky Draw!')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-[#60a5fa]/45 bg-[#0a1b33] px-3 text-xs font-bold uppercase tracking-[0.08em] text-[#dbeafe] hover:bg-[#122b4f]"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Telegram</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleNativeShare(myShareUrl)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 border border-[#731820] bg-[#1f0a0d] px-3 text-xs font-bold uppercase tracking-[0.08em] text-[#f2e8e4] hover:border-[#e01b24] cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Share</span>
                    </button>
                  </div>

                  {/* Personal Verified Referral Progress Indicator */}
                  <div className="border border-[#3f191e] bg-[#0b0405] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.14em] text-[#e8dcd7]">
                        My Verified Referrals
                      </span>
                      <span className="font-[family-name:var(--font-display)] text-base font-black text-[#4ade80] tabular-nums">
                        {myStatus.verifiedReferralCount} / {myStatus.targetReferrals}
                      </span>
                    </div>

                    <div
                      role="progressbar"
                      aria-valuenow={myStatus.verifiedReferralCount}
                      aria-valuemin={0}
                      aria-valuemax={myStatus.targetReferrals}
                      aria-label="Personal verified referral progress"
                      className="mt-2.5 h-2.5 w-full overflow-hidden border border-[#2f4f3c] bg-[#050d08]"
                    >
                      <div
                        className="h-full bg-gradient-to-r from-[#15803d] to-[#4ade80] transition-all duration-700"
                        style={{ width: `${myReferralPct}%` }}
                      />
                    </div>

                    <div className="mt-2 grid grid-cols-4 text-[10px] font-semibold uppercase tracking-[0.1em] tabular-nums">
                      {MILESTONES.map((step) => (
                        <span
                          key={step}
                          className={`${step === 100 ? 'text-right' : step === 25 ? 'text-left' : 'text-center'} ${
                            myStatus.verifiedReferralCount >= step
                              ? 'text-[#4ade80]'
                              : 'text-[#8c7e79]'
                          }`}
                        >
                          {step} / 100
                        </span>
                      ))}
                    </div>

                    <p className="mt-3 text-[11px] leading-relaxed text-[#b5a9a4]">
                      <strong className="text-[#f2e8e4]">Important:</strong> Share button clicks alone never count. Only new, unique people who open your link, submit valid details, and get approved by the administrator increase your count.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-5 flex flex-1 flex-col items-center justify-center border border-dashed border-[#3f1c20] bg-[#0a0405] p-8 text-center">
              <Users className="h-8 w-8 text-[#7a242c]" aria-hidden="true" />
              <p className="mt-3 font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.12em] text-[#e0d2cc]">
                No Active Registration Loaded
              </p>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#a69a95]">
                Submit the free participation form to receive your tracking code, or enter a saved <span className="font-mono">CHK-...</span> code above to view your referral link and progress.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Pre-Draw Transparency Notice */}
      {!summary.drawCompleted && (
        <div className="mt-8 border border-[#4a181e] bg-[#0c0506]/95 p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
            <h3 className="font-[family-name:var(--font-display)] text-base font-bold uppercase tracking-[0.14em] text-[#f4ebe7]">
              Automatic 5-Winner Draw Guarantee
            </h3>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-[#c4b8b2]">
            No winners have been drawn yet. The exact moment verified unique participants reach{' '}
            <strong className="text-[#f4ebe7]">{summary.targetParticipants}</strong>, the backend server automatically closes new entries and runs a cryptographically secure random selection (Fisher-Yates CSPRNG) to choose{' '}
            <strong className="text-[#f4ebe7]">5 different winners</strong> — each paired with one Android smartphone from the gallery above. Administrators cannot manually pick winners, change prizes, or re-run the draw.
          </p>
        </div>
      )}

      {/* Official Rules Accordion */}
      <div className="mt-6 border border-[#341619] bg-[#0b0506]/90">
        <button
          type="button"
          onClick={() => setRulesOpen((prev) => !prev)}
          aria-expanded={rulesOpen}
          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.14em] text-[#e8dcd7]">
            <FileText className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
            <span>Official Rules, Referral Verification &amp; Privacy Policy</span>
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#b8aca7] transition-transform ${rulesOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {rulesOpen && (
          <div className="space-y-3 border-t border-[#2d1316] px-5 py-5 text-sm leading-relaxed text-[#c6bab4]">
            <p>
              <strong className="text-[#f2e8e4]">100% Free Entry:</strong> There are no ticket prices, fees, or payments required to participate in this referral Lucky Draw campaign.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Prizes &amp; Winners:</strong> Exactly <strong>5 Android smartphones</strong> (displayed in the gallery above) will be awarded to <strong>5 different winners</strong>. No single participant can win more than once in the same campaign.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Verified Referral Counting:</strong> Simply clicking a share button or refreshing a link never counts. A referral counts only when a genuinely new person opens a participant&apos;s unique link, registers with valid information, and is approved by the administrator.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Anti-Fraud Protection:</strong> Duplicate mobile numbers, repeated devices, bot submissions, invalid entries, and self-referrals are automatically blocked or rejected.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Automatic Server Draw:</strong> When verified unique participants reach <strong>100</strong>, registrations close automatically and the backend selects 5 distinct winners using cryptographically strong randomness (<code className="font-mono text-xs">crypto.randomInt</code>). Results and SHA-256 verification proof are stored permanently and cannot be altered or repeated.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Privacy:</strong> Participant phone numbers and full addresses are never published publicly. Only masked display names, districts, referral IDs, and winning smartphone prizes appear in the public announcement.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
