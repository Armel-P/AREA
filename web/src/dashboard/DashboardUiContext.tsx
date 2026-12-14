import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface DashboardUiContextValue {
  addOpen: boolean;
  setAddOpen: (open: boolean) => void;
}

const DashboardUiContext = createContext<DashboardUiContextValue | null>(null);

function useDashboardUi(): DashboardUiContextValue {
  const context = useContext(DashboardUiContext);
  if (!context) {
    throw new Error('useDashboardUi must be used inside DashboardUiProvider.');
  }
  return context;
}

function DashboardUiProvider({ children }: { children: ReactNode }) {
  const [addOpen, setAddOpen] = useState(false);
  const value = useMemo(() => ({ addOpen, setAddOpen }), [addOpen]);
  return (
    <DashboardUiContext.Provider value={value}>
      {children}
    </DashboardUiContext.Provider>
  );
}

export { DashboardUiProvider, useDashboardUi };