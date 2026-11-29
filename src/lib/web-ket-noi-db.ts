import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, projects } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import { isWholesalePhone } from "@/lib/wholesale";
import { hangHieuLuc } from "@/lib/hang-thanh-vien";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { noiVaoHoSo, timHoSoChinh, type KetQuaNoi } from "@/lib/mot-sdt";
import { slugJobCuaDoiTac, cheTen, tenSach, duoiSdt, ghiChuDonWeb, maStt, namVn, tenKhachWeb, vanChuyenCua, type DonWeb } from "@/lib/web-ket-noi";

/** Job nhận đơn web (mặc định HCMAB — Hương Chất Kids). */
export async function duAnWeb() {
  const slug = process.env.WEB_PROJECT_SLUG || "hcmab";
  return db.query.projects.findFirst({ where: eq(projects.slug, slug) });
}

/** Job nhận đơn web: đối tác được chỉ định đi job riêng; thiếu job đó thì về job web mặc định để không mất đơn. */
export async function duAnChoDon(doiTac: string) {
  const slug = slugJobCuaDoiTac(doiTac);
  if (slug) {
    const p = await db.query.projects.findFirst({ where: eq(projects.slug, slug) });
    if (p) return p;
    console.error("[web-don] không thấy job của đối tác", doiTac, slug);
  }
  return duAnWeb();
}

/**
 * ĐƠN WEB → KHÁCH MỚI trong hàng chờ (như lead landing): trạng thái "chờ chia", nhãn "Đơn
 * web", giá trị = tổng đơn, nhật ký ghi đủ sản phẩm / giảm / ship / thanh toán để nhân viên
 * lên đơn Nhanh (đơn này đi nguồn Nhanh "Web"). Web gửi lại cùng mã đơn (mất mạng rồi gửi bù)
 * → KHÔNG tạo trùng. Khoá theo SĐT như webhook landing.
 *
 * 08/11/2026 — MỘT SĐT MỘT HỒ SƠ: khách ĐÃ có hồ sơ (cùng 9 số cuối) → dòng đơn web là dòng PHỤ
 * (`gop_vao`), không vào hàng chờ; hồ sơ chính nhận nhật ký + báo người đang chăm (lib/mot-sdt.ts).
 */
export async function nhanDonWeb(
  d: DonWeb,
  projectId: number,
): Promise<{ leadId: number; moi: boolean; khachCu: boolean; noi?: KetQuaNoi | null }> {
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

    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sdt9:${projectId}:${duoiSdt(phone)}`}))`);
    const cu = await timHoSoChinh(tx, projectId, phone);
    const laSi = await isWholesalePhone(phone);
    // MÃ ĐƠN WEB trong tên khách (23/10/2026): "WEB2026/000001 Anh Tân" — số thứ tự theo job + năm,
    // cấp trong cùng transaction (đơn trùng mã HCK đã thoát ở trên nên không tốn số). Khách chỉ
    // để lại SĐT xin gọi lại KHÔNG phải đơn → không cấp số.
    let maWeb: string | null = null;
    if (d.loai !== "callback") {
      const nam = namVn();
      const r = await tx.execute<{ so: number }>(sql`
        insert into web_stt (project_id, nam, so) values (${projectId}, ${nam}, 1)
        on conflict (project_id, nam) do update set so = web_stt.so + 1
        returning so`);
      maWeb = maStt(nam, Number(r.rows[0].so));
    }
    const sanPham = d.sanPham.map((x) => `${x.ten} × ${x.sl}`).join("; ").slice(0, 300);
    const [tao] = await tx
      .insert(leads)
      .values({
        projectId,
        name: maWeb ? tenKhachWeb(maWeb, d.ten) : d.ten,
        phone,
        address: d.diaChi || null,
        product: sanPham || (d.loai === "callback" ? "Khách web xin gọi lại" : null),
        qty: d.sanPham.reduce((t, x) => t + x.sl, 0) || null,
        value: d.tong || null,
        nhan: [d.loai === "callback" ? "Web gọi lại" : "Đơn web", ...(d.doiTac ? [`Đối tác ${d.doiTac}`] : [])],
        sourceMeta: {
          tu_web: true,
          web_ma: d.ma,
          ...(maWeb ? { web_stt: maWeb } : {}),
          web_loai: d.loai,
          web_tong: d.tong,
          web_luc: d.luc,
          // Đủ chi tiết đơn (15/10/2026) — tab Đơn website (lib/don-web.ts) đọc lại không phải dò nhật ký.
          web_don: d,
          ...(cu ? { returning: true } : {}),
        },
        wholesale: laSi,
        gopVao: cu?.id ?? null,
        maDoiTac: d.doiTac || null,
        nguonDon: d.nguonDon || null,
      })
      .returning({ id: leads.id });
    await tx.insert(leadActivities).values([
      { leadId: tao.id, userId: null, type: "tao", content: `Tạo từ web huongchatkids.vn (${d.ma})` },
      { leadId: tao.id, userId: null, type: "note", content: ghiChuDonWeb(d) },
      ...(cu
        ? [{ leadId: tao.id, userId: null, type: "note" as const, content: `Khách cũ — gộp vào hồ sơ #${cu.id} (trạng thái: ${cu.status})` }]
        : []),
    ]);
    const tien = d.tong ? ` · ${d.tong.toLocaleString("vi-VN")}đ` : "";
    const noi = cu
      ? await noiVaoHoSo(tx, cu.id, {
          nguon: "web",
          ghiChu: d.loai === "callback" ? "khách web xin gọi lại" : `đơn web ${maWeb ?? d.ma}${tien} — ${sanPham || "xem tab Đơn website"}`,
          the: d.loai === "callback" ? "Web gọi lại" : "Đơn web",
          tieuDe: d.loai === "callback" ? "📞 Khách của bạn xin gọi lại (web)" : `🛒 Khách của bạn vừa đặt web${tien}`,
        })
      : null;
    return { leadId: cu?.id ?? tao.id, moi: true, khachCu: Boolean(cu), noi };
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
             where s.lead_id in (select id from k) and s.status = 'da_giao' and s.is_mock = false)
           + (select count(*) from don_mua_cu d where d.lead_id in (select id from k)) as so_don,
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

