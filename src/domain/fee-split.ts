export interface MemberCartShareInput {
  memberId: string;
  subtotalPaise: number;
}

export interface MemberFeeBreakdown {
  memberId: string;
  subtotalPaise: number;
  feeSharePaise: number;
  pooledTotalPaise: number;
  soloTotalPaise: number;
  savedPaise: number;
}

/**
 * Splits pooled fees strictly proportionally to each member's cart value using
 * largest-remainder integer paise allocation, and computes exact rupee savings
 * versus ordering alone (Rule 8).
 */
export function computeProportionalFeeSplit(
  members: MemberCartShareInput[],
  options: {
    pooledFeePaise: number;
    soloDeliveryFeePaise: number;
    soloSmallCartFeePaise: number;
    thresholdPaise: number;
  }
): MemberFeeBreakdown[] {
  const totalCartPaise = members.reduce((s, m) => s + Math.max(0, m.subtotalPaise), 0);
  const activePooledFee =
    totalCartPaise >= options.thresholdPaise ? 0 : Math.max(0, options.pooledFeePaise);

  if (members.length === 0) return [];
  if (totalCartPaise === 0) {
    return members.map((m) => ({
      memberId: m.memberId,
      subtotalPaise: 0,
      feeSharePaise: 0,
      pooledTotalPaise: 0,
      soloTotalPaise: 0,
      savedPaise: 0,
    }));
  }

  // Largest-remainder proportional allocation so sum(feeSharePaise) === activePooledFee
  const rawShares = members.map((m) => {
    const exact = (Math.max(0, m.subtotalPaise) * activePooledFee) / totalCartPaise;
    const floorVal = Math.floor(exact);
    return {
      memberId: m.memberId,
      subtotalPaise: Math.max(0, m.subtotalPaise),
      floorVal,
      remainder: exact - floorVal,
    };
  });

  let remainingPaise = activePooledFee - rawShares.reduce((s, r) => s + r.floorVal, 0);
  const sortedIndices = rawShares
    .map((r, idx) => ({ idx, remainder: r.remainder }))
    .sort((a, b) => b.remainder - a.remainder);

  const feeByIdx = new Map<number, number>();
  rawShares.forEach((r, idx) => feeByIdx.set(idx, r.floorVal));
  for (const item of sortedIndices) {
    if (remainingPaise <= 0) break;
    feeByIdx.set(item.idx, (feeByIdx.get(item.idx) ?? 0) + 1);
    remainingPaise -= 1;
  }

  return rawShares.map((r, idx) => {
    const feeSharePaise = feeByIdx.get(idx) ?? 0;
    const pooledTotalPaise = r.subtotalPaise + feeSharePaise;
    const soloExtra =
      r.subtotalPaise > 0
        ? (r.subtotalPaise < options.thresholdPaise
            ? options.soloDeliveryFeePaise + options.soloSmallCartFeePaise
            : 0)
        : 0;
    const soloTotalPaise = r.subtotalPaise + soloExtra;
    const savedPaise = Math.max(0, soloTotalPaise - pooledTotalPaise);

    return {
      memberId: r.memberId,
      subtotalPaise: r.subtotalPaise,
      feeSharePaise,
      pooledTotalPaise,
      soloTotalPaise,
      savedPaise,
    };
  });
}

