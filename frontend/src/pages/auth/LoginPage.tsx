import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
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
import { Button, Card } from '@/components/ui';

const QUICK_ACCOUNTS = [
  { label: 'Super Admin (TPO)', email: 'tpo.head@universalai.in', roleBadge: 'Admin • Full Access' },
  { label: 'Placement Officer', email: 'placement.officer@universalai.in', roleBadge: 'Admin • Operations' },
  { label: 'Coordinator', email: 'coordinator@universalai.in', roleBadge: 'Admin • Drives' },
  { label: 'Faculty Viewer', email: 'faculty.viewer@universalai.in', roleBadge: 'Admin • Read-Only' },
];

export function LoginPage() {
  const { login, register } = useAuth();
  const { branding, registrationCodeRequired } = useSystemConfig();
  const isMock = API_CONFIG.useMockApi;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(isMock ? 'tpo.head@universalai.in' : '');
  const [password, setPassword] = useState(isMock ? 'Password123!' : '');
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
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await register({
          fullName,
          email,
          password,
          rollNumber,
          secretCode,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-xs ring-1 ring-slate-200">
            <img
              src={branding.logoUrl || '/connectx-logo.jpeg'}
              alt={`${branding.shortName} Logo`}
              className="h-full w-full rounded-lg object-contain"
            />
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
            {branding.fullName}
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0B1E3D]">
            {branding.subtitle}
          </h1>
        </div>

        <Card className="mt-6 overflow-hidden p-0">
          <div className="h-1.5 w-full bg-[#0B1E3D]" />
          <div className="p-6 sm:p-8">
            <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-lg border border-uai-border bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'login' ? 'bg-white text-uai-navy shadow-xs' : 'text-slate-500 hover:text-uai-navy'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'register' ? 'bg-white text-uai-navy shadow-xs' : 'text-slate-500 hover:text-uai-navy'
                }`}
              >
                Student Register
              </button>
            </div>

            {error && (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-uai-navy">
                    Enter the secret enrollment key shared by your Admin along with your ID, Name, Email, and Password. Your Batch &amp; Stream are pre-assigned by the key, and your request goes to Admin for approval.
                  </div>
                  {registrationCodeRequired && (
                    <div>
                      <label htmlFor="auth-secret-code" className="mb-1.5 block text-xs font-medium text-uai-navy">
                        Secret Enrollment Key *
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                        <input
                          id="auth-secret-code"
                          type="text"
                          required
                          value={secretCode}
                          onChange={(e) => setSecretCode(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                          placeholder="Enter Admin-assigned enrollment key"
                        />
                      </div>
                    </div>
                  )}
                  <div>
                    <label htmlFor="auth-roll" className="mb-1.5 block text-xs font-medium text-uai-navy">
                      Student ID / Roll Number *
                    </label>
                    <input
                      id="auth-roll"
                      type="text"
                      required
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                      placeholder="UAI2029CS047"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-fullname" className="mb-1.5 block text-xs font-medium text-uai-navy">
                      Full Name *
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                      placeholder="Your full name"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-uai-navy">
                  Institutional Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                    placeholder="name@universalai.in"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-uai-navy">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                    placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  />
                </div>
              </div>

              <Button type="submit" disabled={submitting} className="w-full">
                {mode === 'login' ? (
                  <>
                    {submitting ? 'Verifying Session...' : 'Sign In to ConnectX Portal'}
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

            {isMock && mode === 'login' && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-uai-navy">
                  <ShieldCheck className="h-4 w-4 text-uai-green" />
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
                      className="rounded-lg border border-uai-border bg-uai-canvas px-2.5 py-2 text-left transition hover:border-uai-royal hover:bg-uai-royal-tint/60 cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-uai-navy">{acc.label}</p>
                      <p className="text-[10px] text-slate-500">{acc.roleBadge}</p>
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-uai-navy">
                  <GraduationCap className="h-4 w-4 text-uai-royal" />
                  Student Portal Quick Fill (Mock Mode)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('student@universalai.in');
                    setPassword('Password123!');
                    setError(null);
                  }}
                  className="mt-1.5 flex w-full items-center justify-between rounded-lg border border-uai-green/45 bg-uai-green-tint px-3 py-2 text-left text-xs font-semibold text-uai-green-dark transition hover:bg-uai-green-tint/80 cursor-pointer"
                >
                  <span>Student Portal Account (student@universalai.in)</span>
                  <span className="text-[10px] font-medium">Student View →</span>
                </button>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
