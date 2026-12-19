import { useLayoutEffect, useSyncExternalStore } from 'react';

const privateRoutes = ['#/inicio', '#/coleccion', '#/ranking', '#/admin'];
const readHash = () => location.hash;
function subscribe(sync: () => void) {
  window.addEventListener('hashchange', sync);
  return () => window.removeEventListener('hashchange', sync);
}

// Called on sign-out before the public screens mount.
export function showLogin() {
  history.replaceState(null, '', '#/login');
}

export function useAccessRoute(active: boolean) {
  const hash = useSyncExternalStore(subscribe, readHash, () => '');
  useLayoutEffect(() => {
    // Preserve links to private tabs and Supabase authentication callbacks.
    if (active && !location.hash) history.replaceState(null, '', '#/ingresar');
  }, [active, hash]);

  function navigate(target: '#/login' | '#/ingresar') {
    const destination = privateRoutes.includes(hash) ? hash : history.state?.destination;
    history.pushState({ destination }, '', target);
    window.dispatchEvent(new Event('hashchange'));
  }
  return {
    admin: hash === '#/admin',
    login: hash === '#/login',
    enter: () => navigate('#/login'),
    back: () => navigate('#/ingresar'),
  };
}

export function restoreDestination() {
  const destination = history.state?.destination;
  if (['#/login', '#/ingresar'].includes(location.hash) && privateRoutes.includes(destination)) {
    history.replaceState(null, '', destination);
  }
}
