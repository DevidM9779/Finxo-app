import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';

import { BackupScreen } from '@/features/backup/BackupScreen';
import { DebtScreen } from '@/features/debts/DebtScreen';
import { NumbersScreen } from '@/features/items/NumbersScreen';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { ProjectionScreen } from '@/features/projections/ProjectionScreen';
import { SankeyScreen } from '@/features/sankey/SankeyScreen';
import { ScenarioScreen } from '@/features/scenarios/ScenarioScreen';
import { cn } from '@/lib/utils';

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

/** Every route of the app. Separate from the router, so that tests can start at any URL. */
export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <Page width="max-w-3xl">
            <SankeyScreen />
          </Page>
        }
      />
      <Route
        path="/numbers"
        element={
          <Page width="max-w-md">
            <NumbersScreen />
          </Page>
        }
      />
      <Route
        path="/projection"
        element={
          <Page width="max-w-3xl">
            <ProjectionScreen />
          </Page>
        }
      />
      <Route
        path="/scenario"
        element={
          <Page width="max-w-3xl">
            <ScenarioScreen />
          </Page>
        }
      />
      <Route
        path="/debt/:debtId"
        element={
          <Page width="max-w-3xl">
            <DebtScreen />
          </Page>
        }
      />
      <Route
        path="/backup"
        element={
          <Page width="max-w-md">
            <BackupScreen />
          </Page>
        }
      />
      <Route
        path="/start"
        element={
          <Page width="max-w-md">
            <OnboardingScreen />
          </Page>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Page({ width, children }: { width: string; children: ReactNode }) {
  return (
    <main
      className={cn(
        'mx-auto flex min-h-dvh w-full flex-col gap-6 bg-background px-4 py-8 text-foreground',
        width,
      )}
    >
      <h1 className="text-4xl font-semibold tracking-tight">Finxo</h1>
      {children}
    </main>
  );
}
