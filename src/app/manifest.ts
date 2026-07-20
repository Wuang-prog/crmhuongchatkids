import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HC CRM",
    short_name: "HC CRM",
    description: "CRM quản lý lead telesale",
    start_url: "/",
    display: "standalone",
    background_color: "#f9fafb",
    theme_color: "#2563eb",
    // Icon PNG chuẩn 192/512 sẽ bổ sung ở Phase 1C (giao diện)
    icons: [
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
    ],
  };
}
