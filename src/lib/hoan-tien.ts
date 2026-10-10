import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { getMemberProjectIds } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { dongSanPhamCuaDon, type DongSanPhamDon } from "@/lib/dong-san-pham-don";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { buocDuyet, type TrangThaiHt } from "@/lib/hoan-tien-thuan";

// ════════════════════════════════════════════════════════════════════════════
// HOÀN TIỀN (10/10/2026, migration 0080 — chủ: "Hãy làm cho tôi Hoàn tiền trên tab vận hành").
// Sale/telesale/resale/CSKH gửi yêu cầu (STT đơn, nội dung, SP hoàn + SL, tổng tiền, lý do) →
// Kho xác nhận nhận hàng hoàn (bỏ qua khi chỉ hoàn tiền) → Kế toán xác nhận → Admin chi trả.
// Quy trình thuần + test: lib/hoan-tien-thuan.ts. Kho / Kế toán là vai trò VĂN PHÒNG (không có
// vai trò trong job) → quyền theo dòng thành viên job (getMemberProjectIds).
// ════════════════════════════════════════════════════════════════════════════

const VAN_PHONG_DUYET = new Set(["kho", "ke_toan"]);

/** Người này làm việc được với hoàn tiền của job không. */
export async function vaoDuocJob(user: Pick<User, "id" | "role">, projectId: number): Promise<boolean> {
  if (user.role === "admin") return true;
  if (VAN_PHONG_DUYET.has(user.role)) return (await getMemberProjectIds(user.id)).includes(projectId);
  return (await getProjectRole(user, projectId)) != null;
}

/** Thấy MỌI yêu cầu của job (người duyệt + quản lý); còn lại chỉ yêu cầu mình gửi. */
export const xemTatCa = (role: string) => role === "admin" || role === "ql" || VAN_PHONG_DUYET.has(role);

export type DonTim = {
  id: number;
  leadId: number;
  ma: string;
  khachTen: string;
  sdt: string;
  ngay: string;
  trangThai: string;
  tienHang: number;
  sanPham: DongSanPhamDon[];
};

