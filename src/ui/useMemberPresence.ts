import { useEffect, useState } from 'react';
import { supabase } from '../data/supabaseClient';

const CHANNEL_NAME = 'app-online-presence';

export function useMemberPresence(userId: string | undefined) {
  useEffect(() => {
    if (!userId || typeof supabase.channel !== 'function') return;
    const channel = supabase.channel(CHANNEL_NAME, {
      config: { presence: { key: userId } },
    });
    let subscribed = false;

    const syncVisibility = () => {
      if (!subscribed) return;
      if (document.visibilityState === 'visible') {
        void channel.track({ user_id: userId, online_at: new Date().toISOString() }).catch(() => {});
      } else {
        void channel.untrack().catch(() => {});
      }
    };

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        subscribed = true;
        syncVisibility();
      }
    });

    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      if (subscribed) void channel.untrack().catch(() => {});
      void supabase.removeChannel(channel);
    };
  }, [userId]);
}

export function useOnlineMembers(enabled: boolean): Set<string> {
  const [online, setOnline] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!enabled || typeof supabase.channel !== 'function') return;
    const channel = supabase.channel(CHANNEL_NAME);

    const update = () => {
      const state = channel.presenceState();
      const ids = new Set<string>();
      for (const key of Object.keys(state)) {
        if (state[key]?.length) ids.add(key);
      }
      setOnline(ids);
    };

    channel
      .on('presence', { event: 'sync' }, update)
      .on('presence', { event: 'join' }, update)
      .on('presence', { event: 'leave' }, update)
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled]);

  return online;
}
