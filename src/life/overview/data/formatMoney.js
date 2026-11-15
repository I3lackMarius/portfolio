export const formatMoney = (money, locale = "it-IT") => {
  if (!money || typeof money !== "object" || Array.isArray(money)) {
    throw new TypeError("Money must be an object");
  }

  const { amountMinor, currency } = money;
  if (!Number.isSafeInteger(amountMinor)) {
    throw new TypeError("Money amountMinor must be a safe integer");
  }
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("Money currency must be an uppercase three-letter code");
  }
  if (typeof locale !== "string") {
    throw new TypeError("Money locale must be a string");
  }

  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  });
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits;

  return formatter.format(amountMinor / 10 ** fractionDigits);
};
