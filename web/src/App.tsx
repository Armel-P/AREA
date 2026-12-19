import { AuthProvider } from './auth/AuthContext';
import { AppLayout } from './layout/AppLayout';

export default function App() {
  return (
    <AuthProvider>
      <AppLayout />
    </AuthProvider>
  );
}
