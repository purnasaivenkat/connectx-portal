import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { API_CONFIG, consumeSessionExpiredNotice } from '@/services/api/apiClient';
import { isValidEmail, requireMinText } from '@/utils/validation';
import { Button } from '@/components/ui';

const QUICK_ACCOUNTS = [
  { label: 'Super Admin (TPO)', email: 'tpo.head@universalai.in', roleBadge: 'Admin • Full Access' },
  { label: 'Placement Officer', email: 'placement.officer@universalai.in', roleBadge: 'Admin • Operations' },
  { label: 'Coordinator', email: 'coordinator@universalai.in', roleBadge: 'Admin • Drives' },
  { label: 'Faculty Viewer', email: 'faculty.viewer@universalai.in', roleBadge: 'Admin • Read-Only' },
];

export function LoginPage() {
  const { login, register } = useAuth();
  const { branding, academicCycle, placementCellEmail, registrationCodeRequired } = useSystemConfig();
  const isMock = API_CONFIG.useMockApi;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(isMock ? 'tpo.head@universalai.in' : '');
  const [password, setPassword] = useState(isMock ? 'Password123!' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [secretCode, setSecretCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (consumeSessionExpiredNotice()) {
      setError('Your session has expired. Please sign in again to continue.');
    }
  }, []);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    setShowPassword(false);
    if (next === 'register') {
      setEmail('');
      setPassword('');
    } else if (isMock) {
      setEmail('tpo.head@universalai.in');
      setPassword('Password123!');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid university or institutional email address.');
      return;
    }

    if (mode === 'register') {
      const regErr =
        (registrationCodeRequired ? requireMinText(secretCode, 'Secret Enrollment Key', 2) : null) ||
        requireMinText(rollNumber, 'Student ID / Roll Number', 3) ||
        requireMinText(fullName, 'Full Name', 2) ||
        (password.length < 8 ? 'Password must be at least 8 characters.' : null);
      if (regErr) {
        setError(regErr);
        return;
      }
    } else if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login({ email: trimmedEmail, password });
      } else {
        await register({
          fullName: fullName.trim(),
          email: trimmedEmail,
          password,
          rollNumber: rollNumber.trim().toUpperCase(),
          secretCode: secretCode.trim(),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  };

  const collegeName = branding.fullName || 'Universal AI University';
  const portalName = branding.shortName || 'ConnectX';
  const portalSubtitle = branding.subtitle || 'ConnectX Placement Portal';

  return (
    <div
      className="relative flex min-h-screen items-center overflow-hidden px-5 py-10 sm:px-10 lg:px-16"
      style={{
        background:
          'linear-gradient(108deg, #162266 0%, #24379E 24%, #3858CE 46%, #8AA6F3 65%, #DFEAFF 80%, #FFFFFF 94%)',
      }}
    >
      {/* Soft atmospheric green, blue & white diffusion layer inspired by campus portal UI */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 48% 68% at 14% 22%, rgba(16, 185, 129, 0.18) 0%, transparent 65%), radial-gradient(ellipse 46% 62% at 52% 48%, rgba(56, 189, 248, 0.24) 0%, transparent 68%), radial-gradient(ellipse 40% 55% at 30% 82%, rgba(5, 150, 105, 0.16) 0%, transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="animate-orb-slow pointer-events-none absolute top-[12%] left-[22%] h-80 w-80 rounded-full bg-emerald-400/14 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-orb-delayed pointer-events-none absolute bottom-[10%] left-[42%] h-96 w-96 rounded-full bg-blue-300/22 blur-3xl"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-10 lg:flex-row lg:gap-16">
        {/* Left Editorial Institutional Identity (bare on deep blue sweep, clean green accents) */}
        <section className="animate-login-enter w-full max-w-xl text-white">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-lg shadow-blue-950/30">
              <img
                src={branding.logoUrl || '/connectx-logo.jpeg'}
                alt={`${portalName} Logo`}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/connectx-logo.jpeg';
                }}
                className="h-full w-full rounded-lg object-contain"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-base font-bold tracking-tight text-white">
                  {portalName}
                </span>
                <span className="rounded bg-emerald-500/85 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  {academicCycle || '2026-27'}
                </span>
              </div>
              <p className="text-xs font-medium text-blue-100/90">{collegeName}</p>
            </div>
          </div>

          <h1 className="mt-6 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {portalSubtitle}
          </h1>

          <p className="mt-3.5 max-w-md text-sm leading-relaxed text-blue-100/90">
            Authenticate with your institutional credentials to access live placement slots, internship drives, interview schedules, and official portal records.
          </p>

          <ul className="mt-6 space-y-2.5 text-[13px] text-blue-50/95">
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={2.5} />
              <span>View eligible company drives, internships &amp; active applications in one workspace</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={2.5} />
              <span>Track interview rounds, scheduled events, hackathons &amp; campus achievements</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={2.5} />
              <span>Manage PDF resumes, academic certificates &amp; automated placement notifications</span>
            </li>
          </ul>
        </section>

        {/* Right Crisp White Floating Auth Card */}
        <section className="animate-login-enter w-full max-w-[430px] shrink-0">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-7 shadow-[0_24px_60px_rgba(22,34,102,0.16)] sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold tracking-tight text-[#0B1E3D]">
                  {mode === 'login' ? `${portalName} Sign in` : 'Student Register'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {collegeName} — {mode === 'login' ? 'Placement & Student Account' : 'Cohort Onboarding'}
                </p>
              </div>
              <span className="shrink-0 rounded-md bg-[#EFF6FF] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                WEB PORTAL
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-[#F1F5F9] p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-[#1D4ED8] shadow-xs'
                    : 'text-slate-500 hover:text-[#0B1E3D]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-[#059669] shadow-xs'
                    : 'text-slate-500 hover:text-[#0B1E3D]'
                }`}
              >
                Student Register
              </button>
            </div>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' && (
                <>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] leading-relaxed text-[#065F46]">
                    Enter the secret enrollment key shared by Admin with your Student ID, Name, Email &amp; Password. Batch &amp; Stream are pre-assigned automatically.
                  </div>
                  {registrationCodeRequired && (
                    <div>
                      <label
                        htmlFor="auth-secret-code"
                        className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-600"
                      >
                        Secret Enrollment Key *
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-emerald-600" />
                        <input
                          id="auth-secret-code"
                          type="text"
                          required
                          value={secretCode}
                          onChange={(e) => setSecretCode(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-[#F4F7FE] py-2.5 pr-3 pl-9 text-sm text-slate-900 transition focus:border-[#059669] focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                          placeholder="Enter Admin enrollment key"
                        />
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="auth-roll"
                        className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-600"
                      >
                        Student ID / Roll No. *
                      </label>
                      <input
                        id="auth-roll"
                        type="text"
                        required
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-[#F4F7FE] px-3 py-2.5 text-sm text-slate-900 transition focus:border-[#24379E] focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                        placeholder="UAI2029CS047"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-600"
                      >
                        Full Name *
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-[#F4F7FE] px-3 py-2.5 text-sm text-slate-900 transition focus:border-[#24379E] focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                        placeholder="Your full name"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-600"
                >
                  University / Institutional Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-[#F4F7FE] py-2.5 pr-3 pl-9 text-sm text-slate-900 transition focus:border-[#3858CE] focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                    placeholder="name@universalai.in"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-600"
                >
                  Account Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 8 : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-[#F4F7FE] py-2.5 pr-10 pl-9 text-sm text-slate-900 transition focus:border-[#3858CE] focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                    placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full justify-center rounded-lg bg-[#3852D6] py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-700/20 transition hover:bg-[#2C44BE]"
              >
                {mode === 'login' ? (
                  <>
                    {submitting ? 'Verifying Session...' : `Open ${portalName} Portal`}
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    {submitting ? 'Creating Student Account...' : 'Register Student Account'}
                    <UserPlus className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <p className="mt-5 text-center text-[11px] text-slate-400">
              Placement Cell Helpdesk:{' '}
              <span className="font-medium text-[#2563EB]">
                {placementCellEmail || 'placements@universalai.in'}
              </span>
            </p>

            {isMock && mode === 'login' && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#0B1E3D]">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Admin Portal Quick Fill (Mock Mode)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {QUICK_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword('Password123!');
                        setError(null);
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition hover:border-blue-400 hover:bg-blue-50/70 cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#0B1E3D]">{acc.label}</p>
                      <p className="text-[10px] text-slate-500">{acc.roleBadge}</p>
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#0B1E3D]">
                  <GraduationCap className="h-4 w-4 text-[#1D4ED8]" />
                  Student Portal Quick Fill (Mock Mode)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('student@universalai.in');
                    setPassword('Password123!');
                    setError(null);
                  }}
                  className="mt-1.5 flex w-full items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100/75 cursor-pointer"
                >
                  <span>Student Portal Account (student@universalai.in)</span>
                  <span className="text-[10px] font-medium">Student View →</span>
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
