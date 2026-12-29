import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  AUTHORIZED_ADMIN_EMAIL,
  auth,
  browserPopupRedirectResolver,
  ensureAdminInitializedInBackend,
  googleProvider,
} from '../lib/firebase';
import {
  fetchAdminSignInStatus,
  notifyAdminAutoHide,
  setAdminSignInVisibility,
} from '../lib/adminSwitchClient';
import {
  approveReferralParticipant,
  buildReferralShareUrl,
  fetchAdminReferralOverview,
  getPrizeImageById,
  rejectReferralParticipant,
  type AdminReferralOverview,
  type AdminReferralParticipant,
  type ParticipantStatus,
} from '../services/referralService';
import { AdminDrawSessionsTab } from './AdminDrawSessionsTab';
import { AdminShopManagerTab } from './AdminShopManagerTab';

interface AdminDashboardModalProps {
  onClose: () => void;
}

type AdminTab = 'participants' | 'referrals' | 'sessions' | 'draw' | 'shop' | 'access';
type StatusFilter = 'all' | ParticipantStatus;

function formatDateTime(ms: number | null): string {
  if (!ms) return '—';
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

export function AdminDashboardModal({ onClose }: AdminDashboardModalProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('participants');
  const [overview, setOverview] = useState<AdminReferralOverview | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters & search
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedReferrerId, setExpandedReferrerId] = useState<string | null>(null);

  // Inline confirm states (no window.confirm / window.alert)
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Simple backend admin_signin_visible switch state
  const [adminSignInVisible, setAdminSignInVisible] = useState<boolean | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);

  const isAuthorized = Boolean(
    user &&
      user.emailVerified === true &&
      user.email?.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase(),
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      try {
        if (nextUser) {
          const validAdmin =
            nextUser.emailVerified === true &&
            nextUser.email?.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase();
          if (!validAdmin) {
            await signOut(auth);
            setUser(null);
            setAuthError(
              'Access Denied. This dashboard is restricted to the authorized administrator account only.',
            );
            setAuthReady(true);
            return;
          }
          await Promise.all([
            ensureAdminInitializedInBackend().catch(() => {}),
            notifyAdminAutoHide().catch(() => {}),
          ]);
        }
        setUser(nextUser);
      } catch {
        setUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!isAuthorized) return;
    setLoadingData(true);
    setActionError('');
    try {
      const [nextOverview, nextStatus] = await Promise.all([
        fetchAdminReferralOverview(),
        fetchAdminSignInStatus().catch(() => null),
      ]);
      setOverview(nextOverview);
      if (nextStatus) setAdminSignInVisible(nextStatus.admin_signin_visible);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to load admin referral data.',
      );
    } finally {
      setLoadingData(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    if (isAuthorized) {
      void loadDashboard();
    }
  }, [isAuthorized, loadDashboard]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      let result;
      try {
        result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      } catch (firstError) {
        const firstMsg = firstError instanceof Error ? firstError.message : String(firstError);
        if (firstMsg.includes('auth/network-request-failed')) {
          await new Promise((resolve) => window.setTimeout(resolve, 600));
          result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
        } else {
          throw firstError;
        }
      }

      const signedIn = result.user;
      if (
        !signedIn.emailVerified ||
        signedIn.email?.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL.toLowerCase()
      ) {
        await signOut(auth);
        setAuthError(
          'Access Denied. Only the authorized administrator Gmail account may access this dashboard.',
        );
        return;
      }
      await Promise.all([
        ensureAdminInitializedInBackend().catch(() => {}),
        notifyAdminAutoHide().catch(() => {}),
      ]);
      setAdminSignInVisible(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setAuthError('Sign-in was cancelled.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Your browser blocked the sign-in popup. Please allow popups for this site and try again.');
      } else if (msg.includes('auth/network-request-failed')) {
        setAuthError(
          'Network error reaching Google Sign-In. Please check your internet connection, disable any ad blocker/VPN blocking firebaseapp.com, or open the app in a direct browser tab and try again.',
        );
      } else {
        setAuthError('Unable to sign in with Google. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setOverview(null);
    setAdminSignInVisible(null);
    setActionSuccess('');
    setActionError('');
  };

  const handleToggleSwitch = async (nextVisible: boolean) => {
    setActionError('');
    setActionSuccess('');
    setSwitchBusy(true);
    try {
      const updated = await setAdminSignInVisibility(nextVisible);
      setAdminSignInVisible(updated.admin_signin_visible);
      setActionSuccess(
        nextVisible
          ? 'Admin Sign-In button turned ON for public visitors.'
          : 'Admin Sign-In button turned OFF and hidden from public visitors.',
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to update Admin Sign-In visibility.',
      );
    } finally {
      setSwitchBusy(false);
    }
  };

  const handleApprove = async (p: AdminReferralParticipant) => {
    setActionError('');
    setActionSuccess('');
    setBusyId(p.id);
    try {
      const res = await approveReferralParticipant(p.id);
      setConfirmApproveId(null);
      if (res.drawTriggered) {
        setActionSuccess(
          `Approved ${p.fullName} (${res.referralCode})! Target of 100 reached — the campaign has closed automatically and 5 winners have been drawn.`,
        );
        setActiveTab('draw');
      } else {
        setActionSuccess(
          `Approved ${p.fullName}. Unique referral code issued: ${res.referralCode}.`,
        );
      }
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to approve participant.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (p: AdminReferralParticipant) => {
    setActionError('');
    setActionSuccess('');
    setBusyId(p.id);
    try {
      await rejectReferralParticipant(p.id, rejectReason.trim());
      setRejectingId(null);
      setRejectReason('');
      setActionSuccess(`Rejected submission from ${p.fullName}.`);
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to reject participant.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (overview?.participants ?? []).filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.mobileNumber.toLowerCase().includes(q) ||
        p.district.toLowerCase().includes(q) ||
        p.thana.toLowerCase().includes(q) ||
        (p.referralCode?.toLowerCase().includes(q) ?? false) ||
        (p.referredByCode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [overview, statusFilter, searchQuery]);

  const approvedLeaderboard = useMemo(() => {
    return (overview?.participants ?? [])
      .filter((p) => p.status === 'approved')
      .sort((a, b) => b.verifiedReferralCount - a.verifiedReferralCount || a.submittedAtMs - b.submittedAtMs);
  }, [overview]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Private Administrator Dashboard"
      className="fixed inset-0 z-[2147482000] flex flex-col overflow-y-auto bg-[#040203]/97 p-4 text-[#ece2dd] sm:p-6"
    >
      <div className="mx-auto w-full max-w-6xl border border-[#5f1920] bg-[#0b0506] shadow-[0_24px_80px_rgba(0,0,0,0.95)]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#3a161a] px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.14em] text-white">
                Admin Dashboard — Referral Lucky Draw
              </h2>
              <p className="text-xs text-[#a89b96]">
                {isAuthorized
                  ? `Authorized account: ${AUTHORIZED_ADMIN_EMAIL}`
                  : 'Authorized administrator access only'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isAuthorized && (
              <>
                <button
                  type="button"
                  onClick={() => void loadDashboard()}
                  disabled={loadingData}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#441c21] bg-[#14080a] px-3 text-xs uppercase tracking-[0.12em] text-[#d6c9c4] hover:border-[#c81e28] hover:text-white cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#441c21] bg-[#14080a] px-3 text-xs uppercase tracking-[0.12em] text-[#d6c9c4] hover:border-[#c81e28] hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Dashboard"
              className="inline-flex h-9 w-9 items-center justify-center border border-[#4a1c21] text-[#d4c8c3] hover:border-[#e01b24] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!authReady ? (
          <div className="p-12 text-center text-sm text-[#b9ada7]">Verifying session...</div>
        ) : !isAuthorized ? (
          <div className="mx-auto max-w-md px-6 py-14 text-center">
            <Lock className="mx-auto h-9 w-9 text-[#e04850]" aria-hidden="true" />
            <h3 className="mt-4 font-[family-name:var(--font-display)] text-xl font-bold uppercase tracking-[0.12em] text-white">
              Restricted Administrator Area
            </h3>
            <p className="mt-2 text-sm text-[#bfb3ae]">
              Sign in with the authorized Google account to review participant submissions, verify referrals, view the automatic 5-winner draw results, and control public sign-in visibility.
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 border border-[#8a1e27] bg-[#21090c] p-3.5 text-left text-sm text-[#ff878e]"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 border border-[#e01b24] bg-[#7f1119] px-6 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.18em] text-white hover:bg-[#a61621] cursor-pointer disabled:opacity-60"
            >
              <span>{signingIn ? 'Signing In...' : 'Sign In With Google'}</span>
            </button>
          </div>
        ) : (
          <div className="p-5 sm:p-7">
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <UserCheck className="h-4 w-4 text-[#4ade80]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Verified Participants
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#bbf7d0] tabular-nums">
                  {overview?.approvedCount ?? 0} / {overview?.targetParticipants ?? 100}
                </p>
              </div>
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Clock className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Pending Review
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#fde68a] tabular-nums">
                  {overview?.pendingCount ?? 0}
                </p>
              </div>
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Users className="h-4 w-4 text-[#ff6c75]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Rejected Entries
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#ff9da3] tabular-nums">
                  {overview?.rejectedCount ?? 0}
                </p>
              </div>
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Trophy className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Campaign Status
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-white">
                  {overview?.drawCompleted
                    ? 'Drawn (5 Winners)'
                    : overview?.campaignClosed
                      ? 'Closed'
                      : 'Open'}
                </p>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 border border-[#8a1e27] bg-[#21090c] p-3.5 text-sm text-[#ff878e]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}
            {actionSuccess && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 border border-[#2d5a3e] bg-[#08150d] p-3.5 text-sm text-[#bbf7d0]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionSuccess}</span>
              </div>
            )}

            {/* Tab Navigation */}
            <div className="mt-6 flex flex-wrap gap-2 border-b border-[#3a161a] pb-3">
              {[
                {
                  id: 'participants' as const,
                  label: `Participants & Approvals (${overview?.participants.length ?? 0})`,
                },
                {
                  id: 'referrals' as const,
                  label: `Referral Tracking (${overview?.approvedCount ?? 0})`,
                },
                {
                  id: 'sessions' as const,
                  label: 'Draw Sessions (5)',
                },
                {
                  id: 'draw' as const,
                  label: '5-Winner Draw & Results',
                },
                {
                  id: 'shop' as const,
                  label: 'Shop Manager',
                },
                {
                  id: 'access' as const,
                  label: 'Admin Access Switch',
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] border px-4 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'border-[#e01b24] bg-[#5a0e14] text-white'
                      : 'border-[#3b191d] bg-[#13080a] text-[#cfc2bd] hover:border-[#8f1d26]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="mt-5">
              {/* PARTICIPANTS & APPROVALS TAB */}
              {activeTab === 'participants' && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                      {(['pending', 'approved', 'rejected', 'all'] as StatusFilter[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setStatusFilter(s)}
                          className={`border px-3 py-1.5 text-xs uppercase tracking-[0.12em] cursor-pointer ${
                            statusFilter === s
                              ? 'border-[#c81e28] bg-[#2a0c10] text-white'
                              : 'border-[#38181c] bg-[#110708] text-[#b9ada7]'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name, mobile, district, ref..."
                      className="min-h-[38px] w-full border border-[#441d21] bg-[#060304] px-3 text-xs text-white focus:border-[#c81e28] focus:outline-none sm:w-64"
                    />
                  </div>

                  {filteredParticipants.length === 0 ? (
                    <p className="py-10 text-center text-sm text-[#9e918c]">
                      No participant submissions match this filter.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredParticipants.map((p) => (
                        <div
                          key={p.id}
                          className="border border-[#3d191e] bg-[#100607] p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="font-[family-name:var(--font-display)] text-sm font-bold text-white">
                                  {p.fullName}
                                </span>
                                <span
                                  className={`text-[11px] font-bold uppercase tracking-[0.14em] ${
                                    p.status === 'approved'
                                      ? 'text-[#4ade80]'
                                      : p.status === 'rejected'
                                        ? 'text-[#ff6c75]'
                                        : 'text-[#fbbf24]'
                                  }`}
                                >
                                  {p.status}
                                </span>
                                {p.referralCode && (
                                  <span className="border border-[#2d5a3e] bg-[#08150d] px-2 py-0.5 font-mono text-[11px] text-[#bbf7d0]">
                                    {p.referralCode}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-[#cfc2bd] sm:grid-cols-2">
                                <p>
                                  Mobile: <strong className="font-mono text-white">{p.mobileNumber}</strong>
                                </p>
                                <p>
                                  Location:{' '}
                                  <strong className="text-white">
                                    {p.thana}, {p.district}
                                  </strong>
                                </p>
                                <p className="sm:col-span-2">
                                  Full Address: <span className="text-[#e8dcd7]">{p.fullAddress}</span>
                                </p>
                                <p>
                                  Referred By:{' '}
                                  <span className="font-mono text-[#d4efe0]">
                                    {p.referredByCode || 'Direct / Organic'}
                                  </span>
                                </p>
                                <p>Submitted: {formatDateTime(p.submittedAtMs)}</p>
                              </div>

                              {p.status === 'approved' && (
                                <p className="text-[11px] text-[#86efac]">
                                  Verified Referrals: <strong>{p.verifiedReferralCount} / 100</strong>
                                </p>
                              )}
                              {p.rejectionReason && (
                                <p className="text-[11px] text-[#ff878e]">
                                  Rejection Reason: {p.rejectionReason}
                                </p>
                              )}
                            </div>

                            {p.status === 'pending' && (
                              <div className="flex flex-col items-end gap-2">
                                {confirmApproveId === p.id ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-[#bbf7d0]">
                                      Verify &amp; approve?
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busyId === p.id}
                                      onClick={() => void handleApprove(p)}
                                      className="border border-[#4ade80] bg-[#14532d] px-3 py-1.5 text-xs font-bold uppercase text-white cursor-pointer disabled:opacity-50"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmApproveId(null)}
                                      className="border border-[#441d21] px-2.5 py-1.5 text-xs text-[#cfc2bd] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : rejectingId === p.id ? (
                                  <div className="flex flex-col items-end gap-2">
                                    <input
                                      type="text"
                                      value={rejectReason}
                                      onChange={(e) => setRejectReason(e.target.value)}
                                      placeholder="Reason (optional)"
                                      className="min-h-[34px] w-56 border border-[#5f1d24] bg-[#060304] px-2.5 text-xs text-white focus:outline-none"
                                    />
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={busyId === p.id}
                                        onClick={() => void handleReject(p)}
                                        className="border border-[#e01b24] bg-[#7f1119] px-3 py-1.5 text-xs font-bold uppercase text-white cursor-pointer disabled:opacity-50"
                                      >
                                        Confirm Reject
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRejectingId(null);
                                          setRejectReason('');
                                        }}
                                        className="border border-[#441d21] px-2.5 py-1.5 text-xs text-[#cfc2bd] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingId(null);
                                        setConfirmApproveId(p.id);
                                      }}
                                      className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#2d7a4a] bg-[#0c2e19] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#bbf7d0] hover:bg-[#14532d] cursor-pointer"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmApproveId(null);
                                        setRejectingId(p.id);
                                      }}
                                      className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#8a1e27] bg-[#2a0b0f] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#ff9da3] hover:bg-[#471117] cursor-pointer"
                                    >
                                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Reject</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* REFERRAL TRACKING & INVITEES TAB */}
              {activeTab === 'referrals' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#b5a9a4]">
                    Every approved participant with their unique referral link, verified referral count toward 100, and list of verified invitees.
                  </p>

                  {approvedLeaderboard.length === 0 ? (
                    <p className="py-10 text-center text-sm text-[#9e918c]">
                      No approved participants yet.
                    </p>
                  ) : (
                    approvedLeaderboard.map((p) => {
                      const pct = Math.min(100, Math.round((p.verifiedReferralCount / 100) * 100));
                      const isExpanded = expandedReferrerId === p.id;
                      return (
                        <div
                          key={p.id}
                          className="border border-[#3d191e] bg-[#100607] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-[family-name:var(--font-display)] text-sm font-bold text-white">
                                  {p.fullName}
                                </span>
                                <span className="font-mono text-xs text-[#86efac]">
                                  {p.referralCode}
                                </span>
                                <span className="text-xs text-[#a89b96]">
                                  {p.thana}, {p.district}
                                </span>
                              </div>
                              {p.referralCode && (
                                <p className="mt-1 font-mono text-[11px] text-[#b5a9a4] break-all">
                                  {buildReferralShareUrl(p.referralCode)}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="font-[family-name:var(--font-display)] text-sm font-black text-[#4ade80] tabular-nums">
                                {p.verifiedReferralCount} / 100
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedReferrerId(isExpanded ? null : p.id)}
                                className="inline-flex min-h-[32px] items-center gap-1 border border-[#441d21] bg-[#16080a] px-2.5 text-[11px] uppercase tracking-[0.1em] text-[#d6c9c4] hover:border-[#c81e28] cursor-pointer"
                              >
                                <span>Invitees ({p.verifiedInvitees.length})</span>
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 h-2 w-full overflow-hidden border border-[#2f4f3c] bg-[#050d08]">
                            <div
                              className="h-full bg-gradient-to-r from-[#15803d] to-[#4ade80]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          {isExpanded && (
                            <div className="mt-3 border-t border-[#2d1316] pt-3">
                              {p.verifiedInvitees.length === 0 ? (
                                <p className="text-xs text-[#9e918c]">
                                  No verified invitees approved yet through this link.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                  {p.verifiedInvitees.map((inv) => (
                                    <div
                                      key={inv.id}
                                      className="border border-[#234731] bg-[#06120b] px-3 py-2 text-xs"
                                    >
                                      <p className="font-semibold text-[#dcfce7]">{inv.displayName}</p>
                                      <p className="text-[11px] text-[#86efac]">
                                        {inv.district} · {formatDateTime(inv.approvedAtMs)}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* 5 ANNUAL DRAW SESSIONS DATE CONTROL TAB */}
              {activeTab === 'sessions' && (
                <AdminDrawSessionsTab
                  onSuccess={(msg) => setActionSuccess(msg)}
                  onError={(msg) => setActionError(msg)}
                />
              )}

              {/* 5-WINNER AUTOMATIC DRAW & RESULTS TAB */}
              {activeTab === 'draw' && (
                <div className="space-y-5">
                  <div className="border border-[#521a20] bg-[#130709] p-5">
                    <h3 className="font-[family-name:var(--font-display)] text-base font-bold uppercase tracking-[0.14em] text-white">
                      Automatic Server-Side 5-Winner Draw (Read-Only)
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#c4b8b2]">
                      The draw executes automatically the instant the <strong>100th unique participant</strong> is approved. Five distinct winners are selected via cryptographically secure server-side randomness (<code className="font-mono text-xs">crypto.randomInt</code>) and paired with the 5 Android smartphones. Manual prize selection, manual winner picking, and repeat draws are permanently disabled.
                    </p>
                  </div>

                  {overview?.drawCompleted && overview.drawResult ? (
                    <div className="space-y-4 border border-[#2d7a4a] bg-[#07150d] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[#4ade80]">
                          <Award className="h-5 w-5" aria-hidden="true" />
                          <span className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.12em]">
                            Draw Permanently Locked
                          </span>
                        </div>
                        <span className="text-xs text-[#a5d6b7]">
                          {formatDateTime(overview.drawResult.drawnAtMs)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        {overview.drawResult.winners.map((w) => (
                          <div
                            key={`${w.rank}-${w.referralCode}`}
                            className="overflow-hidden border border-[#2d6a45] bg-[#040c07]"
                          >
                            <img
                              src={getPrizeImageById(w.prizeId)}
                              alt={w.prizeLabel}
                              className="aspect-[4/3] w-full object-cover"
                            />
                            <div className="p-3 text-xs">
                              <p className="font-bold text-[#86efac]">Winner #{w.rank}</p>
                              <p className="mt-0.5 font-semibold text-white">{w.displayName}</p>
                              <p className="text-[11px] text-[#a5d6b7]">{w.district}</p>
                              <p className="mt-1 font-mono text-[10px] text-[#86efac]">
                                {w.referralCode}
                              </p>
                              <p className="mt-1.5 border-t border-[#1d4f31] pt-1.5 text-[10px] uppercase text-[#dcfce7]">
                                {w.prizeLabel}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>

                      <p
                        className="truncate font-mono text-[11px] text-[#86efac]"
                        title={overview.drawResult.randomSeedHash}
                      >
                        SHA-256 Proof: {overview.drawResult.randomSeedHash}
                      </p>
                    </div>
                  ) : (
                    <div className="border border-[#3d191e] bg-[#100607] p-5 text-sm text-[#d6c9c4]">
                      Current progress:{' '}
                      <strong className="text-white">
                        {overview?.approvedCount ?? 0} / {overview?.targetParticipants ?? 100}
                      </strong>{' '}
                      verified unique participants. Remaining to trigger automatic 5-winner draw:{' '}
                      <strong className="text-[#fbbf24]">
                        {Math.max(
                          0,
                          (overview?.targetParticipants ?? 100) - (overview?.approvedCount ?? 0),
                        )}
                      </strong>
                      .
                    </div>
                  )}
                </div>
              )}

              {/* SHOP MANAGER TAB (AliExpress, Daraz, Amazon) */}
              {activeTab === 'shop' && (
                <AdminShopManagerTab
                  onSuccess={(msg) => setActionSuccess(msg)}
                  onError={(msg) => setActionError(msg)}
                />
              )}

              {/* ADMIN ACCESS SWITCH TAB (Preserved ON/OFF visibility switch) */}
              {activeTab === 'access' && (
                <div className="max-w-xl space-y-4">
                  <div className="space-y-3 border border-[#5a1c22] bg-[#120709] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.12em] text-white">
                          Public Admin Sign-In Visibility
                        </h3>
                        <p className="mt-0.5 text-xs text-[#b5a9a4]">
                          Automatically turns OFF whenever you sign in with Google.
                        </p>
                      </div>
                      <span
                        className={`border px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${
                          adminSignInVisible
                            ? 'border-[#4ade80] bg-[#0b2a17] text-[#bbf7d0]'
                            : 'border-[#731820] bg-[#21090c] text-[#ff9da3]'
                        }`}
                      >
                        {adminSignInVisible === null
                          ? 'Syncing'
                          : adminSignInVisible
                            ? 'ON (Visible)'
                            : 'OFF (Hidden)'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={switchBusy || adminSignInVisible === true}
                        onClick={() => void handleToggleSwitch(true)}
                        className="min-h-[36px] border border-[#2d7a4a] bg-[#0c2e19] px-5 text-xs font-bold uppercase tracking-[0.12em] text-[#bbf7d0] hover:bg-[#14532d] cursor-pointer disabled:opacity-45"
                      >
                        ON
                      </button>
                      <button
                        type="button"
                        disabled={switchBusy || adminSignInVisible === false}
                        onClick={() => void handleToggleSwitch(false)}
                        className="min-h-[36px] border border-[#8a1e27] bg-[#2a0b0f] px-5 text-xs font-bold uppercase tracking-[0.12em] text-[#ff9da3] hover:bg-[#471117] cursor-pointer disabled:opacity-45"
                      >
                        OFF
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
