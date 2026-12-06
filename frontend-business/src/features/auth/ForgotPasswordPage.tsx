import { Car, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { ROUTES } from '../../config/constants';
import { env } from '../../config/env';
import { ApiError } from '../../lib/apiClient';
import { useAuth } from './AuthContext';
import { requestStaffPasswordReset } from './authApi';

export function ForgotPasswordPage() {
  const { user } = useAuth();

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={ROUTES.HOME} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await requestStaffPasswordReset(email.trim());
      setConfirmation(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit password reset request');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Car className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Reset Staff Password</h1>
            <p className="text-sm text-slate-500">{env.appName}</p>
          </div>
        </div>

        <p className="mb-4 text-sm text-slate-600">
          Enter your staff account email address. If an active account matches, we will send reset instructions.
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {confirmation && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {confirmation}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="staff-reset-email" className="mb-1.5 block text-sm font-medium text-slate-700">
              Work email address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                id="staff-reset-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@rentacar.local"
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Sending instructions...' : 'Send reset instructions'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          <Link to={ROUTES.LOGIN} className="font-medium text-blue-600 hover:text-blue-700">
            Back to Staff Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
