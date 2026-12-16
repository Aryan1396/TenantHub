import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, apiRequest } from '../../lib/api';
import { useAuthStore, type UserProfile } from '../../stores/auth.store';
import type { MyTenantItem } from '../../layouts/WorkspaceLayout';

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: UserProfile;
        tokens: { accessToken: string };
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        skipAuthRetry: true,
      });

      setSession(res.tokens.accessToken, res.user);
      const me = await apiRequest<UserProfile>('/me');
      setSession(res.tokens.accessToken, me);

      const tenants = await apiRequest<MyTenantItem[]>('/me/tenants');
      if (tenants.length > 0) {
        navigate(`/w/${tenants[0]!.tenant.slug}/overview`);
      } else if (me.platformRoles?.includes('PLATFORM_ADMIN')) {
        navigate('/platform');
      } else {
        navigate('/onboarding');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('DemoPassword123!');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <Building2 className="h-6 w-6 text-accent" />
          <span className="text-xl font-semibold">TenantHub</span>
        </div>
        <h1 className="text-lg font-semibold text-slate-900">Sign in to your workspace</h1>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-accent focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-accent py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs font-medium text-slate-500">Demo Seed Accounts</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('alice@tenanthub.local')}
              className="rounded border border-slate-200 px-2 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <div className="font-medium text-slate-800">Alice (Owner/Member)</div>
              <div className="truncate text-slate-500">alice@tenanthub.local</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo('bob@tenanthub.local')}
              className="rounded border border-slate-200 px-2 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <div className="font-medium text-slate-800">Bob (Admin/Owner)</div>
              <div className="truncate text-slate-500">bob@tenanthub.local</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo('charlie@tenanthub.local')}
              className="rounded border border-slate-200 px-2 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <div className="font-medium text-slate-800">Charlie (Guest/Owner)</div>
              <div className="truncate text-slate-500">charlie@tenanthub.local</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo('platform@tenanthub.local')}
              className="rounded border border-slate-200 px-2 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <div className="font-medium text-slate-800">Platform Admin</div>
              <div className="truncate text-slate-500">platform@tenanthub.local</div>
            </button>
          </div>
        </div>

        <p className="mt-5 text-center text-sm text-slate-600">
          Need an account?{' '}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
