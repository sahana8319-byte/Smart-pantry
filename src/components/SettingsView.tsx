import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Database, LogOut } from 'lucide-react';
import { StorageLocation } from '../types/pantry';
import { useAuth } from '../context/AuthContext';
import { usePantry } from '../context/PantryContext';
import { STORAGE_LOCATIONS } from '../utils/expiry';

export const SettingsView: React.FC = () => {
  const { user, updateProfile, logout, isFirebaseConfigured } = useAuth();
  const { settings, updateSettings } = usePantry();

  const [nameInput, setNameInput] = useState(user?.name ?? '');
  const [savedBanner, setSavedBanner] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(user?.name ?? '');
  }, [user?.name]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setSavedBanner(false);
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    setIsSavingProfile(true);
    try {
      await updateProfile({ name: trimmed });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Could not update your profile right now.'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
          Settings &amp; User Profile
        </h1>
        <p className="mt-1 text-sm text-[#4B584E]">
          Manage your household profile, default storage location, and reminder preferences.
        </p>
      </div>

      {/* Profile Management */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-[#E3E7E1] bg-white p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E3E7E1] pb-3">
          <h2 className="font-display text-base font-bold text-[#141D16]">User Profile</h2>
          {savedBanner && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
              <Check className="h-3.5 w-3.5" />
              Profile updated
            </span>
          )}
        </div>

        {profileError && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-name"
              className="block text-xs font-semibold text-[#141D16] mb-1.5"
            >
              Display Name
            </label>
            <input
              id="settings-name"
              type="text"
              required
              maxLength={80}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="settings-email"
              className="block text-xs font-semibold text-[#141D16] mb-1.5"
            >
              Account Email
            </label>
            <input
              id="settings-email"
              type="email"
              disabled
              value={user?.email ?? ''}
              className="w-full rounded-lg border border-[#E3E7E1] bg-[#F8F9F7] px-3 py-2 text-sm text-[#6A766D]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-[#6A766D]">
            Auth provider:{' '}
            <span className="font-semibold text-[#141D16] capitalize">
              {user?.authProvider ?? 'firebase'}
            </span>
          </span>
          <button
            type="submit"
            disabled={isSavingProfile}
            className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-60 cursor-pointer"
          >
            {isSavingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Pantry & Notification Preferences */}
      <div className="rounded-xl border border-[#E3E7E1] bg-white p-6 space-y-5">
        <h2 className="font-display text-base font-bold text-[#141D16] border-b border-[#E3E7E1] pb-3">
          Pantry &amp; Reminder Preferences
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-location"
              className="block text-xs font-semibold text-[#141D16] mb-1.5"
            >
              Default Storage Location
            </label>
            <select
              id="settings-location"
              value={settings.defaultStorageLocation}
              onChange={(e) =>
                updateSettings({ defaultStorageLocation: e.target.value as StorageLocation })
              }
              className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
            >
              {STORAGE_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-currency"
              className="block text-xs font-semibold text-[#141D16] mb-1.5"
            >
              Currency Display Symbol
            </label>
            <select
              id="settings-currency"
              value={settings.currencySymbol}
              onChange={(e) => updateSettings({ currencySymbol: e.target.value })}
              className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
            >
              <option value="$">$ (USD)</option>
              <option value="₹">₹ (INR)</option>
              <option value="€">€ (EUR)</option>
              <option value="£">£ (GBP)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs pt-2">
          {[
            { key: 'sevenDaysBefore' as const, label: 'Remind 7 days before expiry' },
            { key: 'threeDaysBefore' as const, label: 'Remind 3 days before expiry' },
            { key: 'oneDayBefore' as const, label: 'Remind 1 day before expiry' },
            { key: 'onExpiryDate' as const, label: 'Remind on the expiry date' },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between rounded-lg border border-[#E3E7E1] px-3.5 py-2.5 cursor-pointer"
            >
              <span className="font-medium text-[#141D16]">{item.label}</span>
              <input
                type="checkbox"
                checked={settings.reminderPreferences[item.key]}
                onChange={(e) =>
                  updateSettings({
                    reminderPreferences: {
                      ...settings.reminderPreferences,
                      [item.key]: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-[#14532D]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Firebase Sync Card */}
      <div className="rounded-xl border border-[#E3E7E1] bg-white p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Database className="h-5 w-5 text-[#14532D] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-sm font-bold text-[#141D16]">
              Cloud Sync &amp; Account Connection
            </h2>
            <p className="mt-1 text-xs text-[#4B584E]">
              {user?.isDemoSession
                ? 'Currently running in local Demo Mode. Sign out and sign in with Google or Email to persist groceries in Cloud Firestore.'
                : isFirebaseConfigured && user?.emailVerified
                  ? 'Connected to Firebase Authentication and Cloud Firestore. Your groceries, receipts, and preferences are synced permanently.'
                  : 'Verify your email address to unlock Cloud Firestore persistence.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 shrink-0 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );
};
