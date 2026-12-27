import { describe, expect, it } from "vitest";
import { assertCircleTransition, InvalidStateTransitionError } from "@shared/state-machine";
import { assertBalancedEntries, UnbalancedLedgerError } from "@shared/ledger";
import { computeFairPickupPoint } from "@shared/pickup-point";
import { suggestGapFiller } from "@shared/knapsack";
import { computeProportionalFeeSplit } from "@shared/fee-split";
import { isItemRestricted } from "@shared/catalog";

describe("Pure Domain Logic", () => {
  it("allows ORDERED only from LOCKED (zero check-ins OK) and rejects READY_CHECK -> ORDERED", () => {
    const base = {
      totalMembers: 5,
      checkedInMembers: 0,
      confirmedMembers: 0,
      openDisputesCount: 0,
      totalBasketPaise: 16000,
      thresholdPaise: 14900,
      nowMs: 1000,
      closesAtMs: 5000,
    };

    expect(() => assertCircleTransition("READY_CHECK", "ORDERED", base)).toThrow(
      InvalidStateTransitionError
    );

    expect(() => assertCircleTransition("LOCKED", "ORDERED", base)).not.toThrow();

    expect(() =>
      assertCircleTransition("LOCKED", "ORDERED", { ...base, totalBasketPaise: 10000 })
    ).toThrow(InvalidStateTransitionError);
  });

  it("enforces 80% handover confirmation or 2h auto-confirm with 0 open disputes", () => {
    const base = {
      totalMembers: 5,
      checkedInMembers: 5,
      confirmedMembers: 3,
      openDisputesCount: 0,
      totalBasketPaise: 16000,
      thresholdPaise: 14900,
      nowMs: 10_000,
      closesAtMs: 5_000,
      autoConfirmAtMs: 100_000,
    };

    expect(() => assertCircleTransition("CONFIRMING", "CLOSED", base)).toThrow(
      InvalidStateTransitionError
    );

    expect(() =>
      assertCircleTransition("CONFIRMING", "CLOSED", { ...base, confirmedMembers: 4 })
    ).not.toThrow();

    expect(() =>
      assertCircleTransition("CONFIRMING", "CLOSED", { ...base, nowMs: 100_000 })
    ).not.toThrow();

    expect(() =>
      assertCircleTransition("CONFIRMING", "CLOSED", {
        ...base,
        nowMs: 100_000,
        openDisputesCount: 1,
      })
    ).toThrow(InvalidStateTransitionError);
  });

  it("rejects unbalanced double-entry postings", () => {
    expect(() =>
      assertBalancedEntries([
        { accountKey: "user:a:available", amountPaise: -5000 },
        { accountKey: "user:a:locked", amountPaise: 4900 },
      ])
    ).toThrow(UnbalancedLedgerError);
  });

  it("computes fair pickup point minimizing max walking distance and snaps to public spot", () => {
    const res = computeFairPickupPoint([
      { memberId: "1", firstName: "Priya", location: { lat: 22.7529, lng: 75.8941 } },
      { memberId: "2", firstName: "Kabir", location: { lat: 22.7524, lng: 75.8948 } },
      { memberId: "3", firstName: "Aarav", location: { lat: 22.7535, lng: 75.8933 } },
    ]);

    expect(res.suggestedLandmark.name).toContain("Scheme 54");
    expect(res.maxWalkingDistanceMeters).toBeLessThan(250);
    expect(res.memberDistances).toHaveLength(3);
  });

  it("suggests cheapest non-restricted smart gap filler above shortfall", () => {
    const suggestion = suggestGapFiller(5100);
    expect(suggestion).not.toBeNull();
    expect(suggestion!.totalPaise).toBeGreaterThanOrEqual(5100);
    expect(suggestion!.items.every((x) => !x.item.restricted)).toBe(true);
  });

  it("splits fees proportionally and calculates exact rupee savings vs ordering alone", () => {
    const split = computeProportionalFeeSplit(
      [
        { memberId: "a", subtotalPaise: 6000 },
        { memberId: "b", subtotalPaise: 3000 },
      ],
      {
        pooledFeePaise: 5000,
        soloDeliveryFeePaise: 3000,
        soloSmallCartFeePaise: 2000,
        thresholdPaise: 14900,
      }
    );
    const totalFee = split.reduce((s, x) => s + x.feeSharePaise, 0);
    expect(totalFee).toBe(5000);
    expect(split[0].feeSharePaise).toBeGreaterThan(split[1].feeSharePaise);

    const freeSplit = computeProportionalFeeSplit(
      [
        { memberId: "a", subtotalPaise: 10000 },
        { memberId: "b", subtotalPaise: 5000 },
      ],
      {
        pooledFeePaise: 5000,
        soloDeliveryFeePaise: 3000,
        soloSmallCartFeePaise: 2000,
        thresholdPaise: 14900,
      }
    );
    expect(freeSplit[0].feeSharePaise).toBe(0);
    expect(freeSplit[0].savedPaise).toBe(5000);
    expect(freeSplit[1].savedPaise).toBe(5000);
  });

  it("blocks restricted items (alcohol/tobacco)", () => {
    expect(isItemRestricted("restricted-classic-milds").restricted).toBe(true);
    expect(isItemRestricted("restricted-kingfisher-ultra").restricted).toBe(true);
    expect(isItemRestricted("maggi-70g").restricted).toBe(false);
  });
});
