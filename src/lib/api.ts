const TOKEN_STORAGE_KEY = 'hujjat_access_token';
const ADMIN_TOKEN_STORAGE_KEY = 'hujjat_admin_token';

let memoryToken: string | null =
  typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;

let memoryAdminToken: string | null =
  typeof window !== 'undefined' ? window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) : null;

export function getAccessToken(): string | null {
  if (!memoryToken && typeof window !== 'undefined') {
    try {
      memoryToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return memoryToken;
}

export function setAdminToken(token: string | null): void {
  memoryAdminToken = token;
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors inside restricted contexts
  }
}

export function setAccessToken(token: string | null): void {
  memoryToken = token;
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors inside restricted contexts
  }
}

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

interface RequestOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return null;
      const payload = (await res.json().catch(() => null)) as
        | { success?: boolean; data?: { accessToken?: string } }
        | null;
      const newToken = payload?.data?.accessToken;
      if (newToken) {
        setAccessToken(newToken);
        return newToken;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const activeToken = getAccessToken();
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }
  if (!memoryAdminToken && typeof window !== 'undefined') {
    try {
      memoryAdminToken = window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (memoryAdminToken && path.startsWith('/api/admin')) {
    headers.set('X-Admin-Token', memoryAdminToken);
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'NETWORK_ERROR',
      'Server bilan bog‘lanib bo‘lmadi. Internet aloqasini tekshiring.',
      0
    );
  }

  if (
    res.status === 401 &&
    !options.skipAuthRefresh &&
    !path.includes('/api/auth/login') &&
    !path.includes('/api/auth/register') &&
    !path.includes('/api/auth/refresh')
  ) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      res = await fetch(path, {
        ...options,
        headers,
        credentials: 'include',
      });
    } else {
      setAccessToken(null);
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson
    ? ((await res.json().catch(() => null)) as {
        success?: boolean;
        data?: T;
        error?: { code?: string; message?: string };
      } | null)
    : null;

  if (!res.ok || payload?.success === false) {
    if (res.status === 404 && !isJson) {
      throw new ApiError(
        'API_UNAVAILABLE',
        'Server API manzili topilmadi (404). Backend server ishga tushganini tekshiring.',
        404
      );
    }
    throw new ApiError(
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.message || `So‘rov bajarilmadi (HTTP ${res.status}).`,
      res.status
    );
  }

  if (!payload || payload.data === undefined) {
    throw new ApiError('INVALID_RESPONSE', 'Serverdan kutilmagan javob keldi.', res.status);
  }

  return payload.data;
}
