import { createClient, type AuthChangeEvent, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { createMockSupabaseClient } from '@/lib/mockSupabase';

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function isValidSupabaseUrl(url: string | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return false;
  if (trimmed.includes('supabase.com/dashboard')) return false;
  try {
    new URL(trimmed);
    return true;
  } catch {
    return false;
  }
}

function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  if (typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; status?: number };
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return true;
  const msg = String(e.message ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed')
  );
}

const hasRealConfig =
  isValidSupabaseUrl(rawUrl) &&
  typeof rawKey === 'string' &&
  rawKey.trim().length > 20;

const mockClient = createMockSupabaseClient();
const realClient = hasRealConfig ? createClient(rawUrl.trim(), rawKey!.trim()) : null;

let usingMock = !realClient;
if (usingMock) {
  console.warn('[CareSync] Supabase env vars not configured — using local demo store.');
}

const authListeners = new Set<(event: AuthChangeEvent, session: Session | null) => void>();

function switchToMock(reason?: string) {
  if (usingMock) return;
  usingMock = true;
  console.warn(`[CareSync] ${reason ?? 'Supabase endpoint unreachable'} — falling back to local demo store.`);
}

if (realClient) {
  realClient.auth.onAuthStateChange((event, session) => {
    if (!usingMock) {
      authListeners.forEach((cb) => cb(event, session));
    }
  });
}

mockClient.auth.onAuthStateChange((event, session) => {
  if (usingMock) {
    authListeners.forEach((cb) => cb(event, session));
  }
});

function getActiveClient(): SupabaseClient {
  return usingMock || !realClient ? mockClient : realClient;
}

async function withFallback<T extends { error?: unknown }>(
  runReal: () => PromiseLike<T>,
  runMock: () => PromiseLike<T>,
): Promise<T> {
  if (usingMock || !realClient) {
    return Promise.resolve(runMock());
  }
  try {
    const res = await Promise.resolve(runReal());
    if (res && isNetworkError(res.error)) {
      switchToMock('Supabase network request failed');
      return Promise.resolve(runMock());
    }
    return res;
  } catch (err) {
    if (isNetworkError(err)) {
      switchToMock('Supabase network request threw');
      return Promise.resolve(runMock());
    }
    throw err;
  }
}

type ChainOp = { method: string; args: unknown[] };

function createDelegatingQueryBuilder(table: string) {
  const ops: ChainOp[] = [];

  function replay(client: SupabaseClient): Promise<{ data: unknown; error: unknown }> {
    let q: unknown = client.from(table);
    for (const op of ops) {
      const target = q as Record<string, (...args: unknown[]) => unknown>;
      q = target[op.method](...op.args);
    }
    return q as Promise<{ data: unknown; error: unknown }>;
  }

  const proxy: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop: string) {
        if (prop === 'then') {
          return (
            onfulfilled?: ((value: { data: unknown; error: unknown }) => unknown) | null,
            onrejected?: ((reason: unknown) => unknown) | null,
          ) => {
            return withFallback(
              () => replay(realClient!),
              () => replay(mockClient),
            ).then(onfulfilled, onrejected);
          };
        }
        return (...args: unknown[]) => {
          ops.push({ method: prop, args });
          return proxy;
        };
      },
    },
  );

  return proxy;
}

const clientProxy = {
  auth: {
    getSession() {
      return withFallback(
        () => realClient!.auth.getSession(),
        () => mockClient.auth.getSession(),
      );
    },
    onAuthStateChange(cb: (event: AuthChangeEvent, session: Session | null) => void) {
      authListeners.add(cb);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(cb);
            },
          },
        },
      };
    },
    signInWithPassword(credentials: { email: string; password: string }) {
      return withFallback(
        () => realClient!.auth.signInWithPassword(credentials),
        () => mockClient.auth.signInWithPassword(credentials),
      );
    },
    signUp(credentials: { email: string; password: string }) {
      return withFallback(
        () => realClient!.auth.signUp(credentials),
        () => mockClient.auth.signUp(credentials),
      );
    },
    signOut() {
      return getActiveClient().auth.signOut();
    },
  },
  from(table: string) {
    return createDelegatingQueryBuilder(table);
  },
  rpc(fn: string, params?: Record<string, unknown>) {
    return withFallback(
      () => realClient!.rpc(fn, params),
      () => mockClient.rpc(fn, params),
    );
  },
};

export const supabase = clientProxy as unknown as SupabaseClient;
