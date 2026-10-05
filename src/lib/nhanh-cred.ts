import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings, projects } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";

// ════════════════════════════════════════════════════════════════════════════
// TÀI KHOẢN NHANH THEO TỪNG JOB
//
// Chủ đã chốt (21/08/2026): MỖI JOB MỘT TÀI KHOẢN NHANH.
//
// Trước đây chỉ có một bộ token trong biến môi trường, nên mọi job buộc phải dùng
// chung một gian hàng — job thứ 3 trở đi không lên đơn và không nhận được đơn giao.
//
// LUẬT CHỌN CẤU HÌNH (theo đúng thứ tự):
//   1. Job có tài khoản riêng trong `nhanh_settings` → dùng tài khoản đó.
//   2. Job KHÔNG có, nhưng đúng là job cũ đang chạy bằng biến môi trường
//      (slug = NHANH_IMPORT_PROJECT_SLUG) → dùng biến môi trường như trước.
//   3. Còn lại → coi như chưa cắm Nhanh.
//
// VÌ SAO KHÔNG CHO MỌI JOB RƠI VỀ BIẾN MÔI TRƯỜNG: bảng `nhanh_settings` hiện chưa
// có dòng nào. Nếu để job nào cũng rơi về tài khoản dùng chung thì ngay lần cron kế
// tiếp, job hc3do sẽ hút toàn bộ đơn của gian hàng HCMAB về thành khách của nó —
// hỏng dữ liệu trên diện rộng và rất khó gỡ. Thà không chạy còn hơn chạy nhầm.
// ════════════════════════════════════════════════════════════════════════════

/**
 * Slug của job CŨ đang chạy bằng biến môi trường.
 * Đọc thẳng biến môi trường thay vì import từ nhanh-import-success để KHÔNG tạo vòng
 * import (file kia giờ phải import ngược lại layCauHinhNhanh).
 */
const JOB_CU = process.env.NHANH_IMPORT_PROJECT_SLUG || "hcmab";

export type CauHinhNhanh = {
  appId: string;
  businessId: string;
  token: string;
  /** Kho xuất hàng. Trước đây viết cứng 216221 trong mã nguồn. */
  depotId: number | null;
  /** true = lấy từ biến môi trường (job cũ, chưa cắm tài khoản riêng). */
  dungChung: boolean;
};

/** Cấu hình dùng chung từ biến môi trường — CHỈ dành cho job cũ. */
function tuMoiTruong(): CauHinhNhanh | null {
  const appId = process.env.NHANH_APP_ID;
  const businessId = process.env.NHANH_BUSINESS_ID;
  const token = process.env.NHANH_ACCESS_TOKEN_V3;
  if (!appId || !businessId || !token) return null;
  const kho = Number(process.env.NHANH_DEPOT_ID);
  return {
    appId,
    businessId,
    token,
    depotId: Number.isInteger(kho) && kho > 0 ? kho : null,
    dungChung: true,
  };
}

/** Dựng cấu hình từ một dòng `nhanh_settings`. null = dòng đó chưa cắm đủ. */
function tuBanGhi(row: {
  nhanhAppId: string | null;
  nhanhBusinessId: string | null;
  nhanhTokenCipher: string | null;
  nhanhDepotId: number | null;
}): CauHinhNhanh | null | "hong" {
  if (!row.nhanhAppId || !row.nhanhBusinessId || !row.nhanhTokenCipher) return null;
  try {
    return {
      appId: row.nhanhAppId,
      businessId: row.nhanhBusinessId,
      token: decryptSecret(row.nhanhTokenCipher),
      depotId: row.nhanhDepotId ?? null,
      dungChung: false,
    };
  } catch {
    // Token hỏng/khoá mã hoá đổi → "hỏng", KHÔNG rơi về tài khoản dùng chung:
    // đẩy đơn của job A lên gian hàng của job B còn tệ hơn là không đẩy được.
    return "hong";
  }
}

