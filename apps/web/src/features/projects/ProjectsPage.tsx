import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { TenantOverview } from '../../layouts/WorkspaceLayout';
import { ApiError, apiRequest } from '../../lib/api';

interface ProjectItem {
  id: string;
  key: string;
  name: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  status: string;
  priority: string;
  _count: { tasks: number; members: number };
}

export function ProjectsPage() {
  const { tenantId, tenantSlug, overview } = useOutletContext<{
    tenantId?: string;
    tenantSlug?: string;
    overview?: TenantOverview;
  }>();
  const queryClient = useQueryClient();
  const canCreate = overview?.actor.permissions.includes('project.create');

  const [showCreate, setShowCreate] = useState(false);
  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'projects'],
    queryFn: () => apiRequest<{ items: ProjectItem[] }>(`/tenants/${tenantId}/projects`),
    enabled: Boolean(tenantId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/tenants/${tenantId}/projects`, {
        method: 'POST',
        body: JSON.stringify({ key, name, visibility }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setKey('');
      setName('');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId, 'projects'] });
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId, 'usage'] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Failed to create project');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500">
            Workspace projects scoped by tenant and visibility policy.
          </p>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowCreate((s) => !s)}
            className="flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-white hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        )}
      </div>

      {showCreate && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Create Project</h2>
          {error && (
            <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <input
              placeholder="Key (e.g. CORE)"
              value={key}
              onChange={(e) => setKey(e.target.value.toUpperCase())}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Project Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="PUBLIC">Public to Workspace</option>
              <option value="PRIVATE">Private (Members Only)</option>
            </select>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => createMutation.mutate()}
              disabled={createMutation.isPending || !key || !name}
              className="rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {createMutation.isPending ? 'Creating...' : 'Create'}
            </button>
            <button
              onClick={() => setShowCreate(false)}
              className="rounded-md border border-slate-300 px-4 py-1.5 text-sm text-slate-700"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-sm text-slate-500">Loading projects...</div>
      ) : data?.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No projects found in this workspace.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data?.items.map((p) => (
            <Link
              key={p.id}
              to={`/w/${tenantSlug}/projects/${p.id}`}
              className="rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-accent"
            >
              <div className="flex items-center justify-between">
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  {p.key}
                </span>
                {p.visibility === 'PRIVATE' && (
                  <span className="flex items-center gap-1 text-xs font-medium text-amber-700">
                    <Lock className="h-3 w-3" /> Private
                  </span>
                )}
              </div>
              <h3 className="mt-3 font-semibold text-slate-900">{p.name}</h3>
              <div className="mt-3 text-xs text-slate-500">
                {p._count.tasks} tasks · {p._count.members} members
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
