import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';

/**
 * One axios instance, three kinds of credential.
 *
 * `Authorization: Bearer` — an author's account JWT. Optional: you never need
 *   an account to build or take a test.
 * `X-Test-Token` — proves you know a test's password. Scoped to one test.
 * `X-Attempt-Token` — identifies one test taker's attempt in progress.
 *
 * The last two are attached per request by the callers that have them, because
 * which test or attempt you mean is request-specific. Only the JWT is global.
 *
 * The refresh-on-401 retry deliberately applies only to the JWT. The builder
 * answers 401 when a test token is missing or stale, and trying to refresh an
 * author session in response would both fail and bounce the user to /login —
 * when what they actually need is the test's password prompt.
 */

const API_BASE = `${(import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')}/api/v1/`;

export const ACCESS_TOKEN_KEY = 'tm_access_token';
export const REFRESH_TOKEN_KEY = 'tm_refresh_token';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  if (token && config.headers && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Single-flight refresh, so a burst of parallel requests hitting an expired
// token produces one refresh call rather than one per request.
let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const refresh = localStorage.getItem(REFRESH_TOKEN_KEY);
  if (!refresh) throw new Error('No refresh token');
  try {
    const { data } = await axios.post<{ access: string; refresh?: string }>(
      `${API_BASE}auth/refresh/`,
      { refresh },
    );
    localStorage.setItem(ACCESS_TOKEN_KEY, data.access);
    if (data.refresh) localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh);
    return data.access;
  } catch (error) {
    // Refresh tokens are single-use. If another tab used this one first, it
    // has stored the new pair already: use that instead of signing out.
    const current = localStorage.getItem(REFRESH_TOKEN_KEY);
    const access = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (current && current !== refresh && access) return access;
    throw error;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as
      (AxiosRequestConfig & { _retry?: boolean }) | undefined;

    const usedTestScopedAuth = Boolean(
      original?.headers?.['X-Test-Token'] || original?.headers?.['X-Attempt-Token'],
    );
    const hasRefreshToken = Boolean(localStorage.getItem(REFRESH_TOKEN_KEY));

    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !usedTestScopedAuth &&
      hasRefreshToken
    ) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null;
          });
        }
        const fresh = await refreshPromise;
        if (original.headers) original.headers.Authorization = `Bearer ${fresh}`;
        return api(original);
      } catch (refreshError) {
        // The sign-in has truly ended: start again at the sign-in page rather
        // than showing the server's "Token is blacklisted".
        clearSession();
        if (!window.location.pathname.startsWith('/login')) {
          const next = encodeURIComponent(window.location.pathname + window.location.search);
          window.location.assign(`/login?next=${next}`);
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);

export function saveSession(tokens: { access: string; refresh: string }) {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access);
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh);
}

export function clearSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function hasSession() {
  return Boolean(localStorage.getItem(ACCESS_TOKEN_KEY));
}

/** Header bag proving admin rights over one test. */
export function testAuth(adminToken: string | null) {
  return adminToken ? { 'X-Test-Token': adminToken } : {};
}

/** Header bag identifying one in-progress attempt. */
export function attemptAuth(attemptToken: string | null) {
  return attemptToken ? { 'X-Attempt-Token': attemptToken } : {};
}

/**
 * The human-readable part of a DRF error.
 *
 * DRF returns errors in several shapes — `{detail}`, `{field: [msg]}`, or a
 * bare string — and every form in this app needs to show something. Falling
 * back to a generic line is better than rendering "[object Object]".
 */
/**
 * The row-by-row complaints from a rejected import.
 *
 * The import endpoint answers with `errors: [...]` naming the spreadsheet rows
 * that need fixing. `errorMessage` would flatten that to the first line, which
 * is the one thing an author editing forty rows does not want.
 */
export function rowErrors(error: unknown): string[] {
  if (!axios.isAxiosError(error)) return [];
  const data = error.response?.data as Record<string, unknown> | undefined;
  const errors = data?.errors;
  if (!Array.isArray(errors)) return [];
  return errors.filter((entry): entry is string => typeof entry === 'string');
}

export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (!axios.isAxiosError(error)) return fallback;
  const data = error.response?.data as unknown;

  if (error.response?.status === 401) {
    const code = (data as { code?: unknown } | undefined)?.code;
    if (code === 'token_not_valid' || /blacklist/i.test(JSON.stringify(data ?? ''))) {
      return 'Your sign-in has expired. Please sign in again.';
    }
  }
  if (typeof data === 'string' && data.trim()) return data;
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    if (typeof record.detail === 'string') return record.detail;
    for (const value of Object.values(record)) {
      if (typeof value === 'string') return value;
      if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
    }
  }
  if (error.code === 'ERR_NETWORK') return 'Cannot reach the server.';
  return fallback;
}

/** Field-level errors, for forms that mark individual inputs. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error)) return {};
  const data = error.response?.data;
  if (!data || typeof data !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value === 'string') out[key] = value;
    else if (Array.isArray(value) && typeof value[0] === 'string') out[key] = value[0];
  }
  return out;
}

export default api;
