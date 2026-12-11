export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PickupLandmark {
  id: string;
  name: string;
  kind: "society_gate" | "bus_stop" | "shop" | "campus_gate";
  lat: number;
  lng: number;
  daytimeSafe: boolean;
  locality: string;
}

export interface MemberWalkDistance {
  memberId: string;
  firstName: string;
  distanceMeters: number;
}

export interface FairPickupResult {
  computedPoint: GeoPoint;
  suggestedLandmark: PickupLandmark;
  snapDistanceMeters: number;
  maxWalkingDistanceMeters: number;
  averageWalkingDistanceMeters: number;
  memberDistances: MemberWalkDistance[];
}

export const INDORE_PUBLIC_LANDMARKS: PickupLandmark[] = [
  {
    id: "vijay-nagar-gate-1",
    name: "Scheme 54 Gate No. 1 (Near Apollo DB City)",
    kind: "society_gate",
    lat: 22.7532,
    lng: 75.8937,
    daytimeSafe: true,
    locality: "Vijay Nagar",
  },
  {
    id: "vijay-nagar-sanchi",
    name: "Sanchi Milk Parlour, Vijay Nagar Square",
    kind: "shop",
    lat: 22.7521,
    lng: 75.8952,
    daytimeSafe: true,
    locality: "Vijay Nagar",
  },
  {
    id: "bhawarkuan-brts",
    name: "Bhawarkuan BRTS Stop (iBus Shelter)",
    kind: "bus_stop",
    lat: 22.6924,
    lng: 75.8676,
    daytimeSafe: true,
    locality: "Bhawarkuan",
  },
  {
    id: "davv-takshashila-gate",
    name: "DAVV Takshashila Hostel Main Gate",
    kind: "campus_gate",
    lat: 22.6889,
    lng: 75.8758,
    daytimeSafe: true,
    locality: "DAVV Campus",
  },
  {
    id: "davv-central-canteen",
    name: "DAVV Central Library Tea Kiosk",
    kind: "shop",
    lat: 22.6898,
    lng: 75.8741,
    daytimeSafe: true,
    locality: "DAVV Campus",
  },
  {
    id: "palasia-saket-gate",
    name: "Saket Nagar Club Gate (Old Palasia)",
    kind: "society_gate",
    lat: 22.7248,
    lng: 75.8879,
    daytimeSafe: true,
    locality: "Palasia",
  },
  {
    id: "palasia-chappan-corner",
    name: "New Palasia 56 Dukaan North Corner",
    kind: "shop",
    lat: 22.7242,
    lng: 75.8842,
    daytimeSafe: true,
    locality: "Palasia",
  },
];

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Computes a fair pickup point (geometric-median warm start + minimax 1-center refinement
 * to minimise maximum walking distance across members), then snaps to the nearest public landmark.
 * Note: A strictly equidistant point is mathematically impossible for >= 3 arbitrary points,
 * so this is always presented as a "fair pickup point".
 */
export function computeFairPickupPoint(
  members: Array<{ memberId: string; firstName: string; location: GeoPoint }>,
  options: { womenSafetyOnly?: boolean; landmarks?: PickupLandmark[] } = {}
): FairPickupResult {
  if (members.length === 0) {
    throw new Error("At least one member is required to compute a fair pickup point.");
  }

  // 1. Start at arithmetic centroid
  let current: GeoPoint = {
    lat: members.reduce((s, m) => s + m.location.lat, 0) / members.length,
    lng: members.reduce((s, m) => s + m.location.lng, 0) / members.length,
  };

  // 2. Weiszfeld geometric-median steps
  for (let iter = 0; iter < 15; iter++) {
    let numLat = 0;
    let numLng = 0;
    let denom = 0;
    let exactMatch = false;
    for (const m of members) {
      const dist = haversineMeters(current, m.location);
      if (dist < 1) {
        current = { ...m.location };
        exactMatch = true;
        break;
      }
      const w = 1 / dist;
      numLat += m.location.lat * w;
      numLng += m.location.lng * w;
      denom += w;
    }
    if (exactMatch || denom === 0) break;
    current = { lat: numLat / denom, lng: numLng / denom };
  }

  // 3. Minimax subgradient refinement: pull toward the farthest member to minimize max walk
  let stepDeg = 0.0004; // ~44 m
  for (let iter = 0; iter < 40; iter++) {
    let farthest = members[0];
    let maxDist = -1;
    for (const m of members) {
      const d = haversineMeters(current, m.location);
      if (d > maxDist) {
        maxDist = d;
        farthest = m;
      }
    }
    if (maxDist <= 1) break;
    const dLat = farthest.location.lat - current.lat;
    const dLng = farthest.location.lng - current.lng;
    const norm = Math.hypot(dLat, dLng);
    if (norm === 0) break;

    const candidate: GeoPoint = {
      lat: current.lat + (dLat / norm) * stepDeg,
      lng: current.lng + (dLng / norm) * stepDeg,
    };
    const candidateMax = Math.max(...members.map((m) => haversineMeters(candidate, m.location)));
    if (candidateMax < maxDist) {
      current = candidate;
    } else {
      stepDeg *= 0.6;
    }
  }

  // 4. Match to nearest public spot (society gate only if womenSafetyOnly is set)
  const pool = (options.landmarks ?? INDORE_PUBLIC_LANDMARKS).filter((l) =>
    options.womenSafetyOnly ? l.kind === "society_gate" || l.kind === "campus_gate" : true
  );
  const candidates = pool.length > 0 ? pool : INDORE_PUBLIC_LANDMARKS;

  let bestLandmark = candidates[0];
  let bestScore = Infinity;
  let bestSnapDist = Infinity;

  for (const lm of candidates) {
    const snapDist = haversineMeters(current, lm);
    const maxWalk = Math.max(...members.map((m) => haversineMeters(lm, m.location)));
    // Balance closeness to mathematical minimax center and minimizing max member walk
    const score = maxWalk * 0.7 + snapDist * 0.3;
    if (score < bestScore) {
      bestScore = score;
      bestLandmark = lm;
      bestSnapDist = snapDist;
    }
  }

  const memberDistances: MemberWalkDistance[] = members.map((m) => ({
    memberId: m.memberId,
    firstName: m.firstName,
    distanceMeters: Math.round(haversineMeters(bestLandmark, m.location)),
  }));

  const maxWalk = Math.max(...memberDistances.map((d) => d.distanceMeters));
  const avgWalk = Math.round(
    memberDistances.reduce((s, d) => s + d.distanceMeters, 0) / memberDistances.length
  );

  return {
    computedPoint: {
      lat: Number(current.lat.toFixed(6)),
      lng: Number(current.lng.toFixed(6)),
    },
    suggestedLandmark: bestLandmark,
    snapDistanceMeters: Math.round(bestSnapDist),
    maxWalkingDistanceMeters: maxWalk,
    averageWalkingDistanceMeters: avgWalk,
    memberDistances,
  };
}

