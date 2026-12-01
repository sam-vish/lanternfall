// serve.ts — start (or reuse) a Vite dev server for the scripts. Returns its base URL.
import { createServer, type ViteDevServer } from 'vite';

export async function serve(): Promise<{ url: string; close: () => Promise<void> }> {
  const reuse = process.env.LF_URL;
  if (reuse) return { url: reuse.replace(/\/$/, ''), close: async () => {} };
  try {
    const r = await fetch('http://localhost:5173/', { signal: AbortSignal.timeout(800) });
    if (r.ok) return { url: 'http://localhost:5173', close: async () => {} };
  } catch {}
  const server: ViteDevServer = await createServer({ server: { port: 5174, strictPort: false }, logLevel: 'warn' });
  await server.listen();
  const url = (server.resolvedUrls?.local[0] ?? 'http://localhost:5174/').replace(/\/$/, '');
  return { url, close: () => server.close() };
}
