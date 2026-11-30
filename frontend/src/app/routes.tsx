import { createBrowserRouter, Link } from 'react-router-dom';
import { AccountPage } from '../features/auth/AccountPage';
import { ActivationPage } from '../features/auth/ActivationPage';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ProjectDetail, ProjectFormPage, ProjectList, TaskDetail, TaskFormPage, UpdateFormPage } from '../features/timesheets';
import { DivisionLayout } from './DivisionLayout';
import { RequireSession } from './RequireSession';
import { RouteFailure, RouteLoading } from './RouteFailure';
import { resilientRoutes } from './resilient-routes';

function NotFound({ home = '/' }: { home?: string }) {
  return (
    <section className="load-problem">
      <h1>Halaman tidak ditemukan</h1>
      <Link className="ui-button" to={home}>Kembali ke Dashboard</Link>
    </section>
  );
}

export const router = createBrowserRouter(resilientRoutes([{
  ErrorBoundary: RouteFailure,
  HydrateFallback: RouteLoading,
  children: [
  { path: '/register', lazy: async () => ({ Component: (await import('../features/registration/RegistrationPage')).RegistrationPage }) },
  { path: '/register/check-email', lazy: async () => ({ Component: (await import('../features/registration/EmailStatusPage')).RegistrationEmailPage }) },
  { path: '/register/verify', lazy: async () => ({ Component: (await import('../features/registration/EmailVerifyPage')).RegistrationVerifyPage }) },
  { path: '/onboarding', lazy: async () => ({ Component: (await import('../features/install/OnboardingPage')).OnboardingPage }) },
  { path: '/launch', lazy: async () => ({ Component: (await import('../features/install/LaunchPage')).LaunchPage }) },
  { path: '/login', element: <LoginPage /> },
  { path: '/superadmin', lazy: async () => ({ Component: (await import('../features/auth/SuperadminLoginPage')).SuperadminLoginPage }) },
  { path: '/activate', element: <ActivationPage /> },
  {
    element: <RequireSession role="ceo" />,
    children: [{
      path: 'ceo',
      lazy: async () => ({ Component: (await import('../features/ceo/shell/CeoLayout')).CeoLayout }),
      children: [
        { index: true, lazy: async () => ({ Component: (await import('../features/ceo/dashboard/CeoDashboardPage')).CeoDashboardPage }) },
        { path: 'voice', lazy: async () => ({ Component: (await import('../features/ceo/voice/CeoVoicePage')).CeoVoicePage }) },
        { path: 'divisions', lazy: async () => ({ Component: (await import('../features/ceo/divisions/CeoDivisionsPage')).CeoDivisionsPage }) },
        { path: 'divisions/:id', lazy: async () => ({ Component: (await import('../features/ceo/divisions/CeoDivisionPage')).CeoDivisionPage }) },
        { path: 'projects/:id', lazy: async () => ({ Component: (await import('../features/ceo/projects/CeoProjectPage')).CeoProjectPage }) },
        { path: 'tasks/:id', lazy: async () => ({ Component: (await import('../features/ceo/tasks/CeoTaskPage')).CeoTaskPage }) },
        { path: 'account', lazy: async () => ({ Component: (await import('../features/ceo/account/CeoAccountPage')).CeoAccountPage }) },
        { path: 'account/security', lazy: async () => ({ Component: (await import('../features/ceo/account/CeoSecurityPage')).CeoSecurityPage }) },
        { path: 'settings', lazy: async () => ({ Component: (await import('../features/ceo/settings/CeoSettingsPage')).CeoSettingsPage }) },
        { path: '*', element: <NotFound home="/ceo" /> },
      ],
    }],
  },
  {
    element: <RequireSession role="superadmin" />,
    children: [{
      path: 'admin',
      lazy: async () => ({ Component: (await import('../features/admin/shell/AdminLayout')).AdminLayout }),
      children: [
        { index: true, lazy: async () => ({ Component: (await import('../features/admin/reports/AdminDashboardPage')).AdminDashboardPage }) },
        { path: 'timesheets', lazy: async () => ({ Component: (await import('../features/admin/reports/AdminReportsPage')).AdminReportsPage }) },
        { path: 'timesheets/:divisionId', lazy: async () => ({ Component: (await import('../features/admin/reports/AdminDivisionReportPage')).AdminDivisionReportPage }) },
        { path: 'tasks/:id', lazy: async () => ({ Component: (await import('../features/admin/reports/AdminTaskDetailPage')).AdminTaskDetailPage }) },
        { path: 'users', lazy: async () => ({ Component: (await import('../features/admin/users/AdminUsersPage')).AdminUsersPage }) },
        { path: 'users/invite', lazy: async () => ({ Component: (await import('../features/admin/users/AdminInvitePage')).AdminInvitePage }) },
        { path: 'users/:id', lazy: async () => ({ Component: (await import('../features/admin/users/AdminUserDetailPage')).AdminUserDetailPage }) },
        { path: 'divisions', lazy: async () => ({ Component: (await import('../features/admin/divisions/AdminDivisionsPage')).AdminDivisionsPage }) },
        { path: 'divisions/new', lazy: async () => ({ Component: (await import('../features/admin/divisions/AdminDivisionRoutes')).AdminNewDivisionPage }) },
        { path: 'divisions/:id', lazy: async () => ({ Component: (await import('../features/admin/divisions/AdminDivisionRoutes')).AdminDivisionDetailPage }) },
        { path: 'audit', lazy: async () => ({ Component: (await import('../features/admin/audit/AdminAuditPage')).AdminAuditPage }) },
        { path: 'audit/:id', lazy: async () => ({ Component: (await import('../features/admin/audit/AdminAuditDetailPage')).AdminAuditDetailPage }) },
        { path: 'account', element: <AccountPage /> },
        { path: 'registration', lazy: async () => ({ Component: (await import('../features/admin/registration/AdminRegistrationPage')).AdminRegistrationPage }) },
        { path: '*', element: <NotFound home="/admin" /> },
      ],
    }],
  },
  {
    element: <RequireSession role="member" />,
    children: [{
      element: <DivisionLayout />, children: [
        { index: true, element: <DashboardPage /> },
        { path: 'timesheet', element: <ProjectList /> },
        { path: 'timesheet/projects/new', element: <ProjectFormPage /> },
        { path: 'timesheet/projects/:projectId', element: <ProjectDetail /> },
        { path: 'timesheet/projects/:projectId/edit', element: <ProjectFormPage /> },
        { path: 'timesheet/projects/:projectId/tasks/new', element: <TaskFormPage /> },
        { path: 'timesheet/tasks/:taskId', element: <TaskDetail /> },
        { path: 'timesheet/tasks/:taskId/edit', element: <TaskFormPage /> },
        { path: 'timesheet/tasks/:taskId/updates/new', element: <UpdateFormPage /> },
        { path: 'account', element: <AccountPage /> },
        { path: '*', element: <NotFound /> },
      ],
    }],
  },
  ],
}]));
