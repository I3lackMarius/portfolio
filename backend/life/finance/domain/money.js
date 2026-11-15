const supportedCurrencies = new Set(Intl.supportedValuesOf('currency'));
const MAX_SAFE_MINOR_UNITS = BigInt(Number.MAX_SAFE_INTEGER);

export const assertCurrencyCode = (currency) => {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError('Currency must be an uppercase three-letter code');
  }
  if (!supportedCurrencies.has(currency)) {
    throw new RangeError(`Unsupported currency code: ${currency}`);
  }
  return currency;
};

export const getMinorUnitDigits = (currency) => {
  assertCurrencyCode(currency);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).resolvedOptions().maximumFractionDigits;
};

export const assertMoney = (money) => {
  if (!money || typeof money !== 'object' || Array.isArray(money)) {
    throw new TypeError('Money must be an object');
  }
  if (!Number.isSafeInteger(money.amountMinor)) {
    throw new TypeError('Money amountMinor must be a safe integer');
  }

  assertCurrencyCode(money.currency);
  return { amountMinor: money.amountMinor, currency: money.currency };
};

export const parseDecimalMoney = (decimal, currency) => {
  assertCurrencyCode(currency);
  if (typeof decimal !== 'string') {
    throw new TypeError('Money input must be a decimal string');
  }

  const input = decimal.trim();
  if (input.length === 0 || input.length > 64) {
    throw new TypeError('Money input must contain between 1 and 64 characters');
  }

  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(input);
  if (!match) {
    throw new TypeError('Money input must use an unambiguous decimal format');
  }

  const [, sign, whole, fraction = ''] = match;
  const digits = getMinorUnitDigits(currency);
  const excessFraction = fraction.slice(digits);
  if (/[1-9]/.test(excessFraction)) {
    throw new RangeError(
      `${currency} supports at most ${digits} fractional digits`,
    );
  }

  const scaledFraction = fraction.slice(0, digits).padEnd(digits, '0');
  const scale = 10n ** BigInt(digits);
  const absoluteAmount =
    BigInt(whole) * scale +
    (scaledFraction.length ? BigInt(scaledFraction) : 0n);
  const signedAmount = sign === '-' ? -absoluteAmount : absoluteAmount;

  if (signedAmount > MAX_SAFE_MINOR_UNITS || signedAmount < -MAX_SAFE_MINOR_UNITS) {
    throw new RangeError('Money amount exceeds the safe integer range');
  }

  return { amountMinor: Number(signedAmount), currency };
};

export const addMoney = (leftValue, rightValue) => {
  const left = assertMoney(leftValue);
  const right = assertMoney(rightValue);
  if (left.currency !== right.currency) {
    throw new RangeError('Cannot add amounts in different currencies');
  }

  const amountMinor = left.amountMinor + right.amountMinor;
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError('Money sum exceeds the safe integer range');
  }
  return { amountMinor, currency: left.currency };
};

export const sumMoney = (values, currency) => {
  assertCurrencyCode(currency);
  if (!Array.isArray(values)) {
    throw new TypeError('Money values must be an array');
  }

  return values.reduce((total, value) => {
    const money = assertMoney(value);
    if (money.currency !== currency) {
      throw new RangeError('Cannot sum amounts in different currencies');
    }
    return addMoney(total, money);
  }, { amountMinor: 0, currency });
};

export const moneyFromDirection = (amountMinor, currency, direction) => {
  assertCurrencyCode(currency);
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new TypeError('Directional amount must be a non-negative safe integer');
  }
  if (!['increase', 'decrease'].includes(direction)) {
    throw new TypeError('Direction must be increase or decrease');
  }
  return {
    amountMinor:
      amountMinor === 0
        ? 0
        : direction === 'decrease'
          ? -amountMinor
          : amountMinor,
    currency,
  };
};

export const directionFromMoney = (moneyValue) => {
  const money = assertMoney(moneyValue);
  if (money.amountMinor === 0) return 'zero';
  return money.amountMinor > 0 ? 'increase' : 'decrease';
};

export const moneyToDecimalString = (moneyValue) => {
  const money = assertMoney(moneyValue);
  const digits = getMinorUnitDigits(money.currency);
  const signed = BigInt(money.amountMinor);
  const absolute = signed < 0n ? -signed : signed;
  const scale = 10n ** BigInt(digits);
  const whole = absolute / scale;
  const fraction = absolute % scale;
  const sign = signed < 0n ? '-' : '';

  if (digits === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${fraction.toString().padStart(digits, '0')}`;
};

export const formatMoney = (moneyValue, locale = 'en-GB') => {
  const money = assertMoney(moneyValue);
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: money.currency,
  });
  return formatter.format(moneyToDecimalString(money));
};
