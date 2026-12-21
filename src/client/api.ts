import { useSyncExternalStore } from 'react';

/** Where the API lives. Empty when one server hands out both the site and the API. */
export const API: string = import.meta.env.VITE_API_URL ?? '';

export interface Session { token: string; user: { id: number; name: string; role: string } }
const KEY = 'gullycast.session';
const read = (): Session | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
let session = read();
const watchers = new Set<() => void>();

export function setSession(s: Session | null) {
  session = s;
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* private mode: keep it for this visit */ }
  watchers.forEach((w) => w());
}
export const signedIn = () => session !== null;
export const currentSession = () => session;
export const useSession = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => session);

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(session && { authorization: `Bearer ${session.token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your network and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session) setSession(null);
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong. Try again.');
  return data;
}
