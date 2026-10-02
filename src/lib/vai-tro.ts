// ════════════════════════════════════════════════════════════════════════════
// NHÓM VAI TRÒ (01/10/2026 — chủ: "thêm 3 vai trò Kế toán, Kho Tổng, Marketing. Tách CSKH
// page và Sale page thành 2 vai trò riêng biệt").
//
// ĐỘI PAGE = `cskh` (CSKH page) + `sale_page` (Sale page): cùng quyền (hộp thư, khách đã
// nhắn page, lên đơn trong chat). Chỉ khác NGUỒN ĐƠN NHANH (ship-actions.ts):
//   · CSKH page  → luôn nguồn CSKH (id 9)
//   · Sale page  → nguồn theo page (KT/KM ads/mess mới/cũ — lib/nguon-page.ts)
//
// VĂN PHÒNG = `ke_toan` / `kho` / `marketing`: CHỈ XEM, không làm việc với khách.
//   · Chặn theo DANH SÁCH TRANG (mặc định cấm): requireUser/requireApiUser đối chiếu đường
//     dẫn do proxy gắn (`x-duong-dan`) — mở link thẳng, gọi API đều bị chặn.
//   · getProjectRole trả null cho họ → mọi server action kiểm vai trò trong job đều từ chối.
// ════════════════════════════════════════════════════════════════════════════

export const VAI_TRO = ["admin", "ql", "sale", "resale", "cskh", "sale_page", "ke_toan", "kho", "marketing"] as const;
export type VaiTro = (typeof VAI_TRO)[number];

export const VAI_TRO_VAN_PHONG = ["ke_toan", "kho", "marketing"] as const;
export type VaiTroVanPhong = (typeof VAI_TRO_VAN_PHONG)[number];

export function laVanPhong(role: string | null | undefined): role is VaiTroVanPhong {
  return (VAI_TRO_VAN_PHONG as readonly string[]).includes(role ?? "");
}

/** Đội trực page chat (CSKH page + Sale page). */
export function laDoiPage(role: string | null | undefined): boolean {
  return role === "cskh" || role === "sale_page";
}

/** Trang/API MỌI vai trò văn phòng vào được (tài khoản, thông báo). */
const CHUNG = ["/thong-bao", "/api/thong-bao", "/huong-dan", "/account"];

/** Danh sách trang được vào theo từng vai trò văn phòng — theo lựa chọn của chủ 01/10/2026. */
export const TRANG_VAN_PHONG: Record<VaiTroVanPhong, string[]> = {
  // Tiền & đơn, chỉ xem.
  ke_toan: [
    "/dashboard",
    "/reports/monthly",
    "/sales",
    "/reconcile",
    "/chi-phi",
    "/api/export/don-hang",
    "/api/export/sales",
    // 02/10/2026 — báo cáo tổng thể + file Excel.
    "/bao-cao-tong-the",
    "/api/export/bao-cao-tong-the",
  ],
  // Đơn + tồn kho, không doanh thu.
  kho: ["/kho"],
  // Quảng cáo & phễu — không thấy SĐT/tên khách.
  marketing: [
    "/ads",
    "/api/ads",
    "/chi-phi",
    "/reports/overview",
    "/reports/funnel",
    "/reports/tin-nhan",
    "/reports/product",
  ],
};

export const TRANG_CHU_VAN_PHONG: Record<VaiTroVanPhong, string> = {
  ke_toan: "/dashboard",
  kho: "/kho",
  marketing: "/ads",
};

const khop = (path: string, goc: string) => path === goc || path.startsWith(goc + "/");

/**
 * Vai trò này được mở đường dẫn này không. Vai trò làm việc với khách → luôn true (quyền
 * chi tiết do từng trang kiểm như cũ). Vai trò văn phòng → chỉ trang trong danh sách.
 * `path` null (không qua proxy) → văn phòng bị chặn.
 */
export function duocVaoDuongDan(role: string, path: string | null): boolean {
  if (!laVanPhong(role)) return true;
  if (path == null) return false;
  if (path === "/") return true;
  return [...CHUNG, ...TRANG_VAN_PHONG[role]].some((g) => khop(path, g));
}
