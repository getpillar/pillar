/**
 * Arbitrary-precision base-10 decimal arithmetic for financial & construction accounting.
 * Uses native BigInt scaled integers so monetary math never suffers from IEEE-754
 * floating-point drift (e.g. 0.1 + 0.2 !== 0.3 or 1.005 rounding errors).
 */

export type RoundingMode = "HALF_UP" | "HALF_EVEN";

export type DecimalInput =
  | number
  | string
  | bigint
  | MoneyDecimal
  | {
      toNumber?: () => number;
      toFixed?: (dp?: number) => string;
      toString(): string;
    }
  | null
  | undefined;

const TEN = 10n;

function pow10(exp: number): bigint {
  return exp <= 0 ? 1n : TEN ** BigInt(exp);
}

function absBigInt(v: bigint): bigint {
  return v < 0n ? -v : v;
}

function parseDecimalString(raw: string): { coeff: bigint; scale: number } {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { coeff: 0n, scale: 0 };
  }

  let cursor = 0;
  let sign = 1n;
  if (trimmed.startsWith("-")) {
    sign = -1n;
    cursor = 1;
  } else if (trimmed.startsWith("+")) {
    cursor = 1;
  }

  const unsigned = trimmed.slice(cursor);
  const expSplit = unsigned.split(/[eE]/);
  if (expSplit.length > 2) {
    throw new RangeError(`Invalid decimal monetary value: "${raw}"`);
  }

  const mantissa = expSplit[0] ?? "";
  let exp = 0;
  if (expSplit.length === 2) {
    const expStr = expSplit[1] ?? "";
    if (!/^[+-]?\d+$/.test(expStr)) {
      throw new RangeError(`Invalid decimal monetary value: "${raw}"`);
    }
    exp = parseInt(expStr, 10);
  }

  const dotSplit = mantissa.split(".");
  if (dotSplit.length > 2) {
    throw new RangeError(`Invalid decimal monetary value: "${raw}"`);
  }

  const intPart = dotSplit[0] ?? "";
  const fracPart = dotSplit[1] ?? "";
  if (intPart === "" && fracPart === "") {
    throw new RangeError(`Invalid decimal monetary value: "${raw}"`);
  }
  if (
    (intPart !== "" && !/^\d+$/.test(intPart)) ||
    (fracPart !== "" && !/^\d+$/.test(fracPart))
  ) {
    throw new RangeError(`Invalid decimal monetary value: "${raw}"`);
  }

  const combinedDigits = `${intPart}${fracPart}`.replace(/^0+/, "") || "0";
  if (combinedDigits === "0") {
    return { coeff: 0n, scale: 0 };
  }

  let scale = fracPart.length - exp;
  let coeff = BigInt(combinedDigits) * sign;

  if (scale < 0) {
    coeff *= pow10(-scale);
    scale = 0;
  }

  return normalize(coeff, scale);
}

function normalize(
  coeff: bigint,
  scale: number,
): { coeff: bigint; scale: number } {
  if (coeff === 0n) {
    return { coeff: 0n, scale: 0 };
  }
  let c = coeff;
  let s = scale;
  while (s > 0 && c % TEN === 0n) {
    c /= TEN;
    s -= 1;
  }
  return { coeff: c, scale: s };
}

function alignScales(
  a: MoneyDecimal,
  b: MoneyDecimal,
): { aCoeff: bigint; bCoeff: bigint; scale: number } {
  if (a.scale === b.scale) {
    return { aCoeff: a.coeff, bCoeff: b.coeff, scale: a.scale };
  }
  if (a.scale < b.scale) {
    return {
      aCoeff: a.coeff * pow10(b.scale - a.scale),
      bCoeff: b.coeff,
      scale: b.scale,
    };
  }
  return {
    aCoeff: a.coeff,
    bCoeff: b.coeff * pow10(a.scale - b.scale),
    scale: a.scale,
  };
}

