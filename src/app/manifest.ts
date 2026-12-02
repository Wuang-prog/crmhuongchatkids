import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hương Chất Kids - CRM",
    // Tên dưới biểu tượng điện thoại: hiện được khoảng 12 ký tự.
    short_name: "HC Kids CRM",
    description: "Phần mềm quản lý khách hàng chuyên nghiệp",
    id: "/",
    start_url: "/",
    scope: "/",
    lang: "vi",
    display: "standalone",
    background_color: "#f8fafd",
    theme_color: "#0076ed",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
