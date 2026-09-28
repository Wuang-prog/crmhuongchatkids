import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { leads } from "@/db/schema";
import { thongKeMuaTheoLead } from "@/lib/ho-so-khach";
import type { KetQuaHang } from "@/lib/hang-khach";

// ════════════════════════════════════════════════════════════════════════════
// GỢI Ý NỐI HỘI THOẠI ↔ HỒ SƠ KHÁCH THEO TÊN (18/09/2026).
//
// Vì sao: 300k hội thoại, chỉ 7,5% nối được lead — cách duy nhất đang có là SĐT Pancake
// bắt được. Đo mẫu 3.000 hội thoại chưa nối mới nhất: 11,6% có tên trùng ĐÚNG MỘT lead
// trong job, 15% trùng 2–5 lead. Tên người Việt trùng nhiều nên KHÔNG tự nối — chỉ bày ra
// cho người đang trả lời bấm xác nhận; nối sai = telesale gọi nhầm người.
//
// Luật lọc ứng viên (thuần, test ở goi-y-ghep-lead.test.ts):
//   • Tên ≥ 6 ký tự sau chuẩn hoá (tên 1 chữ như "Linh" trùng cả trăm người).
//   • Trùng > 5 lead → tên quá phổ biến: chỉ giữ lead ĐÃ MUA (có đơn), tối đa 3;
//     không có ai đã mua thì không gợi ý gì.
//   • ≤ 5 lead → bày hết, xếp: đã mua trước, rồi mới tạo gần đây trước.
// ════════════════════════════════════════════════════════════════════════════

export const GOI_Y_TEN_TOI_THIEU = 6;
export const GOI_Y_TRAN_PHO_BIEN = 5;
export const GOI_Y_TOI_DA = 5;

export type GoiYLead = {
  id: number;
  name: string;
  phone: string;
  /** Thẻ đầu tiên kiểu "Từ page: …" hoặc nguồn — để người duyệt biết lead này từ đâu. */
  nguon: string | null;
  createdAt: string;
  soDonGiao: number;
  tongTien: number;
  hang: KetQuaHang | null;
};

/** Chuẩn hoá tên để so: bỏ khoảng trắng thừa, thường hoá. Không bỏ dấu — bỏ dấu là gộp sai. */
export function chuanHoaTen(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Chọn và xếp ứng viên từ danh sách trùng tên (thuần).
 * `tong` = tổng số lead trùng tên trong job (có thể lớn hơn `ds.length` do LIMIT).
 */
export function chonUngVien<T extends { soDonGiao: number; createdAt: string }>(
  ds: T[],
  tong: number,
): T[] {
  const xep = [...ds].sort((a, b) => {
    const da = a.soDonGiao > 0 ? 1 : 0;
    const dbb = b.soDonGiao > 0 ? 1 : 0;
    if (da !== dbb) return dbb - da;
    return b.createdAt.localeCompare(a.createdAt);
  });
  if (tong > GOI_Y_TRAN_PHO_BIEN) {
    return xep.filter((x) => x.soDonGiao > 0).slice(0, 3);
  }
  return xep.slice(0, GOI_Y_TOI_DA);
}

function nguonCua(l: {
  nhan: string[] | null;
  sourceMeta: unknown;
}): string | null {
  const the = (l.nhan ?? []).find((t) => t.startsWith("Từ page:"));
  if (the) return the;
  const m = (l.sourceMeta as Record<string, unknown> | null) ?? {};
  if (m.imported === true && m.import_source !== "sheet") return "Đơn Nhanh";
  if (m.campaign_id || m.fbclid || m.landing_url) return "Landing";
  return null;
}

export async function goiYLeadTheoTen(
  projectId: number,
  khachTen: string | null | undefined,
  /** Người xem (29/09/2026): không phải admin thì số đơn / tổng tiền chỉ tính đơn ghi nhận
   *  cho người đó — ứng viên là khách của người khác thì không lộ lịch sử mua. */
  nguoiXem: Pick<User, "id" | "role">,
): Promise<GoiYLead[]> {
  const ten = chuanHoaTen(khachTen);
  if (ten.length < GOI_Y_TEN_TOI_THIEU) return [];

  // Lấy tối đa 20 (đủ để biết "phổ biến" và vẫn có vài người đã mua trong số đó) +
  // đếm tổng để quyết định luật. Index leads_project_ten_idx (migration 0040).
  const dieuKien = and(
    eq(leads.projectId, projectId),
    eq(leads.wholesale, false),
    sql`lower(trim(${leads.name})) = ${ten}`,
  );
  const [ds, [{ n }]] = await Promise.all([
    db
      .select({
        id: leads.id,
        name: leads.name,
        phone: leads.phone,
        nhan: leads.nhan,
        sourceMeta: leads.sourceMeta,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .where(dieuKien)
      .orderBy(sql`${leads.createdAt} desc`)
      .limit(20),
    db.select({ n: sql<number>`count(*)::int` }).from(leads).where(dieuKien),
  ]);
  if (ds.length === 0) return [];

  const tk = await thongKeMuaTheoLead(ds.map((l) => l.id), nguoiXem);
  const ungVien = ds.map((l) => {
    const t = tk.get(l.id);
    return {
      id: l.id,
      name: l.name,
      phone: l.phone,
      nguon: nguonCua(l),
      createdAt: l.createdAt.toISOString(),
      soDonGiao: t?.soDonGiao ?? 0,
      tongTien: t?.tongTien ?? 0,
      hang: t?.hang ?? null,
    };
  });
  return chonUngVien(ungVien, Number(n));
}
