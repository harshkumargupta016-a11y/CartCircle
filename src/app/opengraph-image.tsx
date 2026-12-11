import { ImageResponse } from "next/og";
import { BRAND_CONFIG } from "@/config/brand";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "#FAF8F3",
          color: "#12211B",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          borderTop: "16px solid #0B3D2E",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              backgroundColor: "#0B3D2E",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#F5A524",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            CC
          </div>
          <span style={{ fontSize: "28px", fontWeight: 700, color: "#0B3D2E" }}>
            {BRAND_CONFIG.name}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "900px" }}>
          <div style={{ fontSize: "62px", fontWeight: 700, lineHeight: 1.08, color: "#0B3D2E" }}>
            Order Rs 15 Maggi without paying Rs 50 in delivery fees.
          </div>
          <div style={{ fontSize: "28px", color: "#455951", lineHeight: 1.4 }}>
            Pool small quick-commerce baskets within 500 m, meet at a fair pickup point, and keep every rupee transparent.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "2px solid #D7DDD6",
            paddingTop: "24px",
            fontSize: "22px",
            color: "#455951",
          }}
        >
          <span>Live pilot in Vijay Nagar, Palasia &amp; DAVV Indore</span>
          <span style={{ color: "#0B3D2E", fontWeight: 700 }}>Double-entry Escrow Ledger</span>
        </div>
      </div>
    ),
    { ...size }
  );
}

