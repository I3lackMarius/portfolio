export class JournalError extends Error {
  constructor(statusCode, code) {
    super(code);
    this.name = 'JournalError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const journalError = (statusCode, code) =>
  new JournalError(statusCode, code);

export const mapJournalError = (error) => {
  if (error instanceof JournalError) return error;
  if (error?.code === 11000) return journalError(409, 'JOURNAL_CONFLICT');
  if (error?.name === 'CastError' || error?.name === 'ValidationError') {
    return journalError(400, 'JOURNAL_VALIDATION_FAILED');
  }
  if (error instanceof TypeError || error instanceof RangeError) {
    return journalError(400, 'JOURNAL_VALIDATION_FAILED');
  }
  return error;
};