/** Tìm đơn theo mã đơn Nhanh trong job — điền sẵn khách + danh sách SP để chọn hàng hoàn. */
export async function timDon(projectId: number, ma: string): Promise<DonTim | null> {
  const m = ma.trim().replace(/^#/, "");
  if (!m) return null;
  const r = await db.execute<{
    id: number;
    lead_id: number;
    ma: string;
    ten: string;
    sdt: string;
    created_at: string;
    status: string;
    tien: string;
    raw_request: unknown;
    raw_response: unknown;
  }>(sql`
    select s.id, s.lead_id, s.nhanh_order_id as ma, coalesce(nullif(s.customer_name, '—'), l.name) as ten,
           coalesce(s.customer_mobile, l.phone) as sdt, s.created_at, s.status::text as status,
           ${tienHangDonSql("s")} as tien, s.raw_request, s.raw_response
    from shipping_orders s join leads l on l.id = s.lead_id
    where l.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id = ${m}
    limit 1`);
  const x = r.rows[0];
  if (!x) return null;
  return {
    id: Number(x.id),
    leadId: Number(x.lead_id),
    ma: x.ma,
    khachTen: x.ten,
    sdt: x.sdt,
    ngay: new Date(x.created_at).toISOString(),
    trangThai: x.status,
    tienHang: Number(x.tien) || 0,
    sanPham: dongSanPhamCuaDon({ rawRequest: x.raw_request, rawResponse: x.raw_response }),
  };
}

export type YeuCauHoanTien = {
  id: number;
  maDon: string;
  leadId: number | null;
  khachTen: string | null;
  khachSdt: string | null;
  noiDung: string;
  sanPham: { ten: string; ma: string | null; sl: number }[];
  coHangHoan: boolean;
  tongTien: number;
  lyDo: string;
  trangThai: TrangThaiHt;
  taoBoi: number;
  taoBoiTen: string | null;
  taoLuc: string;
  kho: { ten: string | null; luc: string | null; ghiChu: string | null };
  keToan: { ten: string | null; luc: string | null; ghiChu: string | null };
  chi: { ten: string | null; luc: string | null; ghiChu: string | null };
  tuChoi: { ten: string | null; luc: string | null; buoc: string | null; lyDo: string | null };
};

const iso = (v: string | null) => (v ? new Date(v).toISOString() : null);

export async function dsHoanTien(
  projectId: number,
  user: Pick<User, "id" | "role">,
): Promise<YeuCauHoanTien[]> {
  const r = await db.execute<Record<string, unknown>>(sql`
    select h.*, ut.display_name as tao_ten, uk.display_name as kho_ten, ukt.display_name as kt_ten,
           uc.display_name as chi_ten, utc.display_name as tc_ten
    from hoan_tien h
    left join users ut on ut.id = h.tao_boi
    left join users uk on uk.id = h.kho_boi
    left join users ukt on ukt.id = h.ke_toan_boi
    left join users uc on uc.id = h.chi_boi
    left join users utc on utc.id = h.tu_choi_boi
    where h.project_id = ${projectId} ${xemTatCa(user.role) ? sql`` : sql`and h.tao_boi = ${user.id}`}
    order by case h.trang_thai when 'cho_kho' then 0 when 'cho_ke_toan' then 1 when 'cho_chi_tra' then 2 else 3 end,
             h.tao_luc desc
    limit 500`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    maDon: String(x.ma_don),
    leadId: x.lead_id == null ? null : Number(x.lead_id),
    khachTen: (x.khach_ten as string) ?? null,
    khachSdt: (x.khach_sdt as string) ?? null,
    noiDung: String(x.noi_dung),
    sanPham: (x.san_pham as YeuCauHoanTien["sanPham"]) ?? [],
    coHangHoan: Boolean(x.co_hang_hoan),
    tongTien: Number(x.tong_tien),
    lyDo: String(x.ly_do),
    trangThai: x.trang_thai as TrangThaiHt,
    taoBoi: Number(x.tao_boi),
    taoBoiTen: (x.tao_ten as string) ?? null,
    taoLuc: new Date(x.tao_luc as string).toISOString(),
    kho: { ten: (x.kho_ten as string) ?? null, luc: iso(x.kho_luc as string | null), ghiChu: (x.kho_ghi_chu as string) ?? null },
    keToan: { ten: (x.kt_ten as string) ?? null, luc: iso(x.ke_toan_luc as string | null), ghiChu: (x.ke_toan_ghi_chu as string) ?? null },
    chi: { ten: (x.chi_ten as string) ?? null, luc: iso(x.chi_luc as string | null), ghiChu: (x.chi_ghi_chu as string) ?? null },
    tuChoi: {
      ten: (x.tc_ten as string) ?? null,
      luc: iso(x.tu_choi_luc as string | null),
      buoc: (x.tu_choi_buoc as string) ?? null,
      lyDo: (x.tu_choi_ly_do as string) ?? null,
    },
  }));
}

/** Báo cho người làm bước tiếp theo (kho / kế toán thuộc job, hoặc admin). Không chặn luồng. */
export async function baoBuocTiep(projectId: number, yeuCauId: number, tt: TrangThaiHt, tien: number): Promise<void> {
  const b = buocDuyet(tt);
  if (!b) return;
  try {
    const r = await db.execute<{ id: number }>(sql`
      select distinct u.id from users u
      left join project_members m on m.user_id = u.id and m.project_id = ${projectId}
      where u.active = true and u.role = ${b.vaiTro} ${b.vaiTro === "admin" ? sql`` : sql`and m.user_id is not null`}`);
    await guiThongBao(
      r.rows.map((x) => ({
        userId: Number(x.id),
        noiDung: {
          tieuDe: `Hoàn tiền #${yeuCauId}: ${b.nut.toLowerCase()}`,
          noiDung: `Yêu cầu hoàn ${tien.toLocaleString("vi-VN")}₫ đang chờ bạn.`,
          url: "/hoan-tien",
          tag: `hoan-tien-${yeuCauId}`,
        },
      })),
      null,
    );
  } catch (e) {
    console.error("[hoan-tien] báo bước tiếp", e);
  }
}

export async function baoNguoiGui(userId: number, yeuCauId: number, tieuDe: string, noiDung: string): Promise<void> {
  try {
    await guiThongBao([{ userId, noiDung: { tieuDe, noiDung, url: "/hoan-tien", tag: `hoan-tien-${yeuCauId}` } }], null);
  } catch (e) {
    console.error("[hoan-tien] báo người gửi", e);
  }
}
