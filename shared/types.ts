import type { QuickCommercePlatform } from "./brand";
import type { FairPickupResult } from "./pickup-point";
import type { GapFillerSuggestion } from "./knapsack";

export interface AppUserSummary {
  id: string;
  firstName: string;
  locality: string;
  lat: number;
  lng: number;
  trustScore: number;
  strikes: number;
  reliablePayerBadge?: boolean;
  onTimePickupBadge?: boolean;
  womenSafetyOnly: boolean;
  dpdpConsentedAt?: string | null;
}

export interface BillLineComparison {
  itemName: string;
  expectedQty: number;
  expectedPaise: number;
  detectedPaise: number;
  matchStatus: "matched" | "minor_variance" | "missing";
}

export interface BillCheckResult {
  stubNotice: string;
  providerName: string;
  billTotalPaise: number;
  expectedTotalPaise: number;
  variancePaise: number;
  confidenceScore: number;
  lines: BillLineComparison[];
  passed: boolean;
}

export interface DiscoverCircle {
  id: string;
  title: string;
  locality: string;
  platform: string;
  platformLabel: string;
  status: string;
  thresholdPaise: number;
  totalPaise: number;
  memberCount: number;
  radiusMeters: number;
  distanceMeters: number;
  womenSafetyOnly: boolean;
  hostFirstName: string;
  hostTrustScore: number;
  closesAt: string;
  pickupLandmark: string;
  centerLat: number;
  centerLng: number;
  isMember: boolean;
}

export interface CircleDetailData {
  id: string;
  hostId: string;
  title: string;
  locality: string;
  platform: QuickCommercePlatform;
  platformLabel: string;
  status: string;
  thresholdPaise: number;
  totalPaise: number;
  shortfallPaise: number;
  deliveryFeePaise: number;
  smallCartFeePaise: number;
  radiusMeters: number;
  womenSafetyOnly: boolean;
  closesAt: string;
  orderedAt: string | null;
  deliveryLocation?: string | null;
  deliveredAt: string | null;
  autoConfirmAt: string | null;
  billImageUrl: string | null;
  billCheck: BillCheckResult | null;
  pickupLandmark: string;
  pickupLocation: { lat: number; lng: number };
  pickupAnalysis: FairPickupResult | null;
  viewerIsMember: boolean;
  readyCheck: {
    checkedInCount: number;
    totalMembers: number;
    satisfied: boolean;
    ratio: number;
  };
  handoverCheck: {
    confirmedCount: number;
    totalMembers: number;
    openDisputesCount: number;
    satisfied: boolean;
  };
  gapFiller: GapFillerSuggestion | null;
  members: Array<{
    userId: string;
    firstName: string;
    role: "host" | "member";
    trustScore: number;
    reliablePayerBadge: boolean;
    onTimePickupBadge: boolean;
    checkedInAt: string | null;
    checkInMethod: string | null;
    confirmedHandoverAt: string | null;
    subtotalPaise: number;
    feeSharePaise: number;
    savedPaise: number;
    lockedPaise: number;
  }>;
  items: Array<{
    id: string;
    memberId: string;
    memberFirstName: string;
    catalogItemId: string;
    name: string;
    packSize: string;
    qty: number;
    unitPricePaise: number;
    totalPaise: number;
    productUrl?: string | null;
    status: string;
  }>;
  consolidatedChecklist: Array<{
    catalogItemId: string;
    name: string;
    packSize: string;
    totalQty: number;
    totalPaise: number;
    productUrl?: string | null;
    forMembers: Array<{ firstName: string; qty: number }>;
  }>;
  takeovers: Array<{
    id: string;
    basketItemId: string;
    itemName: string;
    packSize: string;
    qty: number;
    originalMemberId: string;
    originalFirstName: string;
    claimedByMemberId: string | null;
    realCostPaise: number;
    expiresAt: string;
    status: "open" | "claimed" | "expired";
  }>;
  disputes: Array<{
    id: string;
    basketItemId: string | null;
    raisedByUserId: string;
    raisedByName: string;
    reason: string;
    status: string;
    resolutionNote: string | null;
    createdAt: string;
  }>;
  messages: Array<{
    id: string;
    userId: string;
    firstName: string;
    body: string;
    createdAt: string;
  }>;
  hostRewardFeature: {
    enabled: boolean;
    rewardPaise: number;
  };
  orderEmailLogs?: Array<{
    id: string;
    userId: string;
    firstName: string;
    email: string;
    status: "sent" | "failed";
    errorMessage: string | null;
    attempts: number;
    lastAttemptAt: string;
    sentAt: string | null;
  }>;
}

export interface WalletLedgerRow {
  entryId: string;
  transactionId: string;
  idempotencyKey: string;
  txType: string;
  note: string;
  accountType: string;
  amountPaise: number;
  circleId: string | null;
  createdAt: string;
}
