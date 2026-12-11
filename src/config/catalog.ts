export interface CatalogItem {
  id: string;
  name: string;
  packSize: string;
  category: "instant" | "dairy" | "bakery" | "beverages" | "produce" | "essentials" | "restricted";
  pricePaise: number;
  restricted?: boolean;
  restrictionReason?: string;
  /** Used by Smart Gap Filler to prefer universally useful everyday staples */
  gapFillerEligible: boolean;
}

export const CATALOG_ITEMS: CatalogItem[] = [
  {
    id: "maggi-70g",
    name: "Maggi 2-Minute Masala Noodles",
    packSize: "70 g",
    category: "instant",
    pricePaise: 1500,
    gapFillerEligible: true,
  },
  {
    id: "amul-taaza-500ml",
    name: "Amul Taaza Toned Milk",
    packSize: "500 ml",
    category: "dairy",
    pricePaise: 2800,
    gapFillerEligible: true,
  },
  {
    id: "amul-butter-100g",
    name: "Amul Pasteurised Butter",
    packSize: "100 g",
    category: "dairy",
    pricePaise: 6000,
    gapFillerEligible: false,
  },
  {
    id: "britannia-brown-bread",
    name: "Britannia 100% Whole Wheat Bread",
    packSize: "400 g",
    category: "bakery",
    pricePaise: 5500,
    gapFillerEligible: true,
  },
  {
    id: "curd-sachi-400g",
    name: "Sanchi Fresh Dahi Cup",
    packSize: "400 g",
    category: "dairy",
    pricePaise: 3800,
    gapFillerEligible: true,
  },
  {
    id: "coriander-100g",
    name: "Fresh Coriander (Dhaniya)",
    packSize: "100 g",
    category: "produce",
    pricePaise: 1200,
    gapFillerEligible: true,
  },
  {
    id: "lemon-4pcs",
    name: "Fresh Nimbu",
    packSize: "4 pcs",
    category: "produce",
    pricePaise: 2000,
    gapFillerEligible: true,
  },
  {
    id: "parle-g-gold",
    name: "Parle-G Gold Biscuits",
    packSize: "100 g",
    category: "essentials",
    pricePaise: 1000,
    gapFillerEligible: true,
  },
  {
    id: "kurkure-masala",
    name: "Kurkure Masala Munch",
    packSize: "75 g",
    category: "instant",
    pricePaise: 2000,
    gapFillerEligible: true,
  },
  {
    id: "bru-sachet-pack",
    name: "Bru Instant Coffee Sachet Pack",
    packSize: "24 g",
    category: "beverages",
    pricePaise: 4500,
    gapFillerEligible: true,
  },
  {
    id: "tata-tea-gold-100g",
    name: "Tata Tea Gold",
    packSize: "100 g",
    category: "beverages",
    pricePaise: 6800,
    gapFillerEligible: false,
  },
  {
    id: "bisleri-1l",
    name: "Bisleri Mineral Water",
    packSize: "1 L",
    category: "beverages",
    pricePaise: 2000,
    gapFillerEligible: true,
  },
  {
    id: "eggoz-6pcs",
    name: "Eggoz Nutrition White Eggs",
    packSize: "6 pcs",
    category: "dairy",
    pricePaise: 5400,
    gapFillerEligible: false,
  },
  {
    id: "bananas-6pcs",
    name: "Robusta Bananas",
    packSize: "6 pcs",
    category: "produce",
    pricePaise: 3600,
    gapFillerEligible: true,
  },
  {
    id: "tata-salt-1kg",
    name: "Tata Iodised Salt",
    packSize: "1 kg",
    category: "essentials",
    pricePaise: 2800,
    gapFillerEligible: true,
  },
  {
    id: "dairy-milk-crackle",
    name: "Cadbury Dairy Milk",
    packSize: "50 g",
    category: "instant",
    pricePaise: 4500,
    gapFillerEligible: true,
  },
  {
    id: "coke-zero-300ml",
    name: "Coca-Cola Zero Sugar Can",
    packSize: "300 ml",
    category: "beverages",
    pricePaise: 4000,
    gapFillerEligible: true,
  },
  // Restricted items (Rule 13: blocked in item picker)
  {
    id: "restricted-classic-milds",
    name: "Classic Milds Cigarettes (Pack of 10)",
    packSize: "10 sticks",
    category: "restricted",
    pricePaise: 17000,
    restricted: true,
    restrictionReason: "Tobacco products are blocked in CartCircle shared baskets.",
    gapFillerEligible: false,
  },
  {
    id: "restricted-kingfisher-ultra",
    name: "Kingfisher Ultra Lager (330 ml)",
    packSize: "330 ml",
    category: "restricted",
    pricePaise: 16000,
    restricted: true,
    restrictionReason: "Alcohol and age-restricted items cannot be pooled.",
    gapFillerEligible: false,
  },
  {
    id: "restricted-rolling-paper",
    name: "Smoking Cones & Rolling Paper",
    packSize: "6 pcs",
    category: "restricted",
    pricePaise: 9000,
    restricted: true,
    restrictionReason: "Age-restricted smoking accessories are blocked.",
    gapFillerEligible: false,
  },
];

export function isItemRestricted(itemId: string): { restricted: boolean; reason?: string } {
  const found = CATALOG_ITEMS.find((i) => i.id === itemId);
  if (!found) return { restricted: false };
  return {
    restricted: Boolean(found.restricted || found.category === "restricted"),
    reason: found.restrictionReason,
  };
}

