const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export const assertDateOnly = (value, fieldName = 'date') => {
  const date =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00.000Z`)
      : null;
  if (
    !date ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new TypeError(`${fieldName} must be a valid YYYY-MM-DD date`);
  }
  return value;
};

export const daysBetweenDateOnly = (left, right) => {
  const leftDate = new Date(`${assertDateOnly(left)}T00:00:00.000Z`);
  const rightDate = new Date(`${assertDateOnly(right)}T00:00:00.000Z`);
  return Math.abs(
    (leftDate.getTime() - rightDate.getTime()) / DAY_IN_MILLISECONDS,
  );
};
