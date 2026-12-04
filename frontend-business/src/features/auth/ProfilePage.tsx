import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, KeyRound, ShieldCheck, UserCircle } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { useToast } from '../../components/ui/ToastContext';
import { ROUTES } from '../../config/constants';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { ApiError } from '../../lib/apiClient';
import { useAuth } from './AuthContext';

const profileSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(255),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const { showSuccess, showError } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { email: user?.email ?? '' },
  });

  useUnsavedChanges(isDirty);

  useEffect(() => {
    if (user?.email) {
      reset({ email: user.email });
    }
  }, [user?.email, reset]);

  async function onSubmit(values: ProfileFormValues) {
    try {
      await updateProfile(values.email);
      reset({ email: values.email });
      showSuccess('Profile updated');
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Unable to update profile');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">My Profile</h1>
          <p className="text-sm text-slate-500">Account details, branch assignment, and active permissions.</p>
        </div>
        <Link
          to={ROUTES.CHANGE_PASSWORD}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Change Password
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <UserCircle className="h-4 w-4 text-blue-600" />
            Username
          </div>
          <div className="mt-1.5 text-base font-semibold text-slate-900">{user?.username}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Role
          </div>
          <div className="mt-1.5 text-base font-semibold text-slate-900">{user?.roleName}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Building2 className="h-4 w-4 text-indigo-600" />
            Branch Scope
          </div>
          <div className="mt-1.5 text-base font-semibold text-slate-900">
            {user?.branchName ?? 'Head Office (All)'}
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Contact Details</h2>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Email address <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            {...register('email')}
            className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <button
          type="submit"
          disabled={isSubmitting || !isDirty}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Saving...' : 'Save changes'}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Granted Permissions ({user?.permissions.length ?? 0})</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {user?.permissions.map((perm) => (
            <span
              key={perm}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700"
            >
              {perm}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
