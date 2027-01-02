import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ExternalLink,
  FileText,
  LayoutTemplate,
  LogIn,
  LogOut,
  Settings,
  Share2,
  Users,
} from 'lucide-react';
import { AppLink, type AppRoute } from '../../lib/router';

export interface AppShellProps {
  route: AppRoute;
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  showBrowserSignInFallback: boolean;
  onDismissAuthBanner: () => void;
  onSignIn: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
  toast: string | null;
  children: ReactNode;
}

interface NavDestination {
  id: 'hub' | 'templates' | 'shares' | 'community' | 'settings';
  label: string;
  to: string;
  icon: typeof FileText;
  isActive: (route: AppRoute) => boolean;
}

const WORKSPACE_LINKS: NavDestination[] = [
  {
    id: 'hub',
    label: 'Resumes',
    to: '/',
    icon: FileText,
    isActive: (r) => r.name === 'hub',
  },
  {
    id: 'templates',
    label: 'Templates',
    to: '/templates',
    icon: LayoutTemplate,
    isActive: (r) => r.name === 'templates' || r.name === 'template-studio',
  },
  {
    id: 'shares',
    label: 'Shares',
    to: '/shares',
    icon: Share2,
    isActive: (r) => r.name === 'shares',
  },
  {
    id: 'community',
    label: 'Community',
    to: '/community',
    icon: Users,
    isActive: (r) => r.name === 'community',
  },
];

const MOBILE_LINKS: NavDestination[] = [
  ...WORKSPACE_LINKS,
  {
    id: 'settings',
    label: 'Settings',
    to: '/settings/ai',
    icon: Settings,
    isActive: (r) => r.name === 'settings',
  },
];

export function AppShell({
  route,
  user,
  authLoading,
  authError,
  showBrowserSignInFallback,
  onDismissAuthBanner,
  onSignIn,
  onSignOut,
  toast,
  children,
}: AppShellProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';
  const isSettingsActive = route.name === 'settings';

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
      {/* Visually hidden until focused skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-[#3730A3] focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Single-row 56px Global Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Editorial Wordmark */}
          <div className="flex items-center gap-6 min-w-0">
            <AppLink
              to="/"
              className="inline-flex items-center gap-2.5 shrink-0 rounded-md py-1"
            >
              <span className="w-7 h-7 rounded-md bg-stone-900 text-stone-50 flex items-center justify-center font-editorial font-semibold text-base tracking-tight">
                V
              </span>
              <span className="font-editorial text-[18px] font-semibold tracking-tight text-stone-900">
                VibeFolio
              </span>
            </AppLink>

            {/* Center-Left: 4 Workspace Destinations */}
            <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
              {WORKSPACE_LINKS.map((item) => {
                const active = item.isActive(route);
                return (
                  <AppLink
                    key={item.id}
                    to={item.to}
                    active={active}
                    className={`relative inline-flex items-center h-8 px-3 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-stone-100 text-stone-900'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/70'
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-3 -bottom-[13px] h-[2px] rounded-full bg-[#3730A3]"
                      />
                    )}
                  </AppLink>
                );
              })}
            </nav>
          </div>

          {/* Right: 5th Destination (Settings) + Account / Sign In */}
          <div className="flex items-center gap-2 shrink-0">
            <AppLink
              to="/settings/ai"
              active={isSettingsActive}
              className={`hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                isSettingsActive
                  ? 'bg-indigo-50 text-[#3730A3] border border-indigo-200'
                  : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/70'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Settings</span>
            </AppLink>

            <div className="hidden md:block h-4 w-px bg-stone-200" aria-hidden="true" />

            {authLoading ? (
              <span className="text-xs text-stone-500 px-2">Loading…</span>
            ) : user ? (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="inline-flex items-center gap-2 h-8 pl-1 pr-2 rounded-full border border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50 transition-colors"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      className="w-6 h-6 rounded-full object-cover border border-stone-200"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-indigo-50 text-[#3730A3] flex items-center justify-center text-xs font-semibold">
                      {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline max-w-[120px] truncate text-xs font-medium text-stone-700">
                    {user.displayName?.split(' ')[0] || user.email}
                  </span>
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 rounded-xl border border-stone-200 bg-white shadow-xl py-1.5 z-50"
                  >
                    <div className="px-3.5 py-2.5 border-b border-stone-100">
                      <p className="text-xs font-semibold text-stone-900 truncate">
                        {user.displayName || 'VibeFolio Member'}
                      </p>
                      {user.email && (
                        <p className="text-xs text-stone-500 truncate mt-0.5">{user.email}</p>
                      )}
                      <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        <Check className="w-3 h-3" />
                        <span>Saved to your account</span>
                      </p>
                    </div>
                    <div className="py-1">
                      <AppLink
                        to="/settings/ai"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                      >
                        <Settings className="w-3.5 h-3.5 text-stone-500" />
                        <span>Settings &amp; API</span>
                      </AppLink>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          void onSignOut();
                        }}
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 hover:text-stone-900 text-left"
                      >
                        <LogOut className="w-3.5 h-3.5 text-stone-500" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-[13px] font-medium border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 hover:border-stone-400 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 text-stone-600" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Auth Error / Embedded Browser Fallback Banner */}
      {(authError || showBrowserSignInFallback) && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {authError || 'Google Sign-In popups may be restricted inside embedded previews.'}
          </span>
          <div className="flex items-center gap-3">
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline text-amber-950"
            >
              <span>Open in Browser to Sign In</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={onDismissAuthBanner}
              className="text-amber-800 hover:text-amber-950 font-medium"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Single Scroll Owner Main Landmark */}
      <main id="main-content" className="flex-1 pb-16 md:pb-0">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur"
      >
        <div className="grid grid-cols-5">
          {MOBILE_LINKS.map((item) => {
            const Icon = item.icon;
            const active = item.isActive(route);
            return (
              <AppLink
                key={item.id}
                to={item.to}
                active={active}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-12 py-1.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#3730A3]' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </AppLink>
            );
          })}
        </div>
      </nav>

      {/* Polite Status Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-5 right-4 z-50 flex items-center gap-2 bg-stone-900 text-stone-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium border border-stone-700 vf-animate-fade"
        >
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
