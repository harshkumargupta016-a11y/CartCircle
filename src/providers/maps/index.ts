export interface MapConfig {
  providerName: string;
  tileUrl: string;
  attribution: string;
  defaultCenter: { lat: number; lng: number };
}

export interface MapProvider {
  getConfig(): MapConfig;
}

/**
 * OpenStreetMap / Leaflet provider by default.
 * Swappable for Ola Maps or Google Maps behind this interface.
 */
export class OsmLeafletProvider implements MapProvider {
  getConfig(): MapConfig {
    return {
      providerName: "OpenStreetMap + Leaflet (swappable for Ola Maps / Google Maps)",
      tileUrl: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
      // Indore city center (Vijay Nagar - Palasia - Bhawarkuan corridor)
      defaultCenter: { lat: 22.7196, lng: 75.8577 },
    };
  }
}

export const mapProvider: MapProvider = new OsmLeafletProvider();

