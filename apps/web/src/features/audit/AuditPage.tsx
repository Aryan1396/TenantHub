import { useQuery } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import { apiRequest } from '../../lib/api';

interface AuditItem {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: string;
  createdAt: string;
}

export function AuditPage() {
  const { tenantId } = useOutletContext<{ tenantId?: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'audit'],
    queryFn: () => apiRequest<{ items: AuditItem[] }>(`/tenants/${tenantId}/audit`),
    enabled: Boolean(tenantId),
  });

  if (isLoading) return <div className="text-sm text-slate-500">Loading audit logs...</div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Workspace Audit Log</h1>
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
            <tr>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">Outcome</th>
              <th className="px-4 py-3">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{item.action}</td>
                <td className="px-4 py-3 text-slate-600">{item.resourceType}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{item.outcome}</td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {new Date(item.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
