import { useEffect } from 'react';
import { supabase } from '../data/supabaseClient';

const inactivity = 30 * 60 * 1000;

export function useRecordMemberVisit(memberId: string | undefined) {
  useEffect(() => {
    if (!memberId) return;
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() - inactivity : undefined;

    async function record() {
      try {
        await supabase.rpc('record_member_visit');
      } catch {
        // A missing activity report must never block the collection.
      }
    }

    function visibilityChanged() {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else {
        if (hiddenAt !== undefined && Date.now() - hiddenAt >= inactivity) void record();
        hiddenAt = undefined;
      }
    }

    if (hiddenAt === undefined) void record();
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => document.removeEventListener('visibilitychange', visibilityChanged);
  }, [memberId]);
}
