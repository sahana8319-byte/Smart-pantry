/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PantryProvider } from './context/PantryContext';
import { LandingPage } from './components/LandingPage';
import { AuthView } from './components/AuthView';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreenMode } from './types/pantry';

const RootRouter: React.FC = () => {
  const { user, authReady, enterDemoWorkspace } = useAuth();
  const [authScreen, setAuthScreen] = useState<AuthScreenMode | null>(null);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9F7] flex items-center justify-center text-sm font-medium text-[#4B584E]">
        Loading Smart Pantry...
      </div>
    );
  }

  if (user) {
    return <AppShell />;
  }

  if (authScreen) {
    return (
      <AuthView
        initialMode={authScreen}
        onBackToLanding={() => setAuthScreen(null)}
      />
    );
  }

  return (
    <LandingPage
      onOpenAuth={(mode) => setAuthScreen(mode)}
      onEnterDemo={enterDemoWorkspace}
    />
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PantryProvider>
          <RootRouter />
        </PantryProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
