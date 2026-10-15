const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/** Error thrown for any failed API call. `status` is 0 when the server could not be reached. */
export class ApiError extends Error {
  constructor({ status, code, message, requestId }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/**
 * Calls the OlivePulse API and returns the parsed success envelope { success, data, meta, message }.
 * Throws ApiError for error envelopes, unreachable servers and non-JSON responses.
 * @param {string} path e.g. "/ready"
 * @param {RequestInit} [options]
 */
export async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      credentials: 'include',
      ...options,
      headers: { Accept: 'application/json', ...options.headers },
    });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Could not reach the server' });
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await response.json().catch(() => null) : null;

  // No OlivePulse envelope means something else answered, e.g. the dev proxy when the API is stopped.
  if (!body || typeof body.success !== 'boolean') {
    throw new ApiError({ status: 0, code: 'API_UNREACHABLE', message: 'The API server is not responding' });
  }

  if (!body.success) {
    throw new ApiError({
      status: response.status,
      code: body.error?.code ?? 'UNKNOWN_ERROR',
      message: body.error?.message ?? 'Request failed',
      requestId: body.requestId,
    });
  }

  return body;
}
