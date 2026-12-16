import { Building2, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2">
            <Building2 className="h-6 w-6 text-accent" />
            <span className="text-lg font-semibold tracking-tight">TenantHub</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/pricing" className="text-sm font-medium text-slate-600 hover:text-slate-900">
              Pricing
            </Link>
            <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-slate-900">
              Sign in
            </Link>
            <Link
              to="/register"
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-20">
        <div className="max-w-2xl">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Multi-tenant project workspaces built for strict isolation.
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Organize teams, projects, tasks, files, and subscriptions in isolated workspaces with
            PostgreSQL Row-Level Security, RBAC, and concurrency-safe plan quotas.
          </p>
          <div className="mt-8 flex gap-4">
            <Link
              to="/login"
              className="rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-hover"
            >
              Open Demo Workspaces
            </Link>
            <Link
              to="/pricing"
              className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              View Plans
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <Lock className="h-6 w-6 text-accent" />
            <h3 className="mt-3 font-semibold text-slate-900">Database-Backed Isolation</h3>
            <p className="mt-1 text-sm text-slate-600">
              Every tenant table enforces PostgreSQL FORCE ROW LEVEL SECURITY and composite foreign
              keys.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <ShieldCheck className="h-6 w-6 text-accent" />
            <h3 className="mt-3 font-semibold text-slate-900">Granular RBAC & Scopes</h3>
            <p className="mt-1 text-sm text-slate-600">
              Role-based permissions, private project visibility, and anti-escalation delegation
              guards.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <CheckCircle2 className="h-6 w-6 text-accent" />
            <h3 className="mt-3 font-semibold text-slate-900">Concurrency-Safe Quotas</h3>
            <p className="mt-1 text-sm text-slate-600">
              Row-locked quota counters and idempotent billing webhooks prevent overages and
              duplicates.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
