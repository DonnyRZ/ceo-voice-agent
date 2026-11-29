/** Every current dynamic route module has a representative public URL. */
export const lazyScreens: Record<string, string> = {
  registration: 'RegistrationPage', 'registration-email': 'EmailStatusPage',
  'registration-verify': 'EmailVerifyPage', 'onboarding-device': 'OnboardingPage',
  'onboarding-launch': 'LaunchPage', 'superadmin-login': 'SuperadminLoginPage',
  'admin-dashboard': 'AdminDashboardPage', 'admin-timesheets': 'AdminReportsPage',
  'admin-division-timesheet': 'AdminDivisionReportPage', 'admin-task-detail': 'AdminTaskDetailPage',
  'admin-users': 'AdminUsersPage', 'admin-invite': 'AdminInvitePage',
  'admin-user-detail': 'AdminUserDetailPage', 'admin-divisions': 'AdminDivisionsPage',
  'admin-division-new': 'AdminDivisionRoutes', 'admin-audit': 'AdminAuditPage',
  'admin-audit-detail': 'AdminAuditDetailPage', 'ceo-dashboard': 'CeoDashboardPage',
  'admin-registration': 'AdminRegistrationPage',
  'ceo-voice': 'CeoVoicePage', 'ceo-divisions': 'CeoDivisionsPage',
  'ceo-division-detail': 'CeoDivisionPage', 'ceo-project-detail': 'CeoProjectPage',
  'ceo-task-detail': 'CeoTaskPage', 'ceo-account': 'CeoAccountPage',
  'ceo-security': 'CeoSecurityPage', 'ceo-settings': 'CeoSettingsPage',
};
export const lazyLayouts = [['admin-dashboard', 'AdminLayout'], ['ceo-dashboard', 'CeoLayout']] as const;
