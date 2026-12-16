import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { TenantOverview } from '../../layouts/WorkspaceLayout';
import { apiRequest } from '../../lib/api';

export function SettingsPage() {
  const { tenantId, overview } = useOutletContext<{
    tenantId?: string;
    overview?: TenantOverview;
  }>();
  const queryClient = useQueryClient();
  const [name, setName] = useState(overview?.tenant.name ?? '');
  const [primaryColor, setPrimaryColor] = useState(
    overview?.settings?.primaryColor ?? '#0f766e',
  );
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      apiRequest(`/tenants/${tenantId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ name, primaryColor }),
      }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId, 'overview'] });
    },
  });

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Workspace Settings</h1>
      {saved && (
        <div className="rounded-md border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">
          Settings updated.
        </div>
      )}
      <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
        <div>
          <label className="block text-sm font-medium text-slate-700">Workspace Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Brand Accent Color</label>
          <input
            type="color"
            value={primaryColor}
            onChange={(e) => setPrimaryColor(e.target.value)}
            className="mt-1 h-10 w-20 rounded border border-slate-300"
          />
        </div>
        <button
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
        >
          Save Changes
        </button>
      </div>
    </div>
  );
}
