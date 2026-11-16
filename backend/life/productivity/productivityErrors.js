export class ProductivityError extends Error {
  constructor(statusCode, code) {
    super(code);
    this.name = 'ProductivityError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const productivityError = (statusCode, code) =>
  new ProductivityError(statusCode, code);

export const mapProductivityError = (error) => {
  if (error instanceof ProductivityError) return error;
  if (error?.name === 'CastError' || error?.name === 'ValidationError' ||
      error instanceof TypeError || error instanceof RangeError) {
    return productivityError(400, 'PRODUCTIVITY_VALIDATION_FAILED');
  }
  return error;
};
