/**
 * An expected error with a safe message for API clients.
 * Anything that is not an AppError is treated as an unexpected 500.
 */
export class AppError extends Error {
  /**
   * @param {number} statusCode HTTP status code, e.g. 404
   * @param {string} code Machine-readable code, e.g. "NOT_FOUND"
   * @param {string} message Human-readable message that is safe to show
   * @param {unknown} [details] Optional extra info, e.g. validation field errors
   */
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
