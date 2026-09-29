import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, projects } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import { isWholesalePhone } from "@/lib/wholesale";
import { hangHieuLuc } from "@/lib/hang-thanh-vien";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { cheTen, duoiSdt, ghiChuDonWeb, type DonWeb } from "@/lib/web-ket-noi";

/** Job nhận đơn web (mặc định HCMAB — Hương Chất Kids). */
export async function duAnWeb() {
  const slug = process.env.WEB_PROJECT_SLUG || "hcmab";
  return db.query.projects.findFirst({ where: eq(projects.slug, slug) });
}

/**
 * ĐƠN WEB → KHÁCH MỚI trong hàng chờ (như lead landing): trạng thái "chờ chia", nhãn "Đơn
 * web", giá trị = tổng đơn, nhật ký ghi đủ sản phẩm / giảm / ship / thanh toán để nhân viên
 * lên đơn Nhanh (đơn này đi nguồn Nhanh "Web"). Web gửi lại cùng mã đơn (mất mạng rồi gửi bù)
 * → KHÔNG tạo trùng. Khoá theo SĐT như webhook landing.
 */
export async function nhanDonWeb(
  d: DonWeb,
  projectId: number,
): Promise<{ leadId: number; moi: boolean; khachCu: boolean }> {
  const phone = normalizePhone(d.sdt);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`lead:${projectId}:${phone}`}))`);
    const trung = await tx.query.leads.findFirst({
      where: and(
        eq(leads.projectId, projectId),
        sql`${leads.sourceMeta}->>'web_ma' = ${d.ma}`,
      ),
      columns: { id: true },
    });
    if (trung) return { leadId: trung.id, moi: false, khachCu: false };

    const cu = await tx.query.leads.findFirst({
      where: and(eq(leads.projectId, projectId), eq(leads.phone, phone)),
      orderBy: desc(leads.createdAt),
      columns: { id: true, status: true },
    });
    const laSi = await isWholesalePhone(phone);
    const sanPham = d.sanPham.map((x) => `${x.ten} × ${x.sl}`).join("; ").slice(0, 300);
    const [tao] = await tx
      .insert(leads)
      .values({
        projectId,
        name: d.ten,
        phone,
        address: d.diaChi || null,
        product: sanPham || (d.loai === "callback" ? "Khách web xin gọi lại" : null),
        qty: d.sanPham.reduce((t, x) => t + x.sl, 0) || null,
        value: d.tong || null,
        nhan: [d.loai === "callback" ? "Web gọi lại" : "Đơn web"],
        sourceMeta: {
          tu_web: true,
          web_ma: d.ma,
          web_loai: d.loai,
          web_tong: d.tong,
          web_luc: d.luc,
          ...(cu ? { returning: true } : {}),
        },
        wholesale: laSi,
      })
      .returning({ id: leads.id });
    await tx.insert(leadActivities).values([
      { leadId: tao.id, userId: null, type: "tao", content: `Tạo từ web huongchatkids.vn (${d.ma})` },
      { leadId: tao.id, userId: null, type: "note", content: ghiChuDonWeb(d) },
      ...(cu
        ? [{ leadId: tao.id, userId: null, type: "note" as const, content: `Khách cũ — từng có lead #${cu.id} (trạng thái: ${cu.status})` }]
        : []),
    ]);
    return { leadId: tao.id, moi: true, khachCu: Boolean(cu) };
  });
}

/**
 * Tổng đã mua + số đơn đã giao + tên mới nhất của MỘT SĐT (gộp mọi hồ sơ cùng 9 số cuối).
 * `tong_mua` là cột đã tính sẵn (lib/hang-thanh-vien.ts) — mọi hồ sơ cùng số có cùng giá trị.
 */
