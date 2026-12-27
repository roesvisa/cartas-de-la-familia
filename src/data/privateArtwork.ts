import type { SupabaseClient } from '@supabase/supabase-js';

const buckets = ['naviweed-cards', 'admin-card-previews'];

export async function signPrivateArtwork(client: SupabaseClient, paths: (string | null | undefined)[]) {
  const result = new Map<string, string>();
  for (const bucket of buckets) {
    const prefix = bucket + '/';
    const keys = [...new Set(paths.flatMap(path => path?.startsWith(prefix) ? [path.slice(prefix.length)] : []))];
    if (!keys.length) continue;
    const { data } = await client.storage.from(bucket).createSignedUrls(keys, 1800);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) result.set(prefix + item.path, item.signedUrl);
    }
  }
  return result;
}
