// supabase.ts — the wish lanterns' data.
//
// Wishes are private: the client can only call the `release_lantern(wish, hue)` RPC (security
// definer) and read `public_lanterns` (id, hue, created_at). There is deliberately NO function
// here that reads the `wishes` table — and RLS has no policy on it, so it couldn't anyway.
//
// With VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY set, it talks to Supabase. Without them it falls
// back to a local store (localStorage) with the same interface, so the page works and the flow can
// be tested; the fallback never stores the wish text either.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface LanternRow { id: number; hue: number; created_at: string }
export interface LanternStore {
  remote: boolean;
  release(wish: string, hue: number): Promise<number>;
  count(): Promise<number>;
  latest(limit: number): Promise<LanternRow[]>;
  since(afterId: number): Promise<LanternRow[]>;
}

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export async function createStore(): Promise<LanternStore> {
  if (URL_ && KEY) {
    const { createClient } = await import('@supabase/supabase-js');
    const sb: SupabaseClient = createClient(URL_, KEY, { auth: { persistSession: false } });
    return {
      remote: true,
      async release(wish, hue) {
        const { data, error } = await sb.rpc('release_lantern', { wish, hue });
        if (error) throw error;
        return data as number;
      },
      async count() {
        const { count, error } = await sb.from('public_lanterns').select('id', { count: 'exact', head: true });
        if (error) throw error;
        return count ?? 0;
      },
      async latest(limit) {
        const { data, error } = await sb.from('public_lanterns').select('id,hue,created_at').order('id', { ascending: false }).limit(limit);
        if (error) throw error;
        return (data ?? []) as LanternRow[];
      },
      async since(afterId) {
        const { data, error } = await sb.from('public_lanterns').select('id,hue,created_at').gt('id', afterId).order('id', { ascending: true }).limit(500);
        if (error) throw error;
        return (data ?? []) as LanternRow[];
      },
    };
  }
  return localStore();
}

/** Same shape, kept in this browser. Stores only id, hue and time — never the wish. */
function localStore(): LanternStore {
  const KEY_ = 'lanternfall:local-lanterns';
  const read = (): LanternRow[] => { try { return JSON.parse(localStorage.getItem(KEY_) || '[]'); } catch { return []; } };
  const write = (rows: LanternRow[]) => localStorage.setItem(KEY_, JSON.stringify(rows.slice(-5000)));
  const fail = new URLSearchParams(location.search).has('failrelease');
  return {
    remote: false,
    async release(wish, hue) {
      await new Promise((r) => setTimeout(r, 450));
      if (fail) throw new Error('simulated failure');
      if (!wish.trim() || wish.length > 140) throw new Error('wish must be 1-140 characters');
      const rows = read();
      const id = (rows[rows.length - 1]?.id ?? 0) + 1;
      rows.push({ id, hue: Math.round(hue) % 360, created_at: new Date().toISOString() });
      write(rows);
      return id;
    },
    async count() { return read().length; },
    async latest(limit) { return read().slice(-limit).reverse(); },
    async since(afterId) { return read().filter((r) => r.id > afterId); },
  };
}
