/**
 * Sends the standard success envelope: { success, data, meta, message }.
 * @param {import('express').Response} res
 * @param {{ data?: unknown, meta?: object, message?: string, status?: number }} [options]
 */
export function sendSuccess(res, { data = null, meta, message, status = 200 } = {}) {
  const body = { success: true, data };
  if (meta !== undefined) body.meta = meta;
  if (message !== undefined) body.message = message;
  return res.status(status).json(body);
}

/**
 * Sends the standard error envelope: { success: false, error: { code, message, details? }, requestId }.
 * @param {import('express').Response} res
 * @param {{ status: number, code: string, message: string, details?: unknown }} error
 */
export function sendError(res, { status, code, message, details }) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return res.status(status).json({ success: false, error, requestId: res.req.id });
}
