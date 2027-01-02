import { createElement, useCallback, useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

export type SharesSubRoute = 'links' | 'visibility' | 'circles';
export type SettingsSection = 'ai' | 'integrations' | 'api';

export type AppRoute =
  | { name: 'hub' }
  | { name: 'editor'; branchId?: string }
  | { name: 'templates' }
  | { name: 'template-studio'; templateId?: string }
  | { name: 'shares'; subRoute: SharesSubRoute }
  | { name: 'community' }
  | { name: 'settings'; section: SettingsSection }
  | { name: 'share-viewer'; shareId: string };

const NAVIGATE_EVENT = 'vf:navigate';

/**
 * Normalize a pathname: ensure leading slash and strip trailing slash (except `/`).
 */
export function normalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split(/[?#]/)[0] ?? '/';
  let path = withoutQuery.trim() || '/';
  if (!path.startsWith('/')) path = '/' + path;
  if (path.length > 1 && path.endsWith('/')) {
    path = path.replace(/\/+$/, '');
  }
  return path || '/';
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Parse a pathname into a strictly typed AppRoute.
 * Returns `{ route, isKnown }` so callers can normalize unknown paths via replaceState.
 */
export function parseRouteWithStatus(rawPathname: string): { route: AppRoute; isKnown: boolean } {
  const path = normalizePath(rawPathname);

  if (path === '/' || path === '/resumes') {
    return { route: { name: 'hub' }, isKnown: true };
  }

  if (path === '/editor') {
    return { route: { name: 'editor' }, isKnown: true };
  }

  const editorMatch = path.match(/^\/editor\/([^/]+)$/);
  if (editorMatch?.[1]) {
    return { route: { name: 'editor', branchId: safeDecode(editorMatch[1]) }, isKnown: true };
  }

  if (path === '/templates') {
    return { route: { name: 'templates' }, isKnown: true };
  }

  if (path === '/templates/studio') {
    return { route: { name: 'template-studio' }, isKnown: true };
  }

  const studioMatch = path.match(/^\/templates\/studio\/([^/]+)$/);
  if (studioMatch?.[1]) {
    return {
      route: { name: 'template-studio', templateId: safeDecode(studioMatch[1]) },
      isKnown: true,
    };
  }

  if (path === '/shares' || path === '/shares/links') {
    return { route: { name: 'shares', subRoute: 'links' }, isKnown: true };
  }
  if (path === '/shares/visibility') {
    return { route: { name: 'shares', subRoute: 'visibility' }, isKnown: true };
  }
  if (path === '/shares/circles') {
    return { route: { name: 'shares', subRoute: 'circles' }, isKnown: true };
  }

  if (path === '/community') {
    return { route: { name: 'community' }, isKnown: true };
  }

  if (path === '/settings' || path === '/settings/ai') {
    return { route: { name: 'settings', section: 'ai' }, isKnown: true };
  }
  if (path === '/settings/integrations') {
    return { route: { name: 'settings', section: 'integrations' }, isKnown: true };
  }
  if (path === '/settings/api') {
    return { route: { name: 'settings', section: 'api' }, isKnown: true };
  }

  const shareMatch = path.match(/^\/s\/([a-zA-Z0-9._-]+)$/);
  if (shareMatch?.[1]) {
    return { route: { name: 'share-viewer', shareId: shareMatch[1] }, isKnown: true };
  }

  return { route: { name: 'hub' }, isKnown: false };
}

export function parseRoute(pathname: string): AppRoute {
  return parseRouteWithStatus(pathname).route;
}

export function navigateTo(to: string, options?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  const target = normalizePath(to);
  const current = normalizePath(window.location.pathname);
  if (target !== current) {
    if (options?.replace) {
      window.history.replaceState({}, '', target);
    } else {
      window.history.pushState({}, '', target);
    }
  } else if (options?.replace && window.location.pathname !== target) {
    window.history.replaceState({}, '', target);
  }
  window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: { path: target } }));
}

export interface RouterState {
  pathname: string;
  route: AppRoute;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

export function useRouter(): RouterState {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);

  const parsed = parseRouteWithStatus(pathname);

  // Gracefully normalize unrecognized routes back to `/` via replaceState
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!parsed.isKnown && !pathname.startsWith('/api/')) {
      window.history.replaceState({}, '', '/');
      setPathname('/');
    }
  }, [parsed.isKnown, pathname]);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    navigateTo(to, options);
  }, []);

  return {
    pathname,
    route: parsed.route,
    navigate,
  };
}

export interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  replace?: boolean;
  active?: boolean;
}

/**
 * Native `<a>` SPA link that intercepts plain left-clicks via History API while preserving
 * Cmd/Ctrl/Shift/middle-click new-tab behavior and `aria-current="page"`.
 */
export function AppLink({
  to,
  replace,
  active,
  onClick,
  target,
  ...rest
}: AppLinkProps) {
  const href = normalizePath(to);

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (target && target !== '_self')
    ) {
      return;
    }
    event.preventDefault();
    navigateTo(href, { replace });
  };

  return createElement('a', {
    ...rest,
    href,
    target,
    'aria-current': active ? 'page' : rest['aria-current'],
    onClick: handleClick,
  });
}
