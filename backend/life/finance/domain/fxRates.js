import { getMinorUnitDigits } from './money.js';

export const FX_RATE_SCALE = 100_000_000n;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export class FinanceFxError extends Error {
  constructor(code) {
    super(code);
    this.name = 'FinanceFxError';
    this.code = code;
  }
}

export const parseFxRate = (value) => {
  if (typeof value !== 'string' || value.length > 32) {
    throw new FinanceFxError('FINANCE_FX_RATE_INVALID');
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,8}))?$/.exec(value.trim());
  if (!match) throw new FinanceFxError('FINANCE_FX_RATE_INVALID');
  const [, whole, fraction = ''] = match;
  const scaled =
    BigInt(whole) * FX_RATE_SCALE +
    BigInt(fraction.padEnd(8, '0') || '0');
  if (scaled <= 0n || scaled > MAX_SAFE_BIGINT) {
    throw new FinanceFxError('FINANCE_FX_RATE_INVALID');
  }
  return Number(scaled);
};

export const formatFxRate = (rateScaled) => {
  if (!Number.isSafeInteger(rateScaled) || rateScaled <= 0) {
    throw new FinanceFxError('FINANCE_FX_RATE_INVALID');
  }
  const scaled = BigInt(rateScaled);
  const whole = scaled / FX_RATE_SCALE;
  const fraction = (scaled % FX_RATE_SCALE)
    .toString()
    .padStart(8, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
};

const roundedDivision = (numerator, denominator) => {
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator < 0n ? -numerator : numerator;
  const rounded = (absolute + denominator / 2n) / denominator;
  const result = sign * rounded;
  if (result > MAX_SAFE_BIGINT || result < -MAX_SAFE_BIGINT) {
    throw new FinanceFxError('FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(result);
};

export const convertMinorUnits = (
  amountMinor,
  fromCurrency,
  toCurrency,
  rateScaled,
  { inverse = false } = {},
) => {
  if (
    !Number.isSafeInteger(amountMinor) ||
    !Number.isSafeInteger(rateScaled) ||
    rateScaled <= 0
  ) {
    throw new FinanceFxError('FINANCE_FX_RATE_INVALID');
  }
  if (fromCurrency === toCurrency) return amountMinor;
  const fromScale = 10n ** BigInt(getMinorUnitDigits(fromCurrency));
  const toScale = 10n ** BigInt(getMinorUnitDigits(toCurrency));
  const amount = BigInt(amountMinor);
  const rate = BigInt(rateScaled);
  return inverse
    ? roundedDivision(
        amount * FX_RATE_SCALE * toScale,
        fromScale * rate,
      )
    : roundedDivision(
        amount * rate * toScale,
        fromScale * FX_RATE_SCALE,
      );
};