/**
 * ĐỊA CHỈ GIAO GẦN NHẤT của khách (01/10/2026 — web nhờ trả `kh.tinh / xa / diaChi` để tự điền
 * form Mua nhanh sau OTP). Lấy từ đơn Nhanh mới nhất có địa chỉ: `shippingAddress` ở
 * raw_response (đơn nhập từ Nhanh) hoặc raw_request (đơn CRM tạo). Nhanh lưu mã xã CŨ (v1)
 * → quy ra xã / tỉnh MỚI (34 tỉnh sau sáp nhập 2025) qua `nhanh_dia_gioi_moi`. Xã cũ bị tách
 * vào nhiều xã mới → để trống `xa` (không đoán). Không có đơn nào có địa chỉ → dùng
 * `leads.address` làm `diaChi`, `tinh`/`xa` trống (web đã hỗ trợ).
 */
async function diaChiGanNhat(
  dsDon: { raw_request: unknown; raw_response: unknown }[],
  diaChiLead: string | null,
): Promise<{ tinh: string; xa: string; diaChi: string }> {
  for (const d of dsDon) {
    for (const goc of [d.raw_response, d.raw_request]) {
      const a = (goc as { shippingAddress?: Record<string, unknown> } | null)?.shippingAddress;
      const duong = typeof a?.address === "string" ? a.address.trim() : "";
      if (!a || !duong) continue;
      const ward = Number(a.wardId);
      const city = Number(a.cityId);
      let tinh = "";
      let xa = "";
      if (Number.isInteger(ward) && ward > 0) {
        const r = await db.execute<{ xa_moi: string; tinh_moi: string }>(sql`
          select xa_moi, tinh_moi from nhanh_dia_gioi_moi where ward_id = ${ward}`);
        if (r.rows.length === 1) xa = r.rows[0].xa_moi;
        if (r.rows.length) tinh = r.rows[0].tinh_moi;
      }
      if (!tinh && Number.isInteger(city) && city > 0) {
        const r = await db.execute<{ tinh_moi: string }>(sql`
          select d.tinh_moi from nhanh_dia_gioi_moi d join nhanh_locations w on w.ward_id = d.ward_id
          where w.city_id = ${city} limit 1`);
        tinh = r.rows[0]?.tinh_moi ?? "";
      }
      return { tinh, xa, diaChi: duong };
    }
  }
  return { tinh: "", xa: "", diaChi: (diaChiLead ?? "").trim() };
}

