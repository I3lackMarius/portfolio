export class HealthError extends Error {
  constructor(statusCode, code) {
    super(code);
    this.name = 'HealthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const healthError = (statusCode, code) => new HealthError(statusCode, code);

export const mapHealthError = (error) => {
  if (error instanceof HealthError || error?.name === 'JournalError') return error;
  if (error?.name === 'CastError' || error?.name === 'ValidationError' ||
      error instanceof TypeError || error instanceof RangeError) {
    return healthError(400, 'HEALTH_VALIDATION_FAILED');
  }
  return error;
};
