import type { SupabaseClient } from '@supabase/supabase-js';

const bucket = 'naviweed-cards';
const prefix = bucket + '/';

export async function signPrivateArtwork(client: SupabaseClient, paths: (string | null | undefined)[]) {
  const keys = [...new Set(paths.flatMap(path => path?.startsWith(prefix) ? [path.slice(prefix.length)] : []))];
  const result = new Map<string, string>();
  if (!keys.length) return result;
  const { data } = await client.storage.from(bucket).createSignedUrls(keys, 1800);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) result.set(prefix + item.path, item.signedUrl);
  }
  return result;
}
