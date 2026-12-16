import { useQuery } from '@tanstack/react-query';
import { Link, useOutletContext } from 'react-router-dom';
import { apiRequest } from '../../lib/api';

interface MyWorkItem {
  id: string;
  key: string;
  title: string;
  priority: string;
  dueDate: string | null;
  project: { id: string; key: string; name: string };
  status: { id: string; name: string; isDone: boolean };
}

export function MyWorkPage() {
  const { tenantId, tenantSlug } = useOutletContext<{
    tenantId?: string;
    tenantSlug?: string;
  }>();

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'my-work'],
    queryFn: () => apiRequest<MyWorkItem[]>(`/tenants/${tenantId}/my-work`),
    enabled: Boolean(tenantId),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">My Work</h1>
      {isLoading ? (
        <div className="text-sm text-slate-500">Loading assigned tasks...</div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          You have no tasks assigned in this workspace.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-3">Key</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Priority</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{t.key}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{t.title}</td>
                  <td className="px-4 py-3">
                    <Link
                      to={`/w/${tenantSlug}/projects/${t.project.id}`}
                      className="text-accent hover:underline"
                    >
                      {t.project.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{t.status.name}</td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-600">{t.priority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