/**
 * Cấu hình Nhanh của MỘT job. `null` = job này chưa dùng được Nhanh.
 *
 * Không ném lỗi khi thiếu: chỗ gọi phải tự quyết định bỏ qua job (cron) hay báo
 * người dùng (lên đơn). Ném lỗi ở đây sẽ khiến một job cấu hình thiếu làm chết cả
 * vòng lặp cron của mọi job khác.
 */
export async function layCauHinhNhanh(
  projectId: number,
): Promise<CauHinhNhanh | null> {
  const row = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, projectId),
  });

  if (row) {
    const c = tuBanGhi(row);
    if (c === "hong") return null;
    if (c) return c;
  }

  // Job được chủ BẬT CỜ dùng chung có chủ ý → dùng tài khoản chung.
  if (row?.nhanhDungChung) return tuMoiTruong();

  // Chưa cắm riêng: chỉ job cũ mới mặc nhiên được dùng tài khoản chung.
  const p = await db.query.projects.findFirst({
    where: eq(projects.id, projectId),
  });
  if (p?.slug === JOB_CU) return tuMoiTruong();
  return null;
}

/**
 * Job có phải CHỦ cửa hàng Nhanh của nó không (05/10/2026 — đơn sàn, lib/don-san.ts): cửa hàng
 * riêng → có; cửa hàng chung (biến môi trường) → chỉ job cũ (HCMAB). HC3DO bật cờ dùng chung
 * cửa hàng HCMAB thì KHÔNG — tránh một đơn Shopee đếm cho hai job.
 */
export function laChuCuaHang(slug: string, c: CauHinhNhanh): boolean {
  return !c.dungChung || slug === JOB_CU;
}

/** Có dùng được Nhanh cho job này không (thay cho isNhanhV3Configured toàn cục). */
export async function nhanhSanSang(projectId: number): Promise<boolean> {
  return (await layCauHinhNhanh(projectId)) !== null;
}

/**
 * Mọi job đang dùng được Nhanh — cho các cron duyệt qua từng job.
 * Duyệt theo bảng `projects` chứ KHÔNG theo `nhanh_settings`: bảng cấu hình hiện
 * chưa có dòng nào, duyệt theo nó thì cron ngừng chạy hẳn.
 */
export async function cacJobDungNhanh(): Promise<
  { projectId: number; slug: string; cauHinh: CauHinhNhanh }[]
> {
  const ds = await db.select({ id: projects.id, slug: projects.slug }).from(projects);
  const ra: { projectId: number; slug: string; cauHinh: CauHinhNhanh }[] = [];
  for (const p of ds) {
    const c = await layCauHinhNhanh(p.id);
    if (c) ra.push({ projectId: p.id, slug: p.slug, cauHinh: c });
  }
  return ra;
}

/**
 * CỬA HÀNG NHANH RIÊNG đã kết nối (30/09/2026) — mỗi businessId một lần (2 job cùng một
 * cửa hàng riêng thì đồng bộ 1 lần). Dùng cho đồng bộ danh mục sản phẩm.
 */
export async function dsCuaHangRieng(): Promise<(CauHinhNhanh & { projectId: number })[]> {
  const rows = await db.query.nhanhSettings.findMany();
  const ra = new Map<string, CauHinhNhanh & { projectId: number }>();
  for (const row of rows) {
    const c = tuBanGhi(row);
    if (!c || c === "hong" || ra.has(c.businessId)) continue;
    ra.set(c.businessId, { ...c, projectId: row.projectId });
  }
  return [...ra.values()];
}

/**
 * Khoá danh mục sản phẩm của một job: "" = cửa hàng chung (biến môi trường), còn lại =
 * businessId cửa hàng riêng. null = job chưa cắm Nhanh.
 */
export async function khoaCuaHang(projectId: number): Promise<string | null> {
  const c = await layCauHinhNhanh(projectId);
  if (!c) return null;
  return c.dungChung ? "" : c.businessId;
}