// v3: name / totalAmount · v2 (đơn Nhanh cũ): productName / productMoney.
type DongSp = { name?: unknown; productName?: unknown; quantity?: unknown; price?: unknown; totalAmount?: unknown; productMoney?: unknown };
/** "Tên × SL, …" cho hàng bán và hàng tặng (dòng giá 0) của một đơn. */
function sanPhamVaQua(raw: { raw_request: unknown; raw_response: unknown }): { sanPham: string; qua: string } {
  const lay = (g: unknown): DongSp[] => {
    const o = g as Record<string, unknown> | null;
    for (const k of ["products", "productList"]) if (Array.isArray(o?.[k]) && (o![k] as unknown[]).length) return o![k] as DongSp[];
    return [];
  };
  const dong = lay(raw.raw_response).length ? lay(raw.raw_response) : lay(raw.raw_request);
  const ban: string[] = [];
  const qua: string[] = [];
  for (const p of dong) {
    const goc = typeof p.name === "string" && p.name.trim() ? p.name : p.productName;
    const ten = typeof goc === "string" ? goc.trim() : "";
    if (!ten) continue;
    const sl = Math.max(1, Math.round(Number(p.quantity) || 1));
    const tien = Number(p.totalAmount ?? p.productMoney ?? p.price) || 0;
    (tien > 0 ? ban : qua).push(`${ten} × ${sl}`);
  }
  return { sanPham: ban.join(", "), qua: qua.join(", ") };
}

/** COD / Chuyển khoản / COD + chuyển khoản — theo tiền thu hộ và tiền chuyển / cọc trên đơn. */
function thanhToanCua(d: { cod: string | null; raw_request: unknown; raw_response: unknown }): string {
  const pr = (d.raw_response as { payment?: Record<string, { amount?: unknown }> } | null)?.payment;
  const rq = (d.raw_request as { payment?: Record<string, unknown> } | null)?.payment;
  const ck =
    (Number(pr?.transfer?.amount) || 0) +
    (Number(pr?.deposit?.amount) || 0) +
    (Number(rq?.transferAmount) || 0) +
    (Number(rq?.depositAmount) || 0);
  const cod = Number(d.cod) || 0;
  if (cod > 0 && ck > 0) return "COD + Chuyển khoản";
  if (ck > 0) return "Chuyển khoản";
  return "COD";
}

/** Bản ĐẦY ĐỦ cho Apps Script (máy chủ ↔ máy chủ, sau OTP): tổng chi tiêu + địa chỉ + 10 đơn gần nhất. */
export async function hoSoChoWeb(projectId: number, sdt: string) {
  const t = await thongTinSdt(projectId, sdt);
  if (!t || !t.co) return { ok: true, co: false, kh: { sdt, tongChiTieu: 0, hang: "moi" }, donHang: [] };
  const duoi = duoiSdt(sdt);
  const [don, ld] = await Promise.all([
    db.execute<{
      ma: string | null;
      luc: string;
      tien: string | null;
      status: string;
      cod: string | null;
      raw_request: unknown;
      raw_response: unknown;
      carrier: string | null;
    }>(sql`
    select s.nhanh_order_id::text as ma, s.carrier, s.created_at as luc, s.cod_amount as tien, s.status::text as status,
           s.cod_amount as cod, s.raw_request, s.raw_response
    from shipping_orders s join leads l on l.id = s.lead_id
    where l.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null
      and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}
    order by s.created_at desc limit 10`),
    db.execute<{ address: string | null }>(sql`
      select address from leads
      where project_id = ${projectId} and coalesce(address, '') <> ''
        and right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}
      order by created_at desc limit 1`),
  ]);
  const dc = await diaChiGanNhat(don.rows, ld.rows[0]?.address ?? null);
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
      // Tên sạch (bỏ mã nội bộ) — web tự điền form sau OTP (01/10/2026).
      ten: tenSach(t.ten),
      tongChiTieu: t.tong,
      soDon: t.soDon,
      hang: t.hang?.khoa ?? "moi",
      giam: t.hang?.giam ?? 0,
      // 01/10/2026 — web tự điền form Mua nhanh sau OTP. CRM không thu email → luôn "".
      tinh: dc.tinh,
      xa: dc.xa,
      diaChi: dc.diaChi,
      email: "",
    },
    donHang: don.rows.map((x) => ({
      ma: x.ma,
      ngay: new Date(x.luc).toISOString(),
      tien: Number(x.tien ?? 0),
      trangThai: TT[x.status] ?? x.status,
      ...sanPhamVaQua(x),
      thanhToan: thanhToanCua(x),
      // 26/11/2026 — đơn vị vận chuyển theo Nhanh ("Tự vận chuyển", "JT Express"…), "" khi chưa rõ.
      vanChuyen: vanChuyenCua(x),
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
