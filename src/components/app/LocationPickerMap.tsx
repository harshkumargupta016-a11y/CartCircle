import { useEffect, useRef, useState } from "react";
import { Crosshair, MapPin } from "lucide-react";
import { mapProvider } from "@/lib/maps";
import { Icon } from "@/components/ui/Icon";

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export function LocationPickerMap({
  value,
  onChange,
}: {
  value: LatLngPoint | null;
  onChange: (coords: LatLngPoint) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = await import("leaflet");
      if (!active || !containerRef.current) return;

      const cfg = mapProvider.getConfig();
      const initial = value ?? cfg.defaultCenter;
      const map = L.map(containerRef.current, {
        center: [initial.lat, initial.lng],
        zoom: value ? 16 : 13,
        zoomControl: true,
      });

      L.tileLayer(cfg.tileUrl, { attribution: cfg.attribution }).addTo(map);

      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        setGeoError(null);
        onChangeRef.current({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        });
      });

      mapRef.current = map;

      if (value) {
        markerRef.current = L.circleMarker([value.lat, value.lng], {
          radius: 10,
          color: "#0B3D2E",
          weight: 3,
          fillColor: "#F5A524",
          fillOpacity: 1,
        }).addTo(map);
      }
    };

    void init();
    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const syncMarker = async () => {
      const map = mapRef.current;
      if (!map || !value) return;
      const L = await import("leaflet");

      if (!markerRef.current) {
        markerRef.current = L.circleMarker([value.lat, value.lng], {
          radius: 10,
          color: "#0B3D2E",
          weight: 3,
          fillColor: "#F5A524",
          fillOpacity: 1,
        }).addTo(map);
      } else {
        markerRef.current.setLatLng([value.lat, value.lng]);
      }
      map.panTo([value.lat, value.lng], { animate: true });
      if (map.getZoom() < 15) {
        map.setZoom(15);
      }
    };

    void syncMarker();
  }, [value]);

  const handleUseBrowserLocation = () => {
    if (!navigator.geolocation) {
      setGeoError("Browser geolocation is not supported on this device. Tap the map to drop a pin.");
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        setLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Tap anywhere on the map to place your pin."
            : "Could not read your GPS location. Tap anywhere on the map to place your pin.";
        setGeoError(msg);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  };

  return (
    <div className="space-y-2">
      <link
        rel="stylesheet"
        href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-[var(--cc-ink-muted)] inline-flex items-center gap-1">
          <Icon icon={MapPin} size={14} className="text-[var(--cc-green)]" />
          Tap the map to place your pin, or use GPS.
        </span>
        <button
          type="button"
          onClick={handleUseBrowserLocation}
          disabled={locating}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface-mint)] px-3 text-xs font-semibold text-[var(--cc-green)] hover:bg-[#dceee2] disabled:opacity-60 cursor-pointer"
        >
          <Icon icon={Crosshair} size={14} />
          <span>{locating ? "Locating..." : "Use my location"}</span>
        </button>
      </div>

      <div
        ref={containerRef}
        className="h-56 w-full rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface-mint)] overflow-hidden z-10 cursor-crosshair"
        aria-label="Interactive map to pick your neighbourhood pin"
      />

      {geoError ? (
        <p role="alert" className="text-xs font-medium text-[#9f231b]">
          {geoError}
        </p>
      ) : null}

      <p className="text-[11px] text-[var(--cc-ink-subtle)] tabular-nums">
        {value
          ? `Pin placed at ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}`
          : "No location selected yet. Required for new accounts."}
      </p>
    </div>
  );
}
