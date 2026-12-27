import { useEffect } from 'react';
import { supabase } from '../data/supabaseClient';

function detectPlatform(): string {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  if (/iPhone/i.test(ua)) return 'iPhone (iOS)';
  if (/iPad/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'iPad (iPadOS)';
  if (/iPod/i.test(ua)) return 'iPod (iOS)';
  if (/Android/i.test(ua)) return 'Android';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Desconocido';
}

function detectPwaInstalled(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const displayStandalone = typeof window.matchMedia === 'function'
    && window.matchMedia('(display-mode: standalone)').matches;
  return iosStandalone || displayStandalone;
}

export function useRecordMemberDevice(memberId: string | undefined) {
  useEffect(() => {
    if (!memberId) return;
    const devicePlatform = detectPlatform();
    const pwaInstalled = detectPwaInstalled();

    void (async () => {
      try {
        await supabase.rpc('record_member_device', {
          device_platform: devicePlatform,
          pwa_installed: pwaInstalled,
        });
      } catch {
        // Device reporting is optional and must never block the app.
      }
    })();
  }, [memberId]);
}
