import { describe, expect, it } from "vitest";
import {
  MoneyDecimal,
  allocateMoneyProportional,
  formatMoneyFixed,
  money,
  percentOfMoney,
  sumMoney,
  toMoneyNumber,
} from "../domain/money";

describe("MoneyDecimal (FIN-01 exact base-10 arithmetic)", () => {
  it("avoids IEEE-754 binary floating-point drift on classic decimal additions", () => {
    expect(money("0.1").plus("0.2").toFixed(2)).toBe("0.30");
    expect(money(0.1).plus(0.2).toNumber(2)).toBe(0.3);
    expect(money("0.3").minus("0.1").toFixed(2)).toBe("0.20");
    expect(money("19.99").times(100).toFixed(2)).toBe("1999.00");
    expect(sumMoney(["0.1", "0.2", "0.3", "0.4"]).toFixed(2)).toBe("1.00");
  });

  it("supports standard ROUND_HALF_UP and banker's ROUND_HALF_EVEN modes accurately", () => {
    expect(money("1.005").toFixed(2, "HALF_UP")).toBe("1.01");
    expect(money("1.005").toFixed(2, "HALF_EVEN")).toBe("1.00");
    expect(money("1.015").toFixed(2, "HALF_EVEN")).toBe("1.02");
    expect(money("-1.005").toFixed(2, "HALF_UP")).toBe("-1.01");
    expect(money("-1.005").toFixed(2, "HALF_EVEN")).toBe("-1.00");
  });

  it("maintains exact precision for 15-digit Decimal(15, 2) values beyond IEEE-754 integer edge", () => {
    const base = money("9999999999999.98");
    const added = base.plus("0.01");
    expect(added.toFixed(2)).toBe("9999999999999.99");
    expect(formatMoneyFixed("1234567890123.45", 2)).toBe("1234567890123.45");

    // Non-standard toString Decimal-like object takes precedence over lossy toNumber()
    const decimalLike = {
      toNumber: () => 9999999999999.98,
      toString: () => "9999999999999.99",
    };
    expect(money(decimalLike).plus("0.01").toFixed(2)).toBe(
      "10000000000000.00",
    );
  });

  it("handles mocked test objects that only implement toNumber()", () => {
    const mockedDecimal = { toNumber: () => 42.55 };
    expect(money(mockedDecimal).plus("0.45").toNumber(2)).toBe(43);
    expect(toMoneyNumber(null, 2)).toBe(0);
    expect(toMoneyNumber(undefined, 2)).toBe(0);
  });

  it("calculates exact percentages and division without intermediate drift", () => {
    // 7.5% of $1,333.33 = $99.99975 -> HALF_UP = $100.00
    expect(percentOfMoney("1333.33", "7.5", 2).toFixed(2)).toBe("100.00");
    // 10% of $10.05 = $1.005 -> HALF_UP = $1.01
    expect(percentOfMoney("10.05", "10", 2).toFixed(2)).toBe("1.01");
    expect(money("100").div("3", 4).toFixed(4)).toBe("33.3333");
  });

  it("allocates pennies via Hamilton largest-remainder with $0.00 discrepancy across 1,000 items", () => {
    const lineCount = 1000;
    const weights = Array.from({ length: lineCount }, (_, idx) => {
      // Deterministic mix of odd penny amounts
      const cents = 100 + ((idx * 37) % 997);
      return money(cents).div(100, 2);
    });
    const grossTotal = sumMoney(weights, 2);
    const totalRetainage = percentOfMoney(grossTotal, "7.5", 2);

    const allocated = allocateMoneyProportional(totalRetainage, weights, 2);
    expect(allocated).toHaveLength(lineCount);

    const reconstructed = sumMoney(allocated, 2);
    expect(reconstructed.eq(totalRetainage)).toBe(true);
    expect(reconstructed.minus(totalRetainage).toFixed(2)).toBe("0.00");
  });

  it("satisfies deterministic property-based conservation and commutativity over 200 random trials", () => {
    let seed = 0x5eed1234;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let trial = 0; trial < 200; trial++) {
      const count = 2 + (trial % 25);
      const amounts: MoneyDecimal[] = [];
      for (let i = 0; i < count; i++) {
        const cents = Math.floor(nextRand() * 1_000_000) + 1;
        amounts.push(
          money(
            `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`,
          ),
        );
      }

      const sumForward = sumMoney(amounts, 2);
      const sumReverse = sumMoney([...amounts].reverse(), 2);
      expect(sumForward.eq(sumReverse)).toBe(true);

      const ratePct = (Math.floor(nextRand() * 1500) / 100).toFixed(2); // 0.00% - 14.99%
      const targetRetained = percentOfMoney(sumForward, ratePct, 2);
      const split = allocateMoneyProportional(targetRetained, amounts, 2);
      expect(sumMoney(split, 2).eq(targetRetained)).toBe(true);
    }
  });
});
