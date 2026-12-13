import { useEffect, useState } from 'react';

const NAVIGATE_EVENT = 'fortoken:navigate';

export function navigate(to: string) {
  if (window.location.pathname + window.location.search === to) return;
  window.history.pushState({}, '', to);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

/** Minimal history router: returns pathname + search. */
export function useLocation() {
  const [location, setLocation] = useState(
    () => `${window.location.pathname}${window.location.search}`,
  );

  useEffect(() => {
    const sync = () => setLocation(`${window.location.pathname}${window.location.search}`);
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);

  return location;
}

export function parseLocation(location: string) {
  const [pathname, search = ''] = location.split('?');
  const params = new URLSearchParams(search);
  const segments = pathname.split('/').filter(Boolean);
  return { pathname, segments, params };
}
