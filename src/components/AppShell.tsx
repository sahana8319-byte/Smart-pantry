import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CalendarClock,
  ChefHat,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  QrCode,
  Settings,
  X,
} from 'lucide-react';
import { AppSection, PantryItem } from '../types/pantry';
import { useAuth } from '../context/AuthContext';
import { usePantry } from '../context/PantryContext';
import { BrandMark } from './BrandMark';
import { DashboardView } from './DashboardView';
import { PantryView } from './PantryView';
import { ScannerView } from './ScannerView';
import { ExpiryTrackerView } from './ExpiryTrackerView';
import { RecipesView } from './RecipesView';
import { NotificationsView } from './NotificationsView';
import { AnalyticsView } from './AnalyticsView';
import { SettingsView } from './SettingsView';
import { ProductFormModal } from './ProductFormModal';
import { AlarmOverlayModal } from './AlarmOverlayModal';

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pantry', label: 'My Pantry', icon: Package },
  { id: 'scanner', label: 'QR & Bill Scanner', icon: QrCode },
  { id: 'expiry', label: 'Expiry Tracker', icon: CalendarClock },
  { id: 'recipes', label: 'Recipe Ideas', icon: ChefHat },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings & Profile', icon: Settings },
];

export const AppShell: React.FC = () => {
  const {
    user,
    logout,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useAuth();
  const {
    notifications,
    settings,
    addItem,
    updateItem,
    triggerAlarmNow,
    isSyncing,
    actionError,
    clearActionError,
  } = usePantry();

  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PantryItem | null>(null);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const currentNavLabel =
    NAV_ITEMS.find((item) => item.id === activeSection)?.label ?? 'Dashboard';

  const handleNavigate = (section: AppSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const handleOpenAddModal = () => {
    setEditingItem(null);
    setModalOpen(true);
  };

  const handleEditItem = (item: PantryItem) => {
    setEditingItem(item);
    setModalOpen(true);
  };

  const handleSaveProduct = async (
    data: Omit<PantryItem, 'itemId' | 'userId' | 'createdAt' | 'updatedAt' | 'status'>
  ) => {
    if (editingItem) {
      await updateItem(editingItem.itemId, data);
    } else {
      await addItem(data);
    }
  };

  const userInitials = (user?.name ?? 'SP')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#F8F9F7] text-[#141D16] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E3E7E1] bg-white">
        <div className="flex items-center gap-2.5 px-5 py-5 border-b border-[#E3E7E1]">
          <BrandMark size={28} />
          <span className="font-display text-base font-bold tracking-tight text-[#141D16] whitespace-nowrap">
            Smart Pantry
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#4B584E] hover:bg-[#F0F7F2] hover:text-[#14532D]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-emerald-200' : 'text-[#14532D] font-semibold'
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E3E7E1] p-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0F7F2] font-display text-xs font-bold text-[#14532D]">
                {userInitials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[#141D16]">
                  {user?.name ?? 'User'}
                </div>
                <div className="truncate text-[11px] text-[#6A766D]">
                  {user?.email ?? ''}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-[#6A766D] hover:bg-red-50 hover:text-red-700 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white border-r border-[#E3E7E1]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E3E7E1]">
              <div className="flex items-center gap-2.5">
                <BrandMark size={26} />
                <span className="font-display text-base font-bold text-[#141D16]">
                  Smart Pantry
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-1.5 text-[#4B584E]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-[#14532D] text-white'
                        : 'text-[#4B584E] hover:bg-[#F0F7F2]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="font-mono text-xs tabular-nums">{unreadCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-[#E3E7E1] p-4 flex items-center justify-between">
              <span className="truncate text-xs font-medium text-[#141D16]">
                {user?.email}
              </span>
              <button
                type="button"
                onClick={logout}
                className="text-xs font-semibold text-red-700"
              >
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-[260px] min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-[#E3E7E1] bg-white/95 backdrop-blur-sm px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-[#E3E7E1] p-2 text-[#141D16] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-xs sm:text-sm text-[#4B584E] truncate">
              <span>Smart Pantry</span>
              <span className="mx-1.5 text-[#9AA69C]">/</span>
              <span className="font-semibold text-[#141D16]">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => triggerAlarmNow('all')}
                title="Open active expiry alarm screen"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                Alarm ({unreadCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => handleNavigate('notifications')}
              aria-label="View notifications"
              className="relative rounded-lg border border-[#E3E7E1] bg-white px-2.5 py-2 text-xs font-medium text-[#141D16] hover:bg-[#F3F5F2] cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Bell className="h-4 w-4 text-[#14532D]" />
                <span className="font-mono tabular-nums">{unreadCount}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenAddModal}
              disabled={Boolean(user && !user.isDemoSession && !user.emailVerified)}
              title={
                user && !user.isDemoSession && !user.emailVerified
                  ? 'Verify your email address first to add items'
                  : 'Add grocery product'
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
          </div>
        </header>

        {/* Demo Session Notice or Email Verification Banner */}
        {user?.isDemoSession && (
          <div className="border-b border-[#D4DDD1] bg-[#F0F7F2] px-4 py-2.5 sm:px-6">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 text-xs text-[#14532D]">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 shrink-0" />
                <span>
                  <span className="font-semibold">Demo Workspace:</span> Viewing sample
                  demonstration groceries locally. Sign in with Google or Email to persist your
                  personal pantry in Cloud Firestore.
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="shrink-0 font-semibold underline cursor-pointer"
              >
                Sign in
              </button>
            </div>
          </div>
        )}

        {user && !user.isDemoSession && !user.emailVerified && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  <span className="font-semibold">Verify your email to sync Firestore:</span>{' '}
                  Check <span className="font-mono">{user.email}</span> for your verification
                  link, then click Refresh.
                  {verificationMsg ? ` (${verificationMsg})` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await resendVerificationEmail();
                    setVerificationMsg(res.message ?? null);
                  }}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const verified = await refreshVerificationStatus();
                    setVerificationMsg(
                      verified ? 'Email verified!' : 'Not verified yet — check your inbox.'
                    );
                  }}
                  className="rounded-md bg-amber-900 px-2.5 py-1 font-semibold text-white hover:bg-amber-800 cursor-pointer"
                >
                  I&apos;ve Verified — Refresh
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {actionError && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
                <span>{actionError}</span>
              </span>
              <button
                type="button"
                onClick={clearActionError}
                aria-label="Dismiss error"
                className="rounded p-1 text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {isSyncing && (
            <div className="mb-4 rounded-lg border border-[#E3E7E1] bg-white px-4 py-2.5 text-xs text-[#4B584E]">
              Syncing your pantry with Cloud Firestore...
            </div>
          )}
          {activeSection === 'dashboard' && (
            <DashboardView
              onNavigate={handleNavigate}
              onOpenAddModal={handleOpenAddModal}
            />
          )}
          {activeSection === 'pantry' && (
            <PantryView
              onOpenAddModal={handleOpenAddModal}
              onEditItem={handleEditItem}
            />
          )}
          {activeSection === 'scanner' && <ScannerView />}
          {activeSection === 'expiry' && <ExpiryTrackerView onEditItem={handleEditItem} />}
          {activeSection === 'recipes' && <RecipesView />}
          {activeSection === 'notifications' && <NotificationsView />}
          {activeSection === 'analytics' && <AnalyticsView />}
          {activeSection === 'settings' && <SettingsView />}
        </main>
      </div>

      <ProductFormModal
        isOpen={modalOpen}
        editingItem={editingItem}
        defaultStorageLocation={settings.defaultStorageLocation}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveProduct}
      />

      <AlarmOverlayModal onEditItem={handleEditItem} />
    </div>
  );
};
