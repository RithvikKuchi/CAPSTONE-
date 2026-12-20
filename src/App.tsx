import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ScannerPage } from './pages/ScannerPage';
import { PlannerPage } from './pages/PlannerPage';
import { ProfilePage } from './pages/ProfilePage';
import { ReportsPage } from './pages/ReportsPage';
import { CoachPage } from './pages/CoachPage';
import { SettingsPage } from './pages/SettingsPage';
import { InfantCarePage, PregnancyCarePage, SeniorCarePage } from './pages/CareModulesPage';

function AppRoutes() {
  const { user, bootLoading } = useApp();

  if (bootLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm font-medium" style={{ backgroundColor: 'var(--nc-bg)', color: 'var(--nc-muted)' }}>
        Loading NutriCare AI...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/scanner" element={<ScannerPage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/coach" element={<CoachPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/junk-food" element={<Navigate to="/coach" replace />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/care/pregnancy" element={<PregnancyCarePage />} />
        <Route path="/care/infant" element={<InfantCarePage />} />
        <Route path="/care/senior" element={<SeniorCarePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