function divideAndRound(
  numerator: bigint,
  denominator: bigint,
  mode: RoundingMode,
): bigint {
  if (denominator === 0n) {
    throw new RangeError("Division by zero in MoneyDecimal");
  }

  const negative = numerator < 0n !== denominator < 0n;
  const absNum = absBigInt(numerator);
  const absDen = absBigInt(denominator);

  let quotient = absNum / absDen;
  const remainder = absNum % absDen;

  if (remainder !== 0n) {
    const twiceRem = remainder * 2n;
    let shouldRoundUp = false;
    if (twiceRem > absDen) {
      shouldRoundUp = true;
    } else if (twiceRem === absDen) {
      if (mode === "HALF_UP") {
        shouldRoundUp = true;
      } else {
        // HALF_EVEN (banker's rounding): round up only when quotient is odd
        shouldRoundUp = quotient % 2n !== 0n;
      }
    }
    if (shouldRoundUp) {
      quotient += 1n;
    }
  }

  return negative && quotient !== 0n ? -quotient : quotient;
}

export class MoneyDecimal {
  public readonly coeff: bigint;
  public readonly scale: number;

  private constructor(coeff: bigint, scale: number) {
    const norm = normalize(coeff, scale);
    this.coeff = norm.coeff;
    this.scale = norm.scale;
  }

  public static from(input: DecimalInput): MoneyDecimal {
    if (input instanceof MoneyDecimal) {
      return input;
    }
    if (input === null || input === undefined) {
      return new MoneyDecimal(0n, 0);
    }
    if (typeof input === "bigint") {
      return new MoneyDecimal(input, 0);
    }
    if (typeof input === "number") {
      if (!Number.isFinite(input)) {
        throw new RangeError(`Non-finite monetary value: ${String(input)}`);
      }
      if (Object.is(input, -0) || input === 0) {
        return new MoneyDecimal(0n, 0);
      }
      const parsed = parseDecimalString(input.toString());
      return new MoneyDecimal(parsed.coeff, parsed.scale);
    }
    if (typeof input === "string") {
      const parsed = parseDecimalString(input);
      return new MoneyDecimal(parsed.coeff, parsed.scale);
    }
    if (typeof input === "object") {
      // Handle Prisma.Decimal / decimal.js (custom toString) and mocked { toNumber() } objects
      if (
        typeof input.toString === "function" &&
        input.toString !== Object.prototype.toString
      ) {
        const str = input.toString();
        if (str !== "[object Object]") {
          const parsed = parseDecimalString(str);
          return new MoneyDecimal(parsed.coeff, parsed.scale);
        }
      }
      if (typeof input.toNumber === "function") {
        return MoneyDecimal.from(input.toNumber());
      }
      if (typeof input.toFixed === "function") {
        return MoneyDecimal.from(input.toFixed());
      }
    }
    throw new RangeError(`Unsupported monetary input: ${String(input)}`);
  }

  public static zero(): MoneyDecimal {
    return new MoneyDecimal(0n, 0);
  }

  public static max(...values: DecimalInput[]): MoneyDecimal {
    if (values.length === 0) {
      return MoneyDecimal.zero();
    }
    let best = MoneyDecimal.from(values[0]);
    for (const val of values.slice(1)) {
      const candidate = MoneyDecimal.from(val);
      if (candidate.gt(best)) {
        best = candidate;
      }
    }
    return best;
  }

  public static min(...values: DecimalInput[]): MoneyDecimal {
    if (values.length === 0) {
      return MoneyDecimal.zero();
    }
    let best = MoneyDecimal.from(values[0]);
    for (const val of values.slice(1)) {
      const candidate = MoneyDecimal.from(val);
      if (candidate.lt(best)) {
        best = candidate;
      }
    }
    return best;
  }

  public plus(other: DecimalInput): MoneyDecimal {
    const rhs = MoneyDecimal.from(other);
    const { aCoeff, bCoeff, scale } = alignScales(this, rhs);
    return new MoneyDecimal(aCoeff + bCoeff, scale);
  }

  public minus(other: DecimalInput): MoneyDecimal {
    const rhs = MoneyDecimal.from(other);
    const { aCoeff, bCoeff, scale } = alignScales(this, rhs);
    return new MoneyDecimal(aCoeff - bCoeff, scale);
  }

  public times(other: DecimalInput): MoneyDecimal {
    const rhs = MoneyDecimal.from(other);
    return new MoneyDecimal(this.coeff * rhs.coeff, this.scale + rhs.scale);
  }

