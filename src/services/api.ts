let authToken: string | null = null;
let activeAccountId: number | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function setActiveAccountHeader(accountId: number | null) {
  activeAccountId = accountId;
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string = 'API_ERROR', status: number = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (activeAccountId) {
    headers.set('X-Account-Id', String(activeAccountId));
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    let code = 'HTTP_ERROR';
    try {
      const data = await res.json();
      if (data?.error?.message) errMsg = data.error.message;
      if (data?.error?.code) code = data.error.code;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(errMsg, code, res.status);
  }
  return res.json() as Promise<T>;
}
