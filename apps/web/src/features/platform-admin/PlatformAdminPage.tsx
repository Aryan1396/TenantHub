import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/api';

interface PlatformOverview {
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  totalUsers: number;
  billingIncidents: number;
}

interface TenantRow {
  id: string;
  slug: string;
  name: string;
  lifecycle: string;
  createdAt: string;
}

export function PlatformAdminPage() {
  const queryClient = useQueryClient();

  const { data: overview } = useQuery({
    queryKey: ['platform', 'overview'],
    queryFn: () => apiRequest<PlatformOverview>('/platform/overview'),
  });

  const { data: tenants = [] } = useQuery({
    queryKey: ['platform', 'tenants'],
    queryFn: () => apiRequest<TenantRow[]>('/platform/tenants'),
  });

  const toggleSuspend = useMutation({
    mutationFn: ({ id, lifecycle }: { id: string; lifecycle: string }) =>
      apiRequest(
        `/platform/tenants/${id}/${lifecycle === 'SUSPENDED' ? 'resume' : 'suspend'}`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: 'Platform operator action' }),
        },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platform'] });
    },
  });

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-amber-600" />
            <h1 className="text-2xl font-semibold text-slate-900">Platform Control Plane</h1>
          </div>
          <Link to="/" className="text-sm font-medium text-accent hover:underline">
            Back to Home
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Total Tenants</div>
            <div className="mt-1 text-2xl font-semibold">{overview?.totalTenants ?? 0}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Active Tenants</div>
            <div className="mt-1 text-2xl font-semibold">{overview?.activeTenants ?? 0}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Total Users</div>
            <div className="mt-1 text-2xl font-semibold">{overview?.totalUsers ?? 0}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Billing Incidents</div>
            <div className="mt-1 text-2xl font-semibold">{overview?.billingIncidents ?? 0}</div>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
            Tenant Directory (No Private Content Access)
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Lifecycle</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tenants.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{t.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{t.slug}</td>
                  <td className="px-4 py-3 text-xs font-medium">{t.lifecycle}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleSuspend.mutate({ id: t.id, lifecycle: t.lifecycle })}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
                    >
                      {t.lifecycle === 'SUSPENDED' ? 'Resume' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
