import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckSquare,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Settings,
  Shield,
  ShieldAlert,
  Users,
  FileText,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import { useAuthStore } from '../stores/auth.store';

export interface MyTenantItem {
  membershipId: string;
  tenant: {
    id: string;
    slug: string;
    name: string;
    lifecycle: string;
    onboardingComplete: boolean;
  };
}

export interface TenantOverview {
  tenant: {
    id: string;
    slug: string;
    name: string;
    lifecycle: string;
  };
  settings: {
    primaryColor: string;
  } | null;
  actor: {
    membershipId: string;
    roleSlugs: string[];
    permissions: string[];
  };
}

export function WorkspaceLayout() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, clearAuth } = useAuthStore();

  const { data: myTenants = [] } = useQuery({
    queryKey: ['me', 'tenants', user?.id],
    queryFn: () => apiRequest<MyTenantItem[]>('/me/tenants'),
  });

  const activeEntry = myTenants.find((t) => t.tenant.slug === tenantSlug);
  const tenantId = activeEntry?.tenant.id;

  const { data: overview, isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'overview'],
    queryFn: () => apiRequest<TenantOverview>(`/tenants/${tenantId}`),
    enabled: Boolean(tenantId),
  });

  const permissions = new Set(overview?.actor.permissions ?? []);
  const isPlatformAdmin = user?.platformRoles?.includes('PLATFORM_ADMIN') ?? false;

  const handleSwitchTenant = async (newSlug: string) => {
    await queryClient.cancelQueries({ queryKey: ['tenant'] });
    queryClient.removeQueries({ queryKey: ['tenant'] });
    navigate(`/w/${newSlug}/overview`);
  };

  const handleLogout = async () => {
    await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
    await queryClient.cancelQueries();
    queryClient.clear();
    clearAuth();
    navigate('/login');
  };

  const navItems = [
    { to: 'overview', label: 'Overview', icon: LayoutDashboard, show: true },
    { to: 'projects', label: 'Projects', icon: FolderKanban, show: permissions.has('project.read') },
    { to: 'my-work', label: 'My Work', icon: CheckSquare, show: permissions.has('task.read') },
    { to: 'members', label: 'Members', icon: Users, show: permissions.has('member.read') },
    { to: 'roles', label: 'Roles', icon: Shield, show: permissions.has('role.read') },
    { to: 'billing', label: 'Billing', icon: CreditCard, show: permissions.has('billing.read') },
    { to: 'audit', label: 'Audit Log', icon: FileText, show: permissions.has('audit.read') },
    {
      to: 'settings',
      label: 'Settings',
      icon: Settings,
      show: permissions.has('tenant.settings.update'),
    },
  ].filter((item) => item.show);

  if (!isLoading && myTenants.length > 0 && !activeEntry) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-lg border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Workspace not found</h2>
          <p className="mt-2 text-sm text-slate-600">
            You do not have access to workspace "{tenantSlug}".
          </p>
          <button
            onClick={() => navigate(`/w/${myTenants[0]!.tenant.slug}/overview`)}
            className="mt-4 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Go to {myTenants[0]!.tenant.name}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="flex w-64 flex-col border-r border-slate-200 bg-white">
        <div className="flex h-14 items-center gap-2 border-b border-slate-200 px-4">
          <Building2 className="h-5 w-5 text-accent" />
          <span className="font-semibold tracking-tight text-slate-900">TenantHub</span>
        </div>

        <div className="border-b border-slate-200 p-3">
          <label className="mb-1 block text-xs font-medium text-slate-500">Workspace</label>
          <select
            value={tenantSlug ?? ''}
            onChange={(e) => handleSwitchTenant(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-accent focus:outline-none"
          >
            {myTenants.map((item) => (
              <option key={item.tenant.id} value={item.tenant.slug}>
                {item.tenant.name}
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={`/w/${tenantSlug}/${item.to}`}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-accent'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}

          {isPlatformAdmin && (
            <Link
              to="/platform"
              className="mt-4 flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              <ShieldAlert className="h-4 w-4" />
              Platform Admin
            </Link>
          )}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <div className="mb-2 truncate text-xs font-medium text-slate-700">{user?.name}</div>
          <div className="mb-3 truncate text-xs text-slate-500">{user?.email}</div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">
        {overview?.tenant.lifecycle === 'SUSPENDED' && (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-sm font-medium text-amber-900">
            This workspace is suspended. Ordinary edits are disabled; billing and exports remain
            accessible.
          </div>
        )}
        <div className="mx-auto max-w-6xl p-6">
          <Outlet context={{ tenantId, tenantSlug, overview }} />
        </div>
      </main>
    </div>
  );
}
