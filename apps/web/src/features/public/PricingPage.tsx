import { useQuery } from '@tanstack/react-query';
import { Building2, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/api';

interface PlanDto {
  id: string;
  code: string;
  name: string;
  description: string;
  versions: Array<{
    maxSeats: number;
    maxProjects: number;
    maxStorageMb: number;
    prices: Array<{ cadence: string; amountMinor: number; currency: string }>;
    entitlements: Array<{ featureCode: string; enabled: boolean }>;
  }>;
}

export function PricingPage() {
  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['public', 'plans'],
    queryFn: () => apiRequest<PlanDto[]>('/plans', { skipAuthRetry: true }),
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link to="/" className="flex items-center gap-2">
            <Building2 className="h-6 w-6 text-accent" />
            <span className="text-lg font-semibold tracking-tight">TenantHub</span>
          </Link>
          <Link to="/login" className="text-sm font-medium text-accent hover:underline">
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-bold tracking-tight">Workspace Plans</h1>
        <p className="mt-2 text-slate-600">
          Demo plan configuration for local evaluation and quota testing.
        </p>

        {isLoading ? (
          <div className="mt-8 text-sm text-slate-500">Loading plans...</div>
        ) : (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => {
              const v = plan.versions[0];
              const monthly = v?.prices.find((p) => p.cadence === 'monthly');
              return (
                <div
                  key={plan.id}
                  className="flex flex-col rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <h2 className="text-lg font-semibold">{plan.name}</h2>
                  <p className="mt-1 text-xs text-slate-500">{plan.description}</p>
                  <div className="mt-4 text-3xl font-bold">
                    ${((monthly?.amountMinor ?? 0) / 100).toFixed(0)}
                    <span className="text-sm font-normal text-slate-500">/mo</span>
                  </div>
                  {v && (
                    <ul className="mt-6 flex-1 space-y-2 text-sm text-slate-700">
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-accent" />
                        Up to {v.maxSeats} active seats
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-accent" />
                        Up to {v.maxProjects} active projects
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-accent" />
                        {v.maxStorageMb} MB storage
                      </li>
                    </ul>
                  )}
                  <Link
                    to="/register"
                    className="mt-6 block rounded-md bg-accent py-2 text-center text-sm font-medium text-white hover:bg-accent-hover"
                  >
                    Start with {plan.name}
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
