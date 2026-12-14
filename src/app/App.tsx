import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';

export function App() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 bg-background px-4 py-8 text-foreground">
      <h1 className="text-4xl font-semibold tracking-tight">Finxo</h1>
      <OnboardingScreen />
    </main>
  );
}
