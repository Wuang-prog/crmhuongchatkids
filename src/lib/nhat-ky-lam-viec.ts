import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { vnDateString } from "@/lib/format";
import { cheLichSuMua, xemToanBoDon } from "@/lib/pham-vi-don";

/**
 * NHẬT KÝ LÀM VIỆC (29/09/2026 — chủ gửi ảnh CRM cũ: "ghi chú gần nhất cần lọc được để
 * biết 1 ngày nhân sự làm gì, kết quả như thế nào"). Nguồn: `lead_activities` do NGƯỜI ghi
 * (user_id có giá trị): ghi chú, chăm sóc, gọi, đổi trạng thái, lên đơn, tái mua. Bỏ các
 * dòng hệ thống tự viết thay người (cập nhật giá trị theo đơn giao, webhook trùng…).
 *
 * Quyền: admin/QL xem cả job; nhân viên chỉ nhật ký CỦA MÌNH.
 */

export const LOAI_VIEC = {
  ghi_chu: { ten: "Ghi chú / chăm sóc", types: ["note", "cham_soc"] },
  goi: { ten: "Gọi điện", types: ["goi"] },
  trang_thai: { ten: "Đổi trạng thái", types: ["doi_trang_thai"] },
  len_don: { ten: "Lên đơn", types: ["len_don"] },
  tai_mua: { ten: "Tái mua", types: ["tai_mua"] },
} as const;
export type LoaiViec = keyof typeof LOAI_VIEC;
const MOI_LOAI = Object.values(LOAI_VIEC).flatMap((l) => l.types as readonly string[]);

export type LocNhatKy = {
  tu: string; // YYYY-MM-DD (giờ VN)
  den: string;
  nhanVien: number | null;
  loaiKhach: "" | "telesale" | "cham_soc";
  loaiViec: LoaiViec | "";
  q: string;
  ganNhat: boolean; // chỉ ghi chú GẦN NHẤT mỗi khách trong khoảng
};

const NGAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Đọc bộ lọc từ URL, mặc định HÔM NAY, ghi chú gần nhất mỗi khách. */
export function docLoc(sp: Record<string, string | undefined>): LocNhatKy {
  const homNay = vnDateString();
  const tu = NGAY_RE.test(sp.tu ?? "") ? sp.tu! : homNay;
  const den = NGAY_RE.test(sp.den ?? "") ? sp.den! : tu;
  return {
    tu: tu <= den ? tu : den,
    den: tu <= den ? den : tu,
    nhanVien: Number(sp.nv) || null,
    loaiKhach: sp.lk === "telesale" || sp.lk === "cham_soc" ? sp.lk : "",
    loaiViec: sp.lv && sp.lv in LOAI_VIEC ? (sp.lv as LoaiViec) : "",
    q: (sp.q ?? "").trim().slice(0, 60),
    ganNhat: sp.tatCa !== "1",
  };
}

function dieuKien(projectId: number, user: Pick<User, "id" | "role">, loc: LocNhatKy): SQL {
  const tu = new Date(`${loc.tu}T00:00:00+07:00`);
  const den = new Date(`${loc.den}T23:59:59.999+07:00`);
  const types = loc.loaiViec ? (LOAI_VIEC[loc.loaiViec].types as readonly string[]) : MOI_LOAI;
  const phan: SQL[] = [
    sql`l.project_id = ${projectId}`,
    sql`a.created_at >= ${tu} and a.created_at <= ${den}`,
    sql`a.user_id is not null`,
    sql`a.type::text in (${sql.join(types.map((t) => sql`${t}`), sql`, `)})`,
    // Dòng hệ thống viết hộ người (không phải việc nhân viên làm).
    sql`not (a.type = 'note' and coalesce(a.content, '') ~ '^(Giá trị thật khi chốt|Webhook trùng|Khách cũ —|Tạo từ)')`,
    sql`coalesce(l.wholesale, false) = false`,
  ];
  // Nhân viên: chỉ nhật ký của mình. Admin/QL: lọc theo người được chọn.
  if (!xemToanBoDon(user)) phan.push(sql`a.user_id = ${user.id}`);
  else if (loc.nhanVien) phan.push(sql`a.user_id = ${loc.nhanVien}`);
  if (loc.loaiKhach === "cham_soc") phan.push(sql`l.resale_user_id is not null`);
  if (loc.loaiKhach === "telesale") phan.push(sql`l.resale_user_id is null`);
  if (loc.q.length >= 2) {
    const t = `%${loc.q}%`;
    phan.push(sql`(l.name ilike ${t} or l.phone ilike ${t} or a.content ilike ${t})`);
  }
  return sql.join(phan, sql` and `);
}

