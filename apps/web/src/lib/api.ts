import type { ApiErrorBody, Me } from '@gj/shared';
import { QueryClient, useQuery } from '@tanstack/react-query';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

export async function api<T = void>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const me = queryClient.getQueryData<Me | null>(['me']);
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: 'same-origin',
      headers: { ...(body !== undefined && !form && { 'content-type': 'application/json' }), ...(me && { 'x-csrf-token': me.csrfToken }) },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, 'network', 'Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.'); }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* vekil sunucunun HTML hata sayfası */ }
  if (res.ok) return data as T;
  const err = (data as ApiErrorBody | null)?.error;
  if (res.status === 401 && me) queryClient.setQueryData(['me'], null);
  throw new ApiError(res.status, err?.code ?? 'error', err ? (res.status >= 500 ? `${err.message} Hata kodu: ${err.requestId.slice(0, 8)}` : err.message) : 'Sunucu şu anda yanıt veremiyor. Biraz sonra tekrar dene.', err?.fields);
}
export const get = <T,>(path: string) => api<T>('GET', path);
export const useMe = () => useQuery({ queryKey: ['me'], queryFn: async () => (await get<{ user: Me | null }>('/auth/me')).user, staleTime: 60_000 });
export const reloadMe = () => queryClient.fetchQuery({ queryKey: ['me'], queryFn: async () => (await get<{ user: Me | null }>('/auth/me')).user, staleTime: 0 });
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Beklenmeyen bir hata oluştu.');
