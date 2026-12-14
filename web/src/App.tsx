import { AuthProvider } from './auth/AuthContext';
import { DashboardUiProvider } from './dashboard/DashboardUiContext';
import { AppLayout } from './layout/AppLayout';

export default function App() {
  return (
    <AuthProvider>
      <DashboardUiProvider>
        <AppLayout />
      </DashboardUiProvider>
    </AuthProvider>
  );
}
