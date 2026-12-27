export interface MapConfig {
  providerName: string;
  tileUrl: string;
  attribution: string;
  defaultCenter: { lat: number; lng: number };
}

export interface MapProvider {
  getConfig(): MapConfig;
}

export class OsmLeafletProvider implements MapProvider {
  getConfig(): MapConfig {
    return {
      providerName: "OpenStreetMap + Leaflet (swappable for Ola Maps / Google Maps)",
      tileUrl: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
      defaultCenter: { lat: 22.7196, lng: 75.8577 },
    };
  }
}

export const mapProvider: MapProvider = new OsmLeafletProvider();
