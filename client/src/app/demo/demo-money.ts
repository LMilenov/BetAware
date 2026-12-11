const MAX_COEFFICIENT = (1n << 96n) - 1n;

export function roundRatio(numerator: bigint, denominator: bigint, midpoint: 'even' | 'away'): bigint {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const quotient = magnitude / denominator;
  const remainder = magnitude % denominator;
  const up = remainder * 2n > denominator ||
    (remainder * 2n === denominator && (midpoint === 'away' || quotient % 2n !== 0n));
  return (numerator < 0n ? -1n : 1n) * (quotient + (up ? 1n : 0n));
}

export function formatCents(cents: bigint, grouped = false): string {
  const sign = cents < 0n ? '-' : '';
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  const whole = digits.slice(0, -2);
  return sign + (grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole) + '.' + digits.slice(-2);
}

interface Decimal {
  coefficient: bigint;
  scale: number;
}

function fitDecimal(coefficient: bigint, scale: number): Decimal {
  // Round once at the smallest reduction that fits .NET decimal's scale and 96-bit coefficient.
  for (let drop = Math.max(0, scale - 28); drop <= scale; drop++) {
    const reduced = roundRatio(coefficient, 10n ** BigInt(drop), 'even');
    if (reduced >= -MAX_COEFFICIENT && reduced <= MAX_COEFFICIENT) {
      return { coefficient: reduced, scale: scale - drop };
    }
  }
  throw new RangeError('Investment projection exceeds the supported decimal range.');
}

function asNumber({ coefficient, scale }: Decimal): number {
  return Number(`${coefficient}e-${scale}`);
}

export function compound(principalCents: number, rateHundredths: number, years: number) {
  const principal = BigInt(principalCents);
  let value: Decimal = { coefficient: principal, scale: 2 };
  if (principal !== 0n && rateHundredths !== 0) {
    const factor = BigInt(10_000 + rateHundredths);
    for (let year = 0; year < years; year++) {
      value = fitDecimal(value.coefficient * factor, value.scale + 4);
    }
  }
  const scale = Math.max(value.scale, 2);
  const profit = fitDecimal(
    value.coefficient * 10n ** BigInt(scale - value.scale) - principal * 10n ** BigInt(scale - 2), scale);
  const displayedValue = roundRatio(value.coefficient * 100n, 10n ** BigInt(value.scale), 'away');
  return {
    value: asNumber(value), profit: asNumber(profit),
    displayedValue, displayedProfit: displayedValue - principal,
  };
}
