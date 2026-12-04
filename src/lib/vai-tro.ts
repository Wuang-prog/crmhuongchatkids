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

/**
 * LÀM VIỆC TRONG HỘP THƯ như CSKH page: đội page + MARKETING (02/10/2026 — chủ chọn "đầy đủ
 * như CSKH page": đọc/trả lời, gắn thẻ, lên đơn cho khách ĐÃ NHẮN PAGE). Marketing vẫn là
 * vai trò văn phòng ở mọi chỗ khác (trang chủ /ads, danh sách trang TRANG_VAN_PHONG).
 */
export function lamHopThu(role: string | null | undefined): boolean {
  return laDoiPage(role) || role === "marketing";
}

/**
 * ĐỘI BÁN (02/10/2026 — chủ: "data khách hàng sale nhìn thấy hết và tra cứu được toàn bộ
 * thông tin khách hàng giống như admin"): telesale, resale, Sale page, CSKH page — tra cứu
 * MỌI khách của job, xem trọn hồ sơ (chỉ đọc với khách không phải của mình).
 */
export function laDoiBan(role: string | null | undefined): boolean {
  return role === "sale" || role === "resale" || laDoiPage(role);
}

/** Trang/API MỌI vai trò văn phòng vào được (tài khoản, thông báo). */
// + /thuong (04/10/2026): mọi tài khoản xem điểm thưởng + nhiệm vụ của mình.
// + /api/account, /api/anh-nv (18/11/2026): mọi tài khoản đổi ảnh đại diện của mình + xem ảnh đồng nghiệp.
const CHUNG = ["/thong-bao", "/api/thong-bao", "/huong-dan", "/account", "/thuong", "/api/hoi-ai", "/api/account", "/api/anh-nv"];

/** Danh sách trang được vào theo từng vai trò văn phòng — theo lựa chọn của chủ 01/10/2026. */
export const TRANG_VAN_PHONG: Record<VaiTroVanPhong, string[]> = {
  // Tiền & đơn, chỉ xem.
  ke_toan: [
    "/dashboard",
    "/reports/monthly",
    "/sales",
    "/reconcile",
    "/chi-phi",
    "/api/export/chi-phi",
    "/api/export/don-hang",
    "/api/export/sales",
    // 02/10/2026 — báo cáo tổng thể + file Excel.
    "/bao-cao-tong-the",
    "/api/export/bao-cao-tong-the",
    // 05/10/2026 — doanh thu Shopee (lib/don-san.ts).
    "/doanh-thu-shopee",
    // 04/12/2026 — từng đơn tạo ra doanh thu Dashboard (lib/don-doanh-thu.ts).
    "/doanh-thu-don",
    // 10/11/2026 — doanh thu CTV tính lương (lib/doanh-thu-ctv.ts).
    "/doanh-thu-ctv",
    "/api/export/doanh-thu-ctv",
    // 16/11/2026 — upsale website (lib/upsale-web.ts).
    "/upsale-web",
    "/api/export/upsale-web",
    // 17/11/2026 — sản lượng theo tháng (lib/san-luong-thang.ts).
    "/bao-cao-san-luong",
    "/api/export/san-luong",
    // 10/10/2026 — hoàn tiền: kế toán xác nhận (lib/hoan-tien.ts).
    "/hoan-tien",
    // 02/11/2026 — bảng lương (lib/luong.ts).
    "/luong",
    // 24/11/2026 — đơn hoàn / huỷ: mọi tài khoản (văn phòng xem cả job, kho + marketing không thấy khách).
    "/don-hoan-huy",
  ],
  // Đơn + tồn kho, không doanh thu.
  // + /hoan-tien (10/10/2026): kho xác nhận đã nhận hàng hoàn.
  // + /api/kho (19/10/2026): tải file mẫu nhập kho Excel.
  // + sản lượng theo tháng (17/11/2026) — chỉ số lượng, kho không thấy cột / sheet doanh thu.
  kho: ["/kho", "/hoan-tien", "/api/kho", "/bao-cao-san-luong", "/api/export/san-luong", "/don-hoan-huy"],
  // Quảng cáo & phễu — không thấy SĐT/tên khách.
  marketing: [
    "/ads",
    "/api/ads",
    "/chi-phi",
    "/api/export/chi-phi",
    "/reports/overview",
    "/reports/funnel",
    "/reports/tin-nhan",
    "/reports/product",
    // 02/10/2026 — HỘP THƯ đầy đủ như CSKH page (chủ chọn): trả lời, gắn thẻ, lên đơn.
    "/hop-thu",
    "/api/hop-thu",
    "/api/fb/reply",
    // 02/12/2026 — mục Zalo OA (chỉ khi admin bật quyền, lib/quyen-zalo-oa.ts).
    "/zalo-oa",
    "/api/nhanh/locations",
    "/api/nhanh/dia-gioi-v2",
    "/api/nhanh/tai-khoan",
    "/khach-hang",
    "/lead",
    "/don-hoan-huy",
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
