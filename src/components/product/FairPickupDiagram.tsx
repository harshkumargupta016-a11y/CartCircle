import { MapPin } from "lucide-react";
import { Icon } from "@/components/ui/Icon";

interface DiagramMember {
  firstName: string;
  x: number;
  y: number;
  distanceMeters: number;
}

const DEFAULT_MEMBERS: DiagramMember[] = [
  { firstName: "Priya", x: 96, y: 78, distanceMeters: 110 },
  { firstName: "Kabir", x: 318, y: 92, distanceMeters: 135 },
  { firstName: "Aarav", x: 144, y: 238, distanceMeters: 120 },
  { firstName: "Neha", x: 300, y: 224, distanceMeters: 130 },
];

export function FairPickupDiagram({
  landmarkName = "Scheme 54 Gate No. 1",
  members = DEFAULT_MEMBERS,
}: {
  landmarkName?: string;
  members?: DiagramMember[];
}) {
  const hubX = 212;
  const hubY = 152;

  return (
    <figure className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-4 shadow-[var(--cc-shadow-sm)]">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
          <Icon icon={MapPin} size={15} />
          Fair Pickup Point Algorithm
        </span>
        <span className="text-xs text-[var(--cc-ink-muted)] tabular-nums">Max walk: 135 m</span>
      </div>

      <svg
        viewBox="0 0 420 290"
        role="img"
        aria-label={`Map diagram showing four neighbours within 110 to 135 metres converging at the fair pickup point: ${landmarkName}`}
        className="w-full h-auto rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[#F2F6F1]"
      >
        {/* Subtle street grid */}
        <path
          d="M0 65 H420 M0 152 H420 M0 232 H420 M105 0 V290 M212 0 V290 M320 0 V290"
          stroke="#DCE5DC"
          strokeWidth="2"
        />
        {/* 250m circle radius */}
        <circle
          cx={hubX}
          cy={hubY}
          r="118"
          fill="#EAF5EE"
          fillOpacity="0.65"
          stroke="#0B3D2E"
          strokeOpacity="0.28"
          strokeDasharray="6 6"
          strokeWidth="1.5"
        />

        {/* Walking paths from members to fair pickup point */}
        {members.map((m) => (
          <g key={m.firstName}>
            <line
              x1={m.x}
              y1={m.y}
              x2={hubX}
              y2={hubY}
              stroke="#0B3D2E"
              strokeWidth="1.75"
              strokeDasharray="4 4"
            />
            <circle cx={m.x} cy={m.y} r="7" fill="#0B3D2E" stroke="#FAF8F3" strokeWidth="2" />
            <rect
              x={m.x - 38}
              y={m.y - 31}
              width="76"
              height="20"
              rx="6"
              fill="#FFFFFF"
              stroke="#D7DDD6"
            />
            <text
              x={m.x}
              y={m.y - 17}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="600"
              fill="#12211B"
            >
              {m.firstName} · {m.distanceMeters}m
            </text>
          </g>
        ))}

        {/* Suggested public landmark pin */}
        <circle cx={hubX} cy={hubY} r="13" fill="#F5A524" stroke="#0B3D2E" strokeWidth="2.5" />
        <circle cx={hubX} cy={hubY} r="4" fill="#0B3D2E" />

        <rect
          x={hubX - 96}
          y={hubY + 18}
          width="192"
          height="26"
          rx="8"
          fill="#0B3D2E"
        />
        <text
          x={hubX}
          y={hubY + 35}
          textAnchor="middle"
          fontSize="11"
          fontWeight="600"
          fill="#FAF8F3"
        >
          Fair point: {landmarkName}
        </text>
      </svg>

      <figcaption className="mt-3 text-xs leading-relaxed text-[var(--cc-ink-muted)]">
        Because an exact equidistant point isn&apos;t mathematically possible for 3+ people, CartCircle minimises the{" "}
        <strong className="text-[var(--cc-ink)]">maximum walking distance</strong> and snaps to a well-lit public landmark (society gate, bus stop, or dairy kiosk).
      </figcaption>
    </figure>
  );
}

