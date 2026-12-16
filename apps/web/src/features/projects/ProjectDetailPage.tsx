import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import type { TenantOverview } from '../../layouts/WorkspaceLayout';
import { apiRequest } from '../../lib/api';

interface ProjectDetail {
  id: string;
  key: string;
  name: string;
  visibility: string;
  statuses: Array<{ id: string; name: string; position: number; isDone: boolean }>;
}

interface TaskItem {
  id: string;
  key: string;
  title: string;
  priority: string;
  statusId: string;
  position: number;
  version: number;
}

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { tenantId, overview } = useOutletContext<{
    tenantId?: string;
    overview?: TenantOverview;
  }>();
  const queryClient = useQueryClient();
  const canCreateTask = overview?.actor.permissions.includes('task.create');
  const canMoveTask = overview?.actor.permissions.includes('task.move');

  const [newTitle, setNewTitle] = useState('');

  const { data: project, isLoading } = useQuery({
    queryKey: ['tenant', tenantId, 'project', projectId],
    queryFn: () => apiRequest<ProjectDetail>(`/tenants/${tenantId}/projects/${projectId}`),
    enabled: Boolean(tenantId && projectId),
  });

  const { data: tasksData } = useQuery({
    queryKey: ['tenant', tenantId, 'project', projectId, 'tasks'],
    queryFn: () =>
      apiRequest<{ items: TaskItem[] }>(`/tenants/${tenantId}/projects/${projectId}/tasks`),
    enabled: Boolean(tenantId && projectId),
  });

  const createTaskMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/tenants/${tenantId}/projects/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({ title: newTitle }),
      }),
    onSuccess: () => {
      setNewTitle('');
      queryClient.invalidateQueries({
        queryKey: ['tenant', tenantId, 'project', projectId, 'tasks'],
      });
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (input: { taskId: string; statusId: string; position: number; version: number }) =>
      apiRequest(`/tenants/${tenantId}/tasks/${input.taskId}/move`, {
        method: 'POST',
        body: JSON.stringify({
          statusId: input.statusId,
          position: input.position,
          version: input.version,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['tenant', tenantId, 'project', projectId, 'tasks'],
      });
    },
  });

  if (isLoading || !project) {
    return <div className="text-sm text-slate-500">Loading project board...</div>;
  }

  const tasks = tasksData?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
              {project.key}
            </span>
            <h1 className="text-2xl font-semibold text-slate-900">{project.name}</h1>
          </div>
        </div>

        {canCreateTask && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newTitle.trim()) createTaskMutation.mutate();
            }}
            className="flex gap-2"
          >
            <input
              placeholder="New task title..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              disabled={createTaskMutation.isPending || !newTitle.trim()}
              className="flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add Task
            </button>
          </form>
        )}
      </div>

      <div className="grid gap-4 overflow-x-auto pb-4 lg:grid-cols-5">
        {project.statuses.map((status) => {
          const columnTasks = tasks.filter((t) => t.statusId === status.id);
          return (
            <div
              key={status.id}
              className="flex min-w-[220px] flex-col rounded-lg border border-slate-200 bg-slate-100/70 p-3"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  {status.name}
                </span>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {columnTasks.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {columnTasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-md border border-slate-200 bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono font-medium">{task.key}</span>
                      <span>{task.priority}</span>
                    </div>
                    <div className="mt-1.5 text-sm font-medium text-slate-900">{task.title}</div>
                    {canMoveTask && (
                      <select
                        value={task.statusId}
                        onChange={(e) =>
                          moveTaskMutation.mutate({
                            taskId: task.id,
                            statusId: e.target.value,
                            position: task.position,
                            version: task.version,
                          })
                        }
                        className="mt-2.5 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
                      >
                        {project.statuses.map((s) => (
                          <option key={s.id} value={s.id}>
                            Move to {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
