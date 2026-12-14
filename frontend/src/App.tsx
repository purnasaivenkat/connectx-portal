import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { NotificationCenterProvider } from '@/context/NotificationCenterContext';
import { SystemConfigProvider } from '@/context/SystemConfigContext';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { RequirePermission, ErrorBoundary, NotFoundPage } from '@/components/ui';
import { LoginPage } from '@/pages/auth/LoginPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { StudentManagementPage } from '@/pages/students/StudentManagementPage';
import { CompanyManagementPage } from '@/pages/companies/CompanyManagementPage';
import { PlacementDrivesPage } from '@/pages/drives/PlacementDrivesPage';
import { DriveSlotWorkspacePage } from '@/pages/drives/DriveSlotWorkspacePage';
import { ApplicationsPage } from '@/pages/applications/ApplicationsPage';
import { RecruitmentSelectionPage } from '@/pages/recruitment/RecruitmentSelectionPage';
import { PlacementGuidelinesPage } from '@/pages/guidelines/PlacementGuidelinesPage';
import { RagAssistantPage } from '@/pages/rag/RagAssistantPage';
import { EmailAutomationPage } from '@/pages/emails/EmailAutomationPage';
import { CalendarSchedulingPage } from '@/pages/calendar/CalendarSchedulingPage';
import { AnalyticsReportsPage } from '@/pages/analytics/AnalyticsReportsPage';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
const StudentPortalApp = lazy(() =>
  import('@/student/StudentPortalApp').then((m) => ({ default: m.StudentPortalApp }))
);

function PortalRoutes() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-uai-canvas text-sm text-uai-navy">
        Restoring ConnectX Portal session...
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (user.role === 'student') {
    return (
      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-white text-sm text-uai-navy">
              <div className="flex flex-col items-center gap-2">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-uai-royal border-t-transparent" />
                <span>Loading Student Portal...</span>
              </div>
            </div>
          }
        >
          <StudentPortalApp />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/login" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="/dashboard"
          element={
            <RequirePermission permission="dashboard:view" fallbackMode="page">
              <DashboardPage />
            </RequirePermission>
          }
        />
        <Route
          path="/students"
          element={
            <RequirePermission permission="students:read" fallbackMode="page">
              <StudentManagementPage />
            </RequirePermission>
          }
        />
        <Route
          path="/companies"
          element={
            <RequirePermission permission="companies:read" fallbackMode="page">
              <CompanyManagementPage />
            </RequirePermission>
          }
        />
        <Route
          path="/drives"
          element={
            <RequirePermission permission="drives:read" fallbackMode="page">
              <PlacementDrivesPage />
            </RequirePermission>
          }
        />
        <Route
          path="/drives/:driveId"
          element={
            <RequirePermission permission="drives:read" fallbackMode="page">
              <DriveSlotWorkspacePage />
            </RequirePermission>
          }
        />
        <Route
          path="/applications"
          element={
            <RequirePermission permission="applications:read" fallbackMode="page">
              <ApplicationsPage />
            </RequirePermission>
          }
        />
        <Route
          path="/recruitment"
          element={
            <RequirePermission permission="recruitment:read" fallbackMode="page">
              <RecruitmentSelectionPage />
            </RequirePermission>
          }
        />
        <Route
          path="/hackathons"
          element={<Navigate to="/settings?tab=hackathons" replace />}
        />
        <Route
          path="/guidelines"
          element={
            <RequirePermission permission="guidelines:read" fallbackMode="page">
              <PlacementGuidelinesPage />
            </RequirePermission>
          }
        />
        <Route
          path="/rag-assistant"
          element={
            <RequirePermission permission="rag:query" fallbackMode="page">
              <RagAssistantPage />
            </RequirePermission>
          }
        />
        <Route
          path="/email-automation"
          element={
            <RequirePermission permission="emails:read" fallbackMode="page">
              <EmailAutomationPage />
            </RequirePermission>
          }
        />
        <Route
          path="/calendar"
          element={
            <RequirePermission permission="calendar:read" fallbackMode="page">
              <CalendarSchedulingPage />
            </RequirePermission>
          }
        />
        <Route
          path="/analytics"
          element={
            <RequirePermission permission="analytics:read" fallbackMode="page">
              <AnalyticsReportsPage />
            </RequirePermission>
          }
        />
        <Route
          path="/notifications"
          element={
            <RequirePermission permission="dashboard:view" fallbackMode="page">
              <NotificationsPage />
            </RequirePermission>
          }
        />
        <Route
          path="/settings"
          element={
            <RequirePermission permission="settings:read" fallbackMode="page">
              <SettingsPage />
            </RequirePermission>
          }
        />
        <Route path="*" element={<NotFoundPage homePath="/dashboard" homeLabel="Back to Dashboard" />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <SystemConfigProvider>
            <NotificationCenterProvider>
              <PortalRoutes />
            </NotificationCenterProvider>
          </SystemConfigProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
