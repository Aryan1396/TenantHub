import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { TenantOverview } from '../../layouts/WorkspaceLayout';
import { ApiError, apiRequest } from '../../lib/api';

interface BillingResponse {
  subscription: {
    id: string;
    status: string;
    cadence: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  } | null;
  planVersion: {
    plan: { code: string; name: string };
    maxSeats: number;
    maxProjects: number;
    maxStorageMb: number;
  } | null;
  invoices: Array<{
    id: string;
    providerInvoiceId: string;
    amountMinor: number;
    currency: string;
    status: string;
    createdAt: string;
  }>;
}

export function BillingPage() {
  const { tenantId, overview } = useOutletContext<{
    tenantId?: string;
    overview?: TenantOverview;
  }>();
  const queryClient = useQueryClient();
  const canManage = overview?.actor.permissions.includes('billing.manage');
  const [error, setError] = useState<string | null>(null);

  const { data: billing, isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'billing'],
    queryFn: () => apiRequest<BillingResponse>(`/tenants/${tenantId}/billing/subscription`),
    enabled: Boolean(tenantId),
  });

  const changePlanMutation = useMutation({
    mutationFn: (planCode: string) =>
      apiRequest(`/tenants/${tenantId}/billing/change-plan`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui_${tenantId}_${planCode}_${Date.now()}` },
        body: JSON.stringify({ planCode, cadence: 'monthly' }),
      }),
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId, 'billing'] });
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId, 'usage'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Plan change failed'),
  });

  if (isLoading) return <div className="text-sm text-slate-500">Loading billing...</div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Billing & Subscription</h1>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium uppercase text-slate-500">Current Plan</div>
            <div className="mt-1 text-xl font-semibold text-slate-900">
              {billing?.planVersion?.plan.name ?? 'Free'} (
              {billing?.subscription?.status ?? 'active'})
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Limits: {billing?.planVersion?.maxSeats} seats · {billing?.planVersion?.maxProjects}{' '}
              projects · {billing?.planVersion?.maxStorageMb} MB
            </div>
          </div>

          {canManage && (
            <div className="flex gap-2">
              {['free', 'starter', 'pro'].map((code) => (
                <button
                  key={code}
                  disabled={
                    changePlanMutation.isPending || billing?.planVersion?.plan.code === code
                  }
                  onClick={() => changePlanMutation.mutate(code)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium capitalize text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Switch to {code}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Invoices
        </div>
        {billing?.invoices.length ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2">Invoice ID</th>
                <th className="px-4 py-2">Amount</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {billing.invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-2 font-mono text-xs">{inv.providerInvoiceId}</td>
                  <td className="px-4 py-2">
                    ${(inv.amountMinor / 100).toFixed(2)} {inv.currency.toUpperCase()}
                  </td>
                  <td className="px-4 py-2 capitalize">{inv.status}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">
                    {new Date(inv.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-6 text-sm text-slate-500">No invoices yet.</div>
        )}
      </div>
    </div>
  );
}
