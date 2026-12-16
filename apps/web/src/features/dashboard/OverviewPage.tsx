import { useQuery } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import type { TenantOverview } from '../../layouts/WorkspaceLayout';
import { apiRequest } from '../../lib/api';

interface DashboardSummary {
  activeProjects: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  activeMembers: number;
  recentActivity: Array<{
    id: string;
    action: string;
    resourceType: string;
    createdAt: string;
  }>;
}

interface QuotaUsage {
  resourceType: string;
  used: number;
  limit: number;
}

export function OverviewPage() {
  const { tenantId, overview } = useOutletContext<{
    tenantId?: string;
    overview?: TenantOverview;
  }>();

  const { data: summary, isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'reports', 'summary'],
    queryFn: () => apiRequest<DashboardSummary>(`/tenants/${tenantId}/reports/summary`),
    enabled: Boolean(tenantId),
  });

  const { data: usage = [] } = useQuery({
    queryKey: ['tenant', tenantId, 'usage'],
    queryFn: () => apiRequest<QuotaUsage[]>(`/tenants/${tenantId}/usage`),
    enabled: Boolean(tenantId),
  });

  if (!tenantId || isLoading) {
    return <div className="text-sm text-slate-500">Loading workspace overview...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{overview?.tenant.name}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Your roles: {overview?.actor.roleSlugs.join(', ')}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Active Projects" value={summary?.activeProjects ?? 0} />
        <StatCard label="Total Tasks" value={summary?.totalTasks ?? 0} />
        <StatCard label="Completed Tasks" value={summary?.completedTasks ?? 0} />
        <StatCard label="Overdue Tasks" value={summary?.overdueTasks ?? 0} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Plan Quota Utilization</h2>
          <div className="mt-4 space-y-3">
            {usage.map((u) => {
              const pct = u.limit > 0 ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
              return (
                <div key={u.resourceType}>
                  <div className="flex justify-between text-xs font-medium text-slate-700">
                    <span>{u.resourceType.replace('_', ' ')}</span>
                    <span>
                      {u.used} / {u.limit} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Recent Workspace Activity</h2>
          {summary?.recentActivity.length ? (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {summary.recentActivity.map((act) => (
                <li key={act.id} className="flex items-center justify-between py-2">
                  <span className="font-medium text-slate-700">{act.action}</span>
                  <span className="text-xs text-slate-400">
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No recent activity recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{value}</div>
    </div>
  );
}
