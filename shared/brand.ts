export type QuickCommercePlatform = "zepto" | "blinkit" | "instamart";

export interface PlatformRule {
  id: QuickCommercePlatform;
  label: string;
  websiteUrl: string;
  freeDeliveryThresholdPaise: number;
  typicalDeliveryFeePaise: number;
  smallCartFeePaise: number;
  estimatedEtaMinutes: number;
}

const env = typeof process !== "undefined" && process.env ? process.env : {};

export const BRAND_CONFIG = {
  /** Change this single constant to rebrand the entire product and marketing site. */
  name: "CartCircle",
  shortName: "CartCircle",
  tagline: "Pool small quick-commerce baskets with neighbours within 500 m.",
  city: "Indore",
  supportEmail: "harsh.kumargupta016@gmail.com",
  supportPhone: "+91 731 400 2890",
  legalEntity: "CartCircle Community Tech Pvt. Ltd. (Prototype)",

  /** Financial & compliance notices */
  escrowNotice:
    "Wallet balances shown here run in Sandbox mode. In production, user wallet funds are held in a licensed payment aggregator's nodal/escrow account, subject to RBI Prepaid Payment Instrument (PPI) legal review prior to launch.",
  dpdpNotice:
    "Compliant with India's Digital Personal Data Protection (DPDP) Act, 2023: first-name-only profiles, approximate locations until circle entry, explicit purpose consent, and one-tap data deletion.",

  /** Core circle parameters */
  minRadiusMeters: 100,
  maxRadiusMeters: 500,
  defaultRadiusMeters: 250,
  geofenceReadyMeters: 80,
  readyCheckThresholdRatio: 0.8,
  handoverConfirmThresholdRatio: 0.8,
  handoverAutoConfirmHours: 2,
  takeoverWindowMinutes: 5,
  chatRateLimitWindowMs: 10_000,
  chatRateLimitMaxMessages: 5,
  pollIntervalMs: 3000,

  /** Feature-flagged host reward logic (Rule 14) */
  featureFlags: {
    hostRewardsEnabled: env.HOST_REWARDS_ENABLED !== "false",
    hostRewardCreditsPaise: Number(env.HOST_REWARD_CREDITS_PAISE ?? 1000),
    hostRewardMinCompletedCircles: 1,
    womenSafetyModeEnabled: true,
  },

  /** Configurable per-platform thresholds */
  platforms: {
    zepto: {
      id: "zepto",
      label: "Zepto",
      websiteUrl: "https://www.zeptonow.com",
      freeDeliveryThresholdPaise: 14900,
      typicalDeliveryFeePaise: 3000,
      smallCartFeePaise: 2000,
      estimatedEtaMinutes: 11,
    },
    blinkit: {
      id: "blinkit",
      label: "Blinkit",
      websiteUrl: "https://blinkit.com",
      freeDeliveryThresholdPaise: 19900,
      typicalDeliveryFeePaise: 3000,
      smallCartFeePaise: 2000,
      estimatedEtaMinutes: 12,
    },
    instamart: {
      id: "instamart",
      label: "Swiggy Instamart",
      websiteUrl: "https://www.swiggy.com/instamart",
      freeDeliveryThresholdPaise: 14900,
      typicalDeliveryFeePaise: 3500,
      smallCartFeePaise: 1500,
      estimatedEtaMinutes: 14,
    },
  } satisfies Record<QuickCommercePlatform, PlatformRule>,
} as const;

export function formatRupees(paise: number): string {
  const absPaise = Math.abs(paise);
  const rupees = absPaise / 100;
  const formatted = Number.isInteger(rupees)
    ? rupees.toLocaleString("en-IN")
    : rupees.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${paise < 0 ? "-" : ""}Rs ${formatted}`;
}
