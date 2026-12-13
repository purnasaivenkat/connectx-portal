import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, GraduationCap, Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { ACADEMIC_BATCHES, type BatchCohort } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { Button, Card } from '@/components/ui';

const QUICK_ACCOUNTS = [
  { label: 'Super Admin (TPO)', email: 'tpo.head@universalai.in', roleBadge: 'Admin • Full Access' },
  { label: 'Placement Officer', email: 'placement.officer@universalai.in', roleBadge: 'Admin • Operations' },
  { label: 'Coordinator', email: 'coordinator@universalai.in', roleBadge: 'Admin • Drives' },
  { label: 'Faculty Viewer', email: 'faculty.viewer@universalai.in', roleBadge: 'Admin • Read-Only' },
];

export function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('tpo.head@universalai.in');
  const [password, setPassword] = useState('Password123!');
  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [batch, setBatch] = useState<BatchCohort>('2023-2027');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await register({ fullName, email, password, rollNumber, batch });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-white px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="text-center">
          <div className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-uai-navy text-lg font-bold text-white shadow-sm">
            CX
            <span className="absolute -right-1 -bottom-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-uai-green" />
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-uai-royal">
            Universal AI University
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-uai-navy">
            ConnectX Placement Portal
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Unified Student &amp; Admin Portal Authentication
          </p>
        </div>

        <Card className="mt-8 border-t-4 border-t-uai-olive p-6 sm:p-8">
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-lg border border-uai-border bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-uai-navy shadow-xs' : 'text-slate-500 hover:text-uai-navy'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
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
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-uai-navy">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                    placeholder="Your full name"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-uai-navy">Roll Number</label>
                    <input
                      type="text"
                      required
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-uai-royal focus:outline-none"
                      placeholder="UAI2026CS047"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-uai-navy">Year Batch</label>
                    <select
                      value={batch}
                      onChange={(e) => setBatch(e.target.value as BatchCohort)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-uai-royal focus:outline-none"
                    >
                      {ACADEMIC_BATCHES.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-uai-navy">
                Institutional Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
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
              <label className="mb-1.5 block text-xs font-medium text-uai-navy">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-uai-royal focus:ring-2 focus:ring-uai-royal/20 focus:outline-none"
                />
              </div>
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              {mode === 'login' ? (
                <>
                  {submitting ? 'Verifying RBAC Session...' : 'Sign In to ConnectX Portal'}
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

          {mode === 'login' && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-uai-navy">
                <ShieldCheck className="h-4 w-4 text-uai-green" />
                Admin Portal Quick Fill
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
                Student Portal Quick Fill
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
        </Card>
      </div>
    </div>
  );
}
