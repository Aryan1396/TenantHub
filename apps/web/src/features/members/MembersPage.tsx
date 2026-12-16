import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { TenantOverview } from '../../layouts/WorkspaceLayout';
import { ApiError, apiRequest } from '../../lib/api';

interface MemberItem {
  id: string;
  state: string;
  joinedAt: string;
  user: { id: string; email: string; name: string };
  roles: Array<{ id: string; slug: string; name: string }>;
}

interface RoleItem {
  id: string;
  slug: string;
  name: string;
}

export function MembersPage() {
  const { tenantId, overview } = useOutletContext<{
    tenantId?: string;
    overview?: TenantOverview;
  }>();
  const queryClient = useQueryClient();
  const canInvite = overview?.actor.permissions.includes('member.invite');
  const canAssignRole = overview?.actor.permissions.includes('member.role.assign');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: members = [] } = useQuery({
    queryKey: ['tenant', tenantId, 'members'],
    queryFn: () => apiRequest<MemberItem[]>(`/tenants/${tenantId}/members`),
    enabled: Boolean(tenantId),
  });

  const { data: roles = [] } = useQuery({
    queryKey: ['tenant', tenantId, 'roles'],
    queryFn: () => apiRequest<RoleItem[]>(`/tenants/${tenantId}/roles`),
    enabled: Boolean(tenantId),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ inviteToken?: string }>(`/tenants/${tenantId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail,
          roleId: inviteRoleId || roles.find((r) => r.slug === 'member')?.id,
        }),
      }),
    onSuccess: (res) => {
      setInviteEmail('');
      setError(null);
      setInviteResult(
        res.inviteToken
          ? `Invitation created (dev token: ${res.inviteToken})`
          : 'Invitation sent.',
      );
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Invite failed'),
  });

  const assignRoleMutation = useMutation({
    mutationFn: ({ membershipId, roleId }: { membershipId: string; roleId: string }) =>
      apiRequest(`/tenants/${tenantId}/members/${membershipId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ roleId }),
      }),
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId, 'members'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Role update failed'),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Members & Invitations</h1>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {inviteResult && (
        <div className="rounded-md border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">
          {inviteResult}
        </div>
      )}

      {canInvite && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Invite Team Member</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <input
              type="email"
              placeholder="colleague@company.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={inviteRoleId}
              onChange={(e) => setInviteRoleId(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Default (Member)</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => inviteMutation.mutate()}
              disabled={inviteMutation.isPending || !inviteEmail}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Send Invite
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">State</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{m.user.name}</td>
                <td className="px-4 py-3 text-slate-600">{m.user.email}</td>
                <td className="px-4 py-3">
                  {canAssignRole ? (
                    <select
                      value={m.roles[0]?.id ?? ''}
                      onChange={(e) =>
                        assignRoleMutation.mutate({ membershipId: m.id, roleId: e.target.value })
                      }
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-slate-700">
                      {m.roles.map((r) => r.name).join(', ')}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs font-medium text-slate-600">{m.state}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