  public div(
    other: DecimalInput,
    precision = 16,
    mode: RoundingMode = "HALF_UP",
  ): MoneyDecimal {
    const rhs = MoneyDecimal.from(other);
    if (rhs.isZero()) {
      throw new RangeError("Division by zero in MoneyDecimal");
    }
    const targetScale = Math.max(0, precision);
    const scaleShift = targetScale + rhs.scale - this.scale;
    const numerator =
      scaleShift >= 0 ? this.coeff * pow10(scaleShift) : this.coeff;
    const denominator =
      scaleShift >= 0 ? rhs.coeff : rhs.coeff * pow10(-scaleShift);
    const roundedCoeff = divideAndRound(numerator, denominator, mode);
    return new MoneyDecimal(roundedCoeff, targetScale);
  }

  public round(dp = 2, mode: RoundingMode = "HALF_UP"): MoneyDecimal {
    if (dp < 0) {
      throw new RangeError(`Rounding decimal places must be >= 0 (got ${dp})`);
    }
    if (this.scale <= dp) {
      return this;
    }
    const factor = pow10(this.scale - dp);
    const roundedCoeff = divideAndRound(this.coeff, factor, mode);
    return new MoneyDecimal(roundedCoeff, dp);
  }

  public abs(): MoneyDecimal {
    return this.coeff < 0n ? new MoneyDecimal(-this.coeff, this.scale) : this;
  }

  public negated(): MoneyDecimal {
    return this.coeff === 0n ? this : new MoneyDecimal(-this.coeff, this.scale);
  }

  public isZero(): boolean {
    return this.coeff === 0n;
  }

  public isPositive(): boolean {
    return this.coeff > 0n;
  }

  public isNegative(): boolean {
    return this.coeff < 0n;
  }

  public cmp(other: DecimalInput): -1 | 0 | 1 {
    const rhs = MoneyDecimal.from(other);
    const { aCoeff, bCoeff } = alignScales(this, rhs);
    if (aCoeff < bCoeff) return -1;
    if (aCoeff > bCoeff) return 1;
    return 0;
  }

  public eq(other: DecimalInput): boolean {
    return this.cmp(other) === 0;
  }

  public gt(other: DecimalInput): boolean {
    return this.cmp(other) === 1;
  }

  public gte(other: DecimalInput): boolean {
    return this.cmp(other) >= 0;
  }

  public lt(other: DecimalInput): boolean {
    return this.cmp(other) === -1;
  }

  public lte(other: DecimalInput): boolean {
    return this.cmp(other) <= 0;
  }

  public toFixed(dp = 2, mode: RoundingMode = "HALF_UP"): string {
    const rounded = this.round(dp, mode);
    const sign = rounded.coeff < 0n ? "-" : "";
    const absCoeff = absBigInt(rounded.coeff);
    const scaleDiff = dp - rounded.scale;
    const scaled = scaleDiff > 0 ? absCoeff * pow10(scaleDiff) : absCoeff;

    if (dp === 0) {
      return `${sign}${scaled.toString()}`;
    }

    const raw = scaled.toString().padStart(dp + 1, "0");
    const splitAt = raw.length - dp;
    return `${sign}${raw.slice(0, splitAt)}.${raw.slice(splitAt)}`;
  }

  public toString(): string {
    if (this.coeff === 0n) return "0";
    const sign = this.coeff < 0n ? "-" : "";
    const absStr = absBigInt(this.coeff).toString();
    if (this.scale === 0) {
      return `${sign}${absStr}`;
    }
    if (absStr.length <= this.scale) {
      return `${sign}0.${absStr.padStart(this.scale, "0")}`;
    }
    const splitAt = absStr.length - this.scale;
    return `${sign}${absStr.slice(0, splitAt)}.${absStr.slice(splitAt)}`;
  }

  public toNumber(dp = 2, mode: RoundingMode = "HALF_UP"): number {
    return Number(this.toFixed(dp, mode));
  }
}

export function money(input: DecimalInput): MoneyDecimal {
  return MoneyDecimal.from(input);
}

