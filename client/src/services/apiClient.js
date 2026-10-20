const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const CSRF_COOKIE = 'op_csrf';
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** The full address of an API path, e.g. for a download link: "/api/v1/tasks/4/attachments/9/download". */
export const apiUrl = (path) => `${API_BASE_URL}${path}`;

/** Fired on window when the API says the session is gone (401), so the app can show the sign-in page. */
export const UNAUTHORIZED_EVENT = 'olivepulse:unauthorized';

/** Error thrown for any failed API call. `status` is 0 when the server could not be reached. */
export class ApiError extends Error {
  constructor({ status, code, message, details, requestId }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  /** Field errors from a VALIDATION_ERROR as { fieldName: message } (first message per field). */
  get fieldErrors() {
    const errors = {};
    for (const { field, message } of this.details ?? []) {
      if (field && !errors[field]) errors[field] = message;
    }
    return errors;
  }
}

function readCookie(name) {
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

let csrfRequest = null;

/** Returns the CSRF token from its cookie, asking the API for a new one when there is none. */
async function getCsrfToken({ refresh = false } = {}) {
  const existing = refresh ? null : readCookie(CSRF_COOKIE);
  if (existing) return existing;

  csrfRequest ??= fetch(`${API_BASE_URL}/auth/csrf`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
    .then((response) => response.json())
    .then((body) => body.data.csrfToken)
    .finally(() => {
      csrfRequest = null;
    });
  return csrfRequest;
}

/**
 * Calls the OlivePulse API and returns the parsed success envelope { success, data, meta, message }.
 * Adds the CSRF header to state-changing requests. Throws ApiError for error envelopes,
 * unreachable servers and non-JSON responses.
 * @param {string} path e.g. "/auth/me"
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal, headers?: Record<string, string> }} [options]
 *   body: a value sent as JSON, or a FormData (file uploads).
 */
export async function apiRequest(path, { method = 'GET', body, signal, headers: extraHeaders } = {}, isRetry = false) {
  const headers = { Accept: 'application/json', ...extraHeaders };
  // A file upload (FormData) sets its own Content-Type with the boundary; everything else is JSON.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (UNSAFE_METHODS.has(method)) headers['X-CSRF-Token'] = await getCsrfToken({ refresh: isRetry });

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined || isForm ? body : JSON.stringify(body),
      credentials: 'include',
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Could not reach the server.' });
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  // No OlivePulse envelope means something else answered, e.g. the dev proxy when the API is stopped.
  if (!payload || typeof payload.success !== 'boolean') {
    throw new ApiError({ status: 0, code: 'API_UNREACHABLE', message: 'The API server is not responding.' });
  }

  if (!payload.success) {
    const error = new ApiError({
      status: response.status,
      code: payload.error?.code ?? 'UNKNOWN_ERROR',
      message: payload.error?.message ?? 'Request failed.',
      details: payload.error?.details,
      requestId: payload.requestId,
    });

    // The CSRF token may have expired: get a fresh one and try once more.
    if (error.code === 'CSRF_INVALID' && !isRetry) {
      return apiRequest(path, { method, body, signal, headers: extraHeaders }, true);
    }
    if (error.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw error;
  }

  return payload;
}

/**
 * Downloads a file from the API (e.g. a CSV report) with the session cookie. Errors come back as the normal
 * JSON envelope and are thrown as ApiError, so the page can show "narrow the filters" instead of saving a
 * broken file. The file name comes from the server.
 * @param {string} path e.g. "/reports/employees?period=this_month&format=csv"
 */
export async function downloadFile(path) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { credentials: 'include' });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Could not reach the server.' });
  }
  if (response.headers.get('content-type')?.includes('application/json')) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError({
      status: response.status,
      code: payload?.error?.code ?? 'UNKNOWN_ERROR',
      message: payload?.error?.message ?? 'The download failed.',
      requestId: payload?.requestId,
    });
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'download';
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return name;
}
