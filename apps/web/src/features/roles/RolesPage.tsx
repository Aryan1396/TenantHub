import { useQuery } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import { apiRequest } from '../../lib/api';

interface RoleDto {
  id: string;
  slug: string;
  name: string;
  isBuiltIn: boolean;
  permissions: string[];
}

export function RolesPage() {
  const { tenantId } = useOutletContext<{ tenantId?: string }>();

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'roles'],
    queryFn: () => apiRequest<RoleDto[]>(`/tenants/${tenantId}/roles`),
    enabled: Boolean(tenantId),
  });

  if (isLoading) return <div className="text-sm text-slate-500">Loading roles...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Roles & Permissions</h1>
        <p className="text-sm text-slate-500">
          Built-in and custom workspace roles enforced by the backend permission evaluator.
        </p>
      </div>

      <div className="space-y-4">
        {roles.map((role) => (
          <div key={role.id} className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{role.name}</h2>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {role.isBuiltIn ? 'Built-in' : 'Custom'}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {role.permissions.map((perm) => (
                <span
                  key={perm}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700"
                >
                  {perm}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
