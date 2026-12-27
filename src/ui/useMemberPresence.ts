import { useEffect, useState } from 'react';
import { supabase } from '../data/supabaseClient';

const CHANNEL_NAME = 'app-online-presence';

type PresenceListener = (ids: Set<string>) => void;
type MetricsListener = () => void;

let sharedChannel: ReturnType<typeof supabase.channel> | null = null;
let sharedKey: string | null = null;
let subscribed = false;
let currentOnline = new Set<string>();
const listeners = new Set<PresenceListener>();
const metricsListeners = new Set<MetricsListener>();

export function notifyMetricsChanged() {
  if (!sharedChannel || !subscribed) return;
  try {
    void sharedChannel.send({ type: 'broadcast', event: 'metrics_changed', payload: {} }).catch(() => {});
  } catch {
    // Live admin notification is best-effort.
  }
}

function emitOnline(next: Set<string>) {
  currentOnline = next;
  for (const listener of listeners) listener(next);
}

function readPresenceIds(channel: ReturnType<typeof supabase.channel>): Set<string> {
  const ids = new Set<string>();
  try {
    const state = channel.presenceState();
    for (const key of Object.keys(state)) {
      if (state[key]?.length) ids.add(key);
    }
  } catch {
    // Ignore presence read errors so UI never crashes.
  }
  return ids;
}

function trackCurrentUser(channel: ReturnType<typeof supabase.channel>, userId: string) {
  if (!subscribed) return;
  try {
    if (document.visibilityState === 'visible') {
      void channel.track({ user_id: userId, online_at: new Date().toISOString() }).catch(() => {});
    } else {
      void channel.untrack().catch(() => {});
    }
  } catch {
    // Ignore presence tracking errors.
  }
}

export function useMemberPresence(userId: string | undefined) {
  useEffect(() => {
    if (!userId || typeof supabase.channel !== 'function') return;

    let activeChannel: ReturnType<typeof supabase.channel> | null = null;
    const onVisibilityChange = () => {
      if (activeChannel) trackCurrentUser(activeChannel, userId);
    };

    try {
      if (sharedChannel && sharedKey !== userId) {
        try {
          if (subscribed) void sharedChannel.untrack().catch(() => {});
          void supabase.removeChannel(sharedChannel);
        } catch {
          // Ignore teardown errors.
        }
        sharedChannel = null;
        sharedKey = null;
        subscribed = false;
      }

      if (!sharedChannel) {
        const channel = supabase.channel(CHANNEL_NAME, {
          config: { presence: { key: userId } },
        });
        sharedChannel = channel;
        sharedKey = userId;
        subscribed = false;

        const update = () => emitOnline(readPresenceIds(channel));
        const notifyMetrics = () => {
          for (const listener of metricsListeners) listener();
        };
        channel
          .on('presence', { event: 'sync' }, update)
          .on('presence', { event: 'join' }, update)
          .on('presence', { event: 'leave' }, update)
          .on('broadcast', { event: 'metrics_changed' }, notifyMetrics)
          .subscribe((status) => {
            if (sharedChannel !== channel) return;
            if (status === 'SUBSCRIBED') {
              subscribed = true;
              trackCurrentUser(channel, userId);
              update();
            }
          });
      }

      activeChannel = sharedChannel;
      if (subscribed) trackCurrentUser(activeChannel, userId);
      document.addEventListener('visibilitychange', onVisibilityChange);
    } catch {
      // Realtime presence is optional and must never crash the app.
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      const channel = sharedChannel;
      sharedChannel = null;
      sharedKey = null;
      subscribed = false;
      if (channel) {
        try {
          void channel.untrack().catch(() => {});
          void supabase.removeChannel(channel);
        } catch {
          // Ignore teardown errors.
        }
      }
      emitOnline(new Set());
    };
  }, [userId]);
}

export function useOnlineMembers(enabled: boolean): Set<string> {
  const [online, setOnline] = useState<Set<string>>(() => (enabled ? currentOnline : new Set()));

  useEffect(() => {
    if (!enabled) {
      setOnline(new Set());
      return;
    }
    setOnline(currentOnline);
    const listener: PresenceListener = (ids) => setOnline(new Set(ids));
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [enabled]);

  return online;
}

export function useMetricsUpdates(enabled: boolean, onUpdate: () => void) {
  useEffect(() => {
    if (!enabled) return;
    metricsListeners.add(onUpdate);
    return () => {
      metricsListeners.delete(onUpdate);
    };
  }, [enabled, onUpdate]);
}
