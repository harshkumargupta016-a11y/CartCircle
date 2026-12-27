import { BRAND_CONFIG } from "./brand";

export type CircleStatus =
  | "OPEN"
  | "READY_CHECK"
  | "LOCKED"
  | "ORDERED"
  | "DELIVERED"
  | "CONFIRMING"
  | "CLOSED"
  | "EXPIRED"
  | "CANCELLED"
  | "REFUNDED";

export interface TransitionContext {
  totalMembers: number;
  checkedInMembers: number;
  confirmedMembers: number;
  openDisputesCount: number;
  totalBasketPaise: number;
  thresholdPaise: number;
  nowMs: number;
  closesAtMs: number;
  autoConfirmAtMs?: number | null;
  billUploaded?: boolean;
}

const ALLOWED_TRANSITIONS: Record<CircleStatus, CircleStatus[]> = {
  OPEN: ["READY_CHECK", "EXPIRED", "CANCELLED"],
  READY_CHECK: ["OPEN", "LOCKED", "ORDERED", "EXPIRED", "CANCELLED"],
  LOCKED: ["READY_CHECK", "ORDERED", "EXPIRED", "CANCELLED"],
  ORDERED: ["DELIVERED", "CANCELLED"],
  DELIVERED: ["CONFIRMING"],
  CONFIRMING: ["CLOSED"],
  CLOSED: [],
  EXPIRED: ["REFUNDED"],
  CANCELLED: ["REFUNDED"],
  REFUNDED: [],
};

export function isReadyCheckSatisfied(checkedInMembers: number, totalMembers: number): boolean {
  if (totalMembers <= 0) return false;
  return checkedInMembers / totalMembers >= BRAND_CONFIG.readyCheckThresholdRatio;
}

export function isHandoverConfirmed(
  confirmedMembers: number,
  totalMembers: number,
  nowMs: number,
  autoConfirmAtMs: number | null | undefined,
  openDisputesCount: number
): boolean {
  if (totalMembers <= 0) return false;
  if (openDisputesCount > 0) return false;
  const ratioMet = confirmedMembers / totalMembers >= BRAND_CONFIG.handoverConfirmThresholdRatio;
  const timerElapsed = typeof autoConfirmAtMs === "number" && nowMs >= autoConfirmAtMs;
  return ratioMet || timerElapsed;
}

export class InvalidStateTransitionError extends Error {
  constructor(
    public readonly from: CircleStatus,
    public readonly to: CircleStatus,
    reason: string
  ) {
    super(`Cannot transition circle from ${from} to ${to}: ${reason}`);
    this.name = "InvalidStateTransitionError";
  }
}

export function assertCircleTransition(
  from: CircleStatus,
  to: CircleStatus,
  ctx: TransitionContext
): void {
  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new InvalidStateTransitionError(from, to, "Transition is not permitted by state machine.");
  }

  if (from === "OPEN" && to === "READY_CHECK") {
    if (ctx.totalBasketPaise < ctx.thresholdPaise) {
      throw new InvalidStateTransitionError(
        from,
        to,
        "Basket has not reached the free-delivery threshold yet."
      );
    }
  }

  if (from === "READY_CHECK" && to === "LOCKED") {
    if (ctx.totalBasketPaise < ctx.thresholdPaise) {
      throw new InvalidStateTransitionError(
        from,
        to,
        "Basket total must meet the threshold before locking the cart."
      );
    }
  }

  if ((from === "READY_CHECK" || from === "LOCKED") && to === "ORDERED") {
    if (ctx.totalBasketPaise < ctx.thresholdPaise) {
      throw new InvalidStateTransitionError(
        from,
        to,
        "Basket total dropped below threshold before placing order."
      );
    }
    if (from === "READY_CHECK" && !isReadyCheckSatisfied(ctx.checkedInMembers, ctx.totalMembers)) {
      throw new InvalidStateTransitionError(
        from,
        to,
        `At least ${Math.round(BRAND_CONFIG.readyCheckThresholdRatio * 100)}% of members must check in near the pickup point.`
      );
    }
  }

  if (from === "OPEN" && to === "EXPIRED") {
    if (ctx.nowMs < ctx.closesAtMs) {
      throw new InvalidStateTransitionError(from, to, "Circle countdown timer has not ended yet.");
    }
    if (ctx.totalBasketPaise >= ctx.thresholdPaise) {
      throw new InvalidStateTransitionError(from, to, "Threshold was met; cannot expire.");
    }
  }

  if ((from === "READY_CHECK" || from === "LOCKED") && to === "EXPIRED") {
    if (ctx.nowMs < ctx.closesAtMs) {
      throw new InvalidStateTransitionError(from, to, "Circle countdown timer has not ended yet.");
    }
  }

  if (from === "CONFIRMING" && to === "CLOSED") {
    if (ctx.openDisputesCount > 0) {
      throw new InvalidStateTransitionError(
        from,
        to,
        "Cannot release funds while an item-level dispute is open."
      );
    }
    if (
      !isHandoverConfirmed(
        ctx.confirmedMembers,
        ctx.totalMembers,
        ctx.nowMs,
        ctx.autoConfirmAtMs,
        ctx.openDisputesCount
      )
    ) {
      throw new InvalidStateTransitionError(
        from,
        to,
        "Requires >=80% member handover confirmations or 2-hour auto-confirm timer expiry."
      );
    }
  }
}