export async function thongTinSdt(projectId: number, sdt: string) {
  const duoi = duoiSdt(sdt);
  if (!duoi) return null;
  const r = await db.execute<{ tong: string | null; ghi_de: string | null; so_don: string | null; ten: string | null; co: boolean }>(sql`
    with k as (
      select id, name, tong_mua, hang_tv_ghi_de, created_at from leads
      where project_id = ${projectId}
        and right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}
    )
    select (select max(tong_mua) from k) as tong,
           (select max(hang_tv_ghi_de) from k) as ghi_de,
           (select count(*) from shipping_orders s
             where s.lead_id in (select id from k) and s.status = 'da_giao' and s.is_mock = false) as so_don,
           (select name from k order by created_at desc limit 1) as ten,
           exists (select 1 from k) as co`);
  const x = r.rows[0];
  if (!x?.co) return { co: false as const };
  const tong = Number(x.tong ?? 0);
  return { co: true as const, tong, soDon: Number(x.so_don ?? 0), ten: x.ten ?? "", hang: hangHieuLuc(tong, x.ghi_de, await layDsHangTv()) };
}

/** Bản RÚT GỌN cho web công khai: không tiền, không địa chỉ, tên đã che. */
export async function hangChoWeb(projectId: number, sdt: string) {
  const t = await thongTinSdt(projectId, sdt);
  if (!t || !t.co) return { ok: true, co: false, hang: { key: "moi", label: "Khách mới", discount: 0 } };
  return {
    ok: true,
    co: true,
    ten: cheTen(t.ten),
    soDon: t.soDon,
    hang: t.hang
      ? { key: t.hang.khoa, label: t.hang.ten, discount: t.hang.giam }
      : { key: "moi", label: "Khách mới", discount: 0 },
  };
}

/** Bản ĐẦY ĐỦ cho Apps Script (máy chủ ↔ máy chủ, sau OTP): tổng chi tiêu + 10 đơn gần nhất. */
export async function hoSoChoWeb(projectId: number, sdt: string) {
  const t = await thongTinSdt(projectId, sdt);
  if (!t || !t.co) return { ok: true, co: false, kh: { sdt, tongChiTieu: 0, hang: "moi" }, donHang: [] };
  const duoi = duoiSdt(sdt);
  const don = await db.execute<{ ma: string | null; luc: string; tien: string | null; status: string }>(sql`
    select s.nhanh_order_id::text as ma, s.created_at as luc, s.cod_amount as tien, s.status::text as status
    from shipping_orders s join leads l on l.id = s.lead_id
    where l.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null
      and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}
    order by s.created_at desc limit 10`);
  const TT: Record<string, string> = {
    cho_xac_nhan: "Chờ xác nhận",
    da_xac_nhan: "Đã xác nhận",
    dang_giao: "Đang giao",
    da_giao: "Đã giao",
    tra_hang: "Hoàn",
    huy: "Đã huỷ",
  };
  return {
    ok: true,
    co: true,
    kh: {
      sdt,
      ten: t.ten,
      tongChiTieu: t.tong,
      soDon: t.soDon,
      hang: t.hang?.khoa ?? "moi",
      giam: t.hang?.giam ?? 0,
    },
    donHang: don.rows.map((x) => ({
      ma: x.ma,
      ngay: new Date(x.luc).toISOString(),
      tien: Number(x.tien ?? 0),
      trangThai: TT[x.status] ?? x.status,
    })),
  };
}

/** Chặn tra dồn dập theo IP (bộ nhớ tiến trình): tối đa `toiDa` lần / `cuaSoMs`. */
const g = globalThis as { __webRate?: Map<string, number[]> };
const nho: Map<string, number[]> = (g.__webRate ??= new Map());
export function quaGioiHan(khoa: string, toiDa = 30, cuaSoMs = 10 * 60_000): boolean {
  const bay = Date.now();
  const ds = (nho.get(khoa) ?? []).filter((t) => bay - t < cuaSoMs);
  ds.push(bay);
  nho.set(khoa, ds);
  if (nho.size > 5000) for (const [k, v] of nho) if (!v.some((t) => bay - t < cuaSoMs)) nho.delete(k);
  return ds.length > toiDa;
}