export function sumMoney(
  values: ReadonlyArray<DecimalInput>,
  dp?: number,
  mode: RoundingMode = "HALF_UP",
): MoneyDecimal {
  let acc = MoneyDecimal.zero();
  for (const val of values) {
    acc = acc.plus(val);
  }
  return dp !== undefined ? acc.round(dp, mode) : acc;
}

export function percentOfMoney(
  amount: DecimalInput,
  percent: DecimalInput,
  dp = 2,
  mode: RoundingMode = "HALF_UP",
): MoneyDecimal {
  return MoneyDecimal.from(amount)
    .times(percent)
    .div(100, Math.max(dp + 6, 12), mode)
    .round(dp, mode);
}

export function toMoneyNumber(
  input: DecimalInput,
  dp = 2,
  mode: RoundingMode = "HALF_UP",
): number {
  return MoneyDecimal.from(input).toNumber(dp, mode);
}

export function formatMoneyFixed(
  input: DecimalInput,
  dp = 2,
  mode: RoundingMode = "HALF_UP",
): string {
  return MoneyDecimal.from(input).toFixed(dp, mode);
}

/**
 * Allocates `total` across `weights` at `dp` decimal places using the largest-remainder
 * (Hamilton) method so the sum of allocated amounts equals `total.round(dp)` with $0.00 drift.
 */
export function allocateMoneyProportional(
  total: DecimalInput,
  weights: ReadonlyArray<DecimalInput>,
  dp = 2,
  mode: RoundingMode = "HALF_UP",
): MoneyDecimal[] {
  if (weights.length === 0) {
    return [];
  }

  const roundedTotal = MoneyDecimal.from(total).round(dp, mode);
  const totalUnits = BigInt(roundedTotal.toFixed(dp, mode).replace(".", ""));

  const parsedWeights = weights.map((w) => MoneyDecimal.from(w));
  const totalWeight = sumMoney(parsedWeights);

  if (roundedTotal.isZero() || totalWeight.isZero()) {
    return weights.map(() => MoneyDecimal.zero());
  }

  const sign = totalUnits < 0n ? -1n : 1n;
  const absTotalUnits = absBigInt(totalUnits);

  // Align all weights to a single integer scale
  const maxScale = parsedWeights.reduce(
    (max, w) => Math.max(max, w.scale),
    totalWeight.scale,
  );
  const totalWeightInt = absBigInt(
    totalWeight.coeff * pow10(maxScale - totalWeight.scale),
  );

  const allocations = parsedWeights.map((w, index) => {
    const wInt = absBigInt(w.coeff * pow10(maxScale - w.scale));
    const exactNum = absTotalUnits * wInt;
    const floorUnits = exactNum / totalWeightInt;
    const remainder = exactNum % totalWeightInt;
    return { index, floorUnits, remainder };
  });

  const allocatedSum = allocations.reduce(
    (acc, item) => acc + item.floorUnits,
    0n,
  );
  let remainingUnits = absTotalUnits - allocatedSum;

  const byLargestRemainder = [...allocations].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    return a.index - b.index;
  });

  const bonus = new Array<bigint>(allocations.length).fill(0n);
  let cursor = 0;
  while (remainingUnits > 0n && byLargestRemainder.length > 0) {
    const target = byLargestRemainder[cursor % byLargestRemainder.length];
    if (target) {
      // eslint-disable-next-line security/detect-object-injection
      bonus[target.index] = (bonus[target.index] ?? 0n) + 1n;
    }
    remainingUnits -= 1n;
    cursor += 1;
  }

  return allocations.map((item) => {
    // eslint-disable-next-line security/detect-object-injection
    const finalUnits = (item.floorUnits + (bonus[item.index] ?? 0n)) * sign;
    const rawStr =
      (finalUnits < 0n ? "-" : "") +
      absBigInt(finalUnits)
        .toString()
        .padStart(dp + 1, "0");
    const splitAt = rawStr.length - dp;
    const formatted =
      dp === 0
        ? rawStr
        : `${rawStr.slice(0, splitAt)}.${rawStr.slice(splitAt)}`;
    return MoneyDecimal.from(formatted).round(dp, mode);
  });
}
