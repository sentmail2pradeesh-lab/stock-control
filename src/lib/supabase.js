let clientPromise = null;
let cachedClient = null;

export function isSupabaseConfigured() {
  if (import.meta.env?.MODE === 'test') return false;
  return Boolean(import.meta.env?.VITE_SUPABASE_URL && import.meta.env?.VITE_SUPABASE_ANON_KEY);
}

/** Shared singleton client so Auth and SupabaseStore share the same session/JWT. */
export async function getSupabaseClient() {
  if (cachedClient) return cachedClient;
  if (!isSupabaseConfigured()) return null;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => {
      cachedClient = createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        }
      );
      return cachedClient;
    });
  }
  return clientPromise;
}

export async function signOutSupabase() {
  const client = await getSupabaseClient();
  if (client) await client.auth.signOut();
}
