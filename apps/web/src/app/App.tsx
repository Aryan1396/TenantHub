import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuditPage } from '../features/audit/AuditPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { BillingPage } from '../features/billing/BillingPage';
import { OverviewPage } from '../features/dashboard/OverviewPage';
import { MembersPage } from '../features/members/MembersPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { PlatformAdminPage } from '../features/platform-admin/PlatformAdminPage';
import { ProjectDetailPage } from '../features/projects/ProjectDetailPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { LandingPage } from '../features/public/LandingPage';
import { PricingPage } from '../features/public/PricingPage';
import { RolesPage } from '../features/roles/RolesPage';
import { MyWorkPage } from '../features/tasks/MyWorkPage';
import { SettingsPage } from '../features/tenants/SettingsPage';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { useAuthStore } from '../stores/auth.store';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            path="/onboarding"
            element={
              <RequireAuth>
                <OnboardingPage />
              </RequireAuth>
            }
          />

          <Route
            path="/platform"
            element={
              <RequireAuth>
                <PlatformAdminPage />
              </RequireAuth>
            }
          />

          <Route
            path="/w/:tenantSlug"
            element={
              <RequireAuth>
                <WorkspaceLayout />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<OverviewPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="projects/:projectId" element={<ProjectDetailPage />} />
            <Route path="my-work" element={<MyWorkPage />} />
            <Route path="members" element={<MembersPage />} />
            <Route path="roles" element={<RolesPage />} />
            <Route path="billing" element={<BillingPage />} />
            <Route path="audit" element={<AuditPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