export type DongNhatKy = {
  id: number;
  leadId: number;
  loai: string;
  noiDung: string;
  luc: string;
  nhanVien: string;
  ten: string;
  sdt: string;
  nhan: string[];
  trangThai: string;
  ngayGiao: string | null;
  laChamSoc: boolean;
};

export async function docNhatKy(
  projectId: number,
  user: Pick<User, "id" | "role">,
  loc: LocNhatKy,
  gioiHan = 500,
  /** Bỏ qua N dòng đầu — phân trang (03/11/2026: trang 500 dòng nặng 3,9 MB, tải 2–9 giây). */
  boQua = 0,
): Promise<DongNhatKy[]> {
  const r = await db.execute<{
    id: number;
    lead_id: number;
    type: string;
    content: string | null;
    created_at: string;
    ten_nv: string | null;
    user_id: number;
    name: string;
    phone: string;
    nhan: string[] | null;
    status: string;
    assigned_at: string | null;
    resale_assigned_at: string | null;
    resale_user_id: number | null;
  }>(sql`
    select * from (
      select distinct on (${loc.ganNhat ? sql`a.lead_id` : sql`a.id`})
             a.id, a.lead_id, a.type::text as type, a.content, a.created_at, a.user_id,
             u.display_name as ten_nv, l.name, l.phone, l.nhan, l.status::text as status,
             l.assigned_at, l.resale_assigned_at, l.resale_user_id
      from lead_activities a
      join leads l on l.id = a.lead_id
      left join users u on u.id = a.user_id
      where ${dieuKien(projectId, user, loc)}
      order by ${loc.ganNhat ? sql`a.lead_id` : sql`a.id`}, a.created_at desc
    ) x
    order by created_at desc, id desc
    limit ${gioiHan} offset ${Math.max(0, Math.trunc(boQua))}`);
  const xemHet = xemToanBoDon(user);
  return r.rows.map((x) => ({
    id: x.id,
    leadId: x.lead_id,
    loai: x.type,
    // Nhân viên chỉ thấy dòng của mình; admin/QL xem nguyên (không che).
    noiDung: (xemHet || x.user_id === user.id ? x.content : cheLichSuMua(x.content)) ?? "",
    luc: new Date(x.created_at).toISOString(),
    nhanVien: x.ten_nv ?? "?",
    ten: x.name,
    sdt: x.phone,
    nhan: x.nhan ?? [],
    trangThai: x.status,
    ngayGiao: (x.resale_user_id ? x.resale_assigned_at : x.assigned_at)
      ? new Date((x.resale_user_id ? x.resale_assigned_at : x.assigned_at)!).toISOString()
      : null,
    laChamSoc: x.resale_user_id != null,
  }));
}

export type TongNhanVien = {
  userId: number;
  ten: string;
  soKhach: number;
  ghiChu: number;
  goi: number;
  doiTrangThai: number;
  lenDon: number;
  taiMua: number;
  chamXong: number;
};

/** Tổng hợp theo nhân viên trong khoảng (bỏ qua "gần nhất" — đếm MỌI việc). */
export async function tongTheoNhanVien(
  projectId: number,
  user: Pick<User, "id" | "role">,
  loc: LocNhatKy,
): Promise<TongNhanVien[]> {
  const r = await db.execute<{
    user_id: number;
    ten: string | null;
    so_khach: number;
    ghi_chu: number;
    goi: number;
    trang_thai: number;
    len_don: number;
    tai_mua: number;
    cham_xong: number;
  }>(sql`
    select a.user_id, max(u.display_name) as ten,
           count(distinct a.lead_id)::int as so_khach,
           count(*) filter (where a.type in ('note', 'cham_soc'))::int as ghi_chu,
           count(*) filter (where a.type = 'goi')::int as goi,
           count(*) filter (where a.type = 'doi_trang_thai')::int as trang_thai,
           count(*) filter (where a.type = 'len_don')::int as len_don,
           count(*) filter (where a.type = 'tai_mua')::int as tai_mua,
           count(*) filter (where a.type = 'cham_soc' and a.content like '%— Hoàn thành%')::int as cham_xong
    from lead_activities a
    join leads l on l.id = a.lead_id
    left join users u on u.id = a.user_id
    where ${dieuKien(projectId, user, { ...loc, loaiViec: "" })}
    group by a.user_id
    order by count(*) desc`);
  return r.rows.map((x) => ({
    userId: x.user_id,
    ten: x.ten ?? "?",
    soKhach: Number(x.so_khach),
    ghiChu: Number(x.ghi_chu),
    goi: Number(x.goi),
    doiTrangThai: Number(x.trang_thai),
    lenDon: Number(x.len_don),
    taiMua: Number(x.tai_mua),
    chamXong: Number(x.cham_xong),
  }));
}
