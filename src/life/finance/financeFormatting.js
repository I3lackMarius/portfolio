export const formatFinanceMoney = (amountMinor, currency, locale = "it-IT") => {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new TypeError("Finance amounts must be safe integer minor units");
  }
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("Finance currency must be an uppercase ISO code");
  }

  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits;
  const absolute = BigInt(amountMinor < 0 ? -amountMinor : amountMinor);
  const scale = 10n ** BigInt(digits);
  const whole = absolute / scale;
  const fraction = absolute % scale;
  const decimal =
    digits === 0
      ? whole.toString()
      : `${whole}.${fraction.toString().padStart(digits, "0")}`;
  const signedDecimal = amountMinor < 0 ? `-${decimal}` : decimal;

  return formatter.format(signedDecimal);
};

export const financeMinorToDecimalInput = (amountMinor, currency) => {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new TypeError("Finance amounts must be safe integer minor units");
  }
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("Finance currency must be an uppercase ISO code");
  }
  const digits = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
  const absolute = BigInt(amountMinor < 0 ? -amountMinor : amountMinor);
  const scale = 10n ** BigInt(digits);
  const whole = absolute / scale;
  if (digits === 0) {
    return `${amountMinor < 0 ? "-" : ""}${whole}`;
  }
  const fraction = (absolute % scale).toString().padStart(digits, "0");
  return `${amountMinor < 0 ? "-" : ""}${whole}.${fraction}`;
};

export const getFinanceDateKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

export const formatFinanceDate = (dateKey, locale = "it-IT") => {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new TypeError("Finance dates must use YYYY-MM-DD format");
  }
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateKey
  ) {
    throw new TypeError("Finance date is not a valid calendar date");
  }
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
};
