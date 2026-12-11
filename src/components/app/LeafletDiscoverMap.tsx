"use client";

import { useEffect, useRef } from "react";
import { mapProvider } from "@/providers/maps";
import { formatRupees } from "@/config/brand";

export interface MapCirclePin {
  id: string;
  title: string;
  locality: string;
  platformLabel: string;
  totalPaise: number;
  thresholdPaise: number;
  centerLat: number;
  centerLng: number;
  radiusMeters: number;
  isMember: boolean;
}

export function LeafletDiscoverMap({
  center,
  radiusMeters,
  circles,
  onSelectCircle,
}: {
  center: { lat: number; lng: number };
  radiusMeters: number;
  circles: MapCirclePin[];
  onSelectCircle: (circleId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = await import("leaflet");
      if (!active || !containerRef.current) return;

      const cfg = mapProvider.getConfig();
      const map = L.map(containerRef.current, {
        center: [center.lat, center.lng],
        zoom: 15,
        zoomControl: true,
      });

      L.tileLayer(cfg.tileUrl, { attribution: cfg.attribution }).addTo(map);
      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;
    };

    init();
    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const updateLayers = async () => {
      const map = mapRef.current;
      const group = layerGroupRef.current;
      if (!map || !group) return;
      const L = await import("leaflet");

      group.clearLayers();
      map.setView([center.lat, center.lng], radiusMeters <= 250 ? 16 : 15);

      // User search radius circle
      L.circle([center.lat, center.lng], {
        radius: radiusMeters,
        color: "#0B3D2E",
        weight: 2,
        dashArray: "6 4",
        fillColor: "#EAF5EE",
        fillOpacity: 0.35,
      }).addTo(group);

      for (const c of circles) {
        const marker = L.circleMarker([c.centerLat, c.centerLng], {
          radius: 10,
          color: "#0B3D2E",
          weight: 2.5,
          fillColor: c.totalPaise >= c.thresholdPaise ? "#0F6B43" : "#F5A524",
          fillOpacity: 0.95,
        }).addTo(group);

        marker.bindTooltip(
          `${c.title} (${formatRupees(c.totalPaise)} / ${formatRupees(c.thresholdPaise)})`,
          { direction: "top" }
        );
        marker.on("click", () => onSelectCircle(c.id));
      }
    };

    updateLayers();
  }, [center, radiusMeters, circles, onSelectCircle]);

  return (
    <div className="space-y-2">
      <link
        rel="stylesheet"
        href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
      />
      <div
        ref={containerRef}
        className="h-64 sm:h-72 w-full rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface-mint)] overflow-hidden z-10"
        aria-label="OpenStreetMap view of nearby Indore CartCircles"
      />
      <p className="text-[11px] text-[var(--cc-ink-subtle)]">
        Map provider: {mapProvider.getConfig().providerName}. Exact pickup spots are masked until you join a circle.
      </p>
    </div>
  );
}

