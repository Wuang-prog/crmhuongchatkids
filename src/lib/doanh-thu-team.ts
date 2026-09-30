import "server-only";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { mucTieuCaNhan, nhomBanHang, type User } from "@/db/schema";
import { chuDon, chuanHoaTen, dungTraCuu, phanTram, type DongNhanSu } from "@/lib/nhan-su-ban-hang";
import { docNhanSuBanHang, soLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { donTinhDoanhThuSql, dongSpSql, slDongSql, tienDongSql, tenDongSql } from "@/lib/tien-hang-don";
import { mucTieuCuaKy, thangCuaKy, type Ky } from "@/lib/ky-loc";

// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD SALE PAGE + DOANH THU TEAM (01/10/2026 — chủ yêu cầu cho Sale page).
//
// CÙNG nguồn số với tab Sale & CSKH và Dashboard (lib/so-lieu-ban-hang.ts): doanh thu =
// tiền hàng đơn Nhanh LÊN trong kỳ, trừ huỷ/hoàn ("đơn thành công"); đơn thuộc về ai theo
// `chuDon` (đơn CRM tạo → người bấm; đơn lên thẳng Nhanh → tên NV Nhanh). Tin nhắn nhận =
// hội thoại có THẺ TÊN người đó, có tin khách trong kỳ. Hiệu suất = đơn / tin nhắn.
// ════════════════════════════════════════════════════════════════════════════

export type SoNguoi = {
  id: number;
  ten: string;
  nhom: "sale" | "cskh";
  teamId: number | null;
  userId: number | null;
  dangLam: boolean;
  doanhThu: number;
  soDon: number;
  /** Sale: tin nhắn (hội thoại) nhận · CSKH: khách được giao chăm. */
  tinNhan: number;
  hieuSuat: number | null;
  soLuongSp: number;
  mucTieu: number | null;
  dat: number | null;
};

export type SoTeam = {
  id: number | null;
  ten: string;
  thanhVien: SoNguoi[];
  doanhThu: number;
  soDon: number;
  tinNhan: number;
  hieuSuat: number | null;
  soLuongSp: number;
  mucTieu: number | null;
  dat: number | null;
};

/** Chuẩn hoá tên NV Nhanh phía SQL — khớp `chuanHoaTen` (như lib/pham-vi-don.ts). */
function tenNvSql(a: string): SQL {
  return sql`lower(regexp_replace(btrim(normalize(coalesce(${sql.raw(`${a}.raw_response`)}->'info'->>'saleName', ''), NFC)), '\\s+', ' ', 'g'))`;
}

/**
 * SQL "đơn (alias `a`) của những người này" — đúng luật `chuDon`: đơn CRM tạo theo tài
 * khoản bấm, đơn Nhanh theo tên NV. Không ai → false.
 */
export function dkDonCuaNguoi(ds: Pick<DongNhanSu, "userId" | "tenNhanh">[], a: string, userIdLe?: number): SQL {
  const ids = [...new Set([...ds.map((d) => d.userId), userIdLe].filter((x): x is number => x != null))];
  const ten = [...new Set(ds.flatMap((d) => d.tenNhanh.map(chuanHoaTen)).filter(Boolean))];
  const col = (c: string) => sql.raw(`${a}.${c}`);
  const phan: SQL[] = [];
  if (ids.length) phan.push(sql`${col("created_by")} in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  if (ten.length)
    phan.push(sql`(${col("created_by")} is null and ${tenNvSql(a)} in (${sql.join(ten.map((t) => sql`${t}`), sql`, `)}))`);
  return phan.length ? sql`(${sql.join(phan, sql` or `)})` : sql`false`;
}

/** Sản phẩm của các đơn thỏa `dk` trong kỳ: tên, số lượng, tiền (sau CK) — nhiều tiền trước. */
export async function sanPhamCuaDon(
  projectId: number,
  ky: Pick<Ky, "from" | "to">,
  user: Pick<User, "role">,
  dk: SQL,
): Promise<{ ten: string; soLuong: number; tien: number }[]> {
  const r = await db.execute<{ ten: string; sl: string; tien: string }>(sql`
    select coalesce(${tenDongSql("p")}, '(không tên)') as ten,
           sum(${slDongSql("p")}) as sl,
           sum(${tienDongSql("s", "p")}) as tien
    from shipping_orders s
    cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
    where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)} and ${dk}
    group by 1
    order by 3 desc, 2 desc
    limit 200`);
  return r.rows.map((x) => ({ ten: x.ten, soLuong: Number(x.sl ?? 0), tien: Number(x.tien ?? 0) }));
}

/** Mục tiêu của kỳ cho từng người (quy từ mục tiêu tháng — lib/ky-loc.ts). */
async function mucTieuTheoNguoi(projectId: number, ky: Ky): Promise<Map<number, number | null>> {
  const thang = thangCuaKy(ky).map((t) => t.thang);
  const rows = await db
    .select({ nhanSuId: mucTieuCaNhan.nhanSuId, thang: mucTieuCaNhan.thang, doanhThu: mucTieuCaNhan.doanhThu })
    .from(mucTieuCaNhan)
    .where(and(eq(mucTieuCaNhan.projectId, projectId), inArray(mucTieuCaNhan.thang, thang)));
  const theo = new Map<number, Map<string, number>>();
  for (const r of rows) {
    const m = theo.get(r.nhanSuId) ?? new Map<string, number>();
    m.set(r.thang, r.doanhThu);
    theo.set(r.nhanSuId, m);
  }
  const ra = new Map<number, number | null>();
  for (const [id, m] of theo) ra.set(id, mucTieuCuaKy(ky, m));
  return ra;
}

/** Số lượng sản phẩm bán theo người (một truy vấn, gom theo người bấm / tên NV Nhanh). */
async function soLuongSpTheoNguoi(
  projectId: number,
  ky: Ky,
  user: Pick<User, "role">,
  ds: DongNhanSu[],
): Promise<Map<number, number>> {
  const tra = dungTraCuu(ds);
  const r = await db.execute<{ created_by: number | null; ten_nhanh: string | null; sl: string }>(sql`
    select s.created_by,
           case when s.created_by is null then s.raw_response->'info'->>'saleName' end as ten_nhanh,
           sum(${slDongSql("p")}) as sl
    from shipping_orders s
    cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
    where ${donTinhDoanhThuSql("s", projectId, ky.from, ky.to, user)}
    group by 1, 2`);
  const ra = new Map<number, number>();
  for (const x of r.rows) {
    const chu = chuDon(tra, { createdBy: x.created_by, tenNhanh: x.ten_nhanh });
    if (chu != null) ra.set(chu, (ra.get(chu) ?? 0) + Number(x.sl ?? 0));
  }
  return ra;
}

export async function docTeam(projectId: number) {
  return db
    .select({ id: nhomBanHang.id, ten: nhomBanHang.ten, thuTu: nhomBanHang.thuTu })
    .from(nhomBanHang)
    .where(eq(nhomBanHang.projectId, projectId))
    .orderBy(asc(nhomBanHang.thuTu), asc(nhomBanHang.id));
}

/** Số của MỌI người trong bảng nhân sự của job, cho kỳ `ky`. */
export async function soLieuMoiNguoi(
  projectId: number,
  ky: Ky,
  user: Pick<User, "role">,
): Promise<{ ds: DongNhanSu[]; nguoi: SoNguoi[]; tongJob: { soDon: number; doanhThu: number } }> {
  const ds = await docNhanSuBanHang(projectId);
  const [so, mt, sl] = await Promise.all([
    soLieuBanHang(projectId, ky.from, ky.to, user),
    mucTieuTheoNguoi(projectId, ky),
    soLuongSpTheoNguoi(projectId, ky, user, ds),
  ]);
  const sale = new Map(so.sale.map((r) => [r.id, r]));
  const cskh = new Map(so.cskh.map((r) => [r.id, r]));
  const nguoi: SoNguoi[] = ds.map((d) => {
    const s = sale.get(d.id);
    const c = cskh.get(d.id);
    const doanhThu = s?.doanhThu ?? c?.doanhThu ?? 0;
    const soDon = s?.soDon ?? c?.soDon ?? 0;
    const tinNhan = d.nhom === "sale" ? (s?.messNhan ?? 0) : (c?.nhan ?? 0);
    const mucTieu = mt.get(d.id) ?? null;
    return {
      id: d.id,
      ten: d.ten,
      nhom: d.nhom,
      teamId: d.teamId ?? null,
      userId: d.userId,
      dangLam: d.dangLam,
      doanhThu,
      soDon,
      tinNhan,
      hieuSuat: phanTram(soDon, tinNhan),
      soLuongSp: sl.get(d.id) ?? 0,
      mucTieu,
      dat: mucTieu ? phanTram(doanhThu, mucTieu) : null,
    };
  });
  return { ds, nguoi, tongJob: so.tongDon };
}

function gomTeam(id: number | null, ten: string, tv: SoNguoi[]): SoTeam {
  const cong = (f: (x: SoNguoi) => number) => tv.reduce((t, x) => t + f(x), 0);
  const coMt = tv.some((x) => x.mucTieu != null);
  const mucTieu = coMt ? cong((x) => x.mucTieu ?? 0) : null;
  const doanhThu = cong((x) => x.doanhThu);
  const soDon = cong((x) => x.soDon);
  const tinNhan = cong((x) => x.tinNhan);
  return {
    id,
    ten,
    thanhVien: [...tv].sort((a, b) => b.doanhThu - a.doanhThu || b.soDon - a.soDon),
    doanhThu,
    soDon,
    tinNhan,
    hieuSuat: phanTram(soDon, tinNhan),
    soLuongSp: cong((x) => x.soLuongSp),
    mucTieu,
    dat: mucTieu ? phanTram(doanhThu, mucTieu) : null,
  };
}

/** Báo cáo theo team. Người đã nghỉ mà kỳ này không có số thì không chiếm dòng. */
export async function baoCaoTeam(projectId: number, ky: Ky, user: Pick<User, "role">) {
  const [teams, { nguoi, tongJob }] = await Promise.all([docTeam(projectId), soLieuMoiNguoi(projectId, ky, user)]);
  const hien = nguoi.filter((n) => n.dangLam || n.doanhThu > 0 || n.soDon > 0 || n.tinNhan > 0);
  const ds = teams.map((t) => gomTeam(t.id, t.ten, hien.filter((n) => n.teamId === t.id)));
  const idTeam = new Set(teams.map((t) => t.id));
  const le = hien.filter((n) => n.teamId == null || !idTeam.has(n.teamId));
  return { teams: ds, chuaVaoNhom: le.length ? gomTeam(null, "Chưa vào nhóm", le) : null, tongJob, nguoi };
}
