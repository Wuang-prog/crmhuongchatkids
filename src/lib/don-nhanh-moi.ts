import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import { listNhanhOrders, mapNhanhStatus, type NhanhCred, type NhanhOrderRow } from "@/lib/nhanh";
import { addDaysStr, normPhone, parseVn, vnDateStr } from "@/lib/nhanh-sync-utils";
import { buildNhanhImportNote, extractNhanhProductNames, pickLeadForPhone } from "@/lib/nhanh-import-success";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { dungTraCuu } from "@/lib/nhan-su-ban-hang";
import { chonDonCanNhap } from "@/lib/don-nhanh-moi-loc";
import { wholesalePhoneSet } from "@/lib/wholesale";
import { cacJobDungNhanh, laChuCuaHang } from "@/lib/nhanh-cred";
import { maTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { luuDonSan } from "@/lib/don-san";

// ════════════════════════════════════════════════════════════════════════════
// NHẬP ĐƠN LÊN THẲNG TRÊN NHANH NGAY KHI TẠO (02/10/2026 — xem lib/don-nhanh-moi-loc.ts).
//
// Chỉ THÊM dòng `shipping_orders` cho đơn chưa có; sau đó mọi việc đi đường cũ:
//   · trạng thái: cron sync-order-status (hỏi mọi đơn chưa kết thúc, kể cả created_by null);
//   · giao xong: import-nhanh-success 2h sáng thấy đơn đã có → cập nhật + tóm tắt lịch sử
//     mua lên lead, đặt delivered_at (vào hàng chờ chăm sóc như trước).
// Dòng ghi đúng dạng import-success (created_by null, raw = dòng v3) để tiền hàng
// (tien-hang-don.ts) và "đơn của tôi" (pham-vi-don.ts, theo tên NV Nhanh) tính y như cũ.
// ════════════════════════════════════════════════════════════════════════════

/** Quét đơn tạo trong N ngày gần nhất (hôm nay tính là 1). */
const SO_NGAY_QUET = 3;
/** Trần trang/lượt (100 đơn/trang) — Nhanh chặn tốc độ gắt. */
const TRAN_TRANG = 10;
/** Quét bù nhiều ngày: chia khung 10 ngày (mỗi khung tối đa TRAN_TRANG trang). */
const KHUNG_NGAY = 10;

function appOrderIdCua(raw: unknown): string | undefined {
  const ch = (raw as { channel?: { appOrderId?: unknown } } | null)?.channel;
  if (!ch || typeof ch !== "object") return undefined;
  return ch.appOrderId == null ? "" : String(ch.appOrderId);
}

export type KetQuaDonNhanhMoi = { quet: number; nhap: number; khachMoi: number; san?: number; boQua?: string };

export async function nhapDonNhanhMoi(
  projectId: number,
  cred: NhanhCred & { dungChung?: boolean },
  /** Số ngày quét (mặc định SO_NGAY_QUET). Quét bù: `?soNgay=` ở route cron. */
  soNgay = SO_NGAY_QUET,
  /** Chủ cửa hàng (laChuCuaHang): ghi luôn đơn sàn Shopee từ danh sách vừa tải (lib/don-san.ts). */
  chuCuaHang = false,
): Promise<KetQuaDonNhanhMoi> {
  // Cửa hàng Nhanh RIÊNG của job (HC COS, 05/10/2026): mọi đơn của cửa hàng là của job →
  // nhập hết, không đợi khai tên NV (xem don-nhanh-moi-loc.ts). Cửa hàng chung giữ luật cũ.
  // 10/10/2026 — chủ: "tình trạng đơn hàng chưa khớp Nhanh". Đo 45 ngày: HCMAB thiếu 99 đơn, HC COS 33
  // — đơn gõ tay trên Nhanh của tên NV CHƯA nối, đơn quá cửa sổ 3 ngày, đơn huỷ/hoàn. CHỦ cửa hàng
  // (laChuCuaHang) nay nhận MỌI tên NV và cả đơn huỷ/hoàn; đơn vẫn chỉ tính doanh số cho người khi
  // tên NV đã nối (chuDon). HC3DO dùng chung cửa hàng HCMAB vẫn theo luật tên đã nối.
  let tenDaNoi: Set<string> | null = null;
  let chuaNoiTen = false;
  if (cred.dungChung !== false && !chuCuaHang) {
    const tra = dungTraCuu(await docNhanSuBanHang(projectId));
    chuaNoiTen = tra.theoNhanh.size === 0;
    if (chuaNoiTen && !chuCuaHang) return { quet: 0, nhap: 0, khachMoi: 0, boQua: "chua_noi_ten_nhanh" };
    tenDaNoi = new Set(tra.theoNhanh.keys());
  }

  const homNay = vnDateStr(new Date());
  const tatCa: NhanhOrderRow[] = [];
  for (let lui = 0; lui < Math.max(1, soNgay); lui += KHUNG_NGAY) {
    const den = addDaysStr(homNay, -lui);
    const tu = addDaysStr(homNay, -Math.min(soNgay, lui + KHUNG_NGAY) + 1);
    for (let trang = 1, tong = 1; trang <= tong && trang <= TRAN_TRANG; trang++) {
      const r = await listNhanhOrders(tu, den, trang, 100, undefined, cred);
      tong = r.totalPages;
      tatCa.push(...r.orders);
    }
  }
  if (tatCa.length === 0) return { quet: 0, nhap: 0, khachMoi: 0 };
  const san = chuCuaHang ? await luuDonSan(projectId, tatCa) : 0;
  if (chuaNoiTen) return { quet: tatCa.length, nhap: 0, khachMoi: 0, san, boQua: "chua_noi_ten_nhanh" };

  const theoId = new Map(tatCa.map((o) => [o.id, o]));
  const daCo = new Set(
    (
      await db
        .select({ id: shippingOrders.nhanhOrderId })
        .from(shippingOrders)
        .where(inArray(shippingOrders.nhanhOrderId, [...theoId.keys()].filter(Boolean)))
    ).map((r) => r.id!),
  );
  const can = chonDonCanNhap(
    tatCa.map((o) => ({
      id: o.id,
      saleName: o.saleName,
      customerMobile: o.customerMobile,
      createdDateTime: o.createdDateTime,
      trangThai: mapNhanhStatus(o.statusCode || o.statusName),
      appOrderId: appOrderIdCua(o.raw),
    })),
    tenDaNoi,
    daCo,
    new Date(),
    chuCuaHang,
  ).map((d) => theoId.get(d.id)!);
  if (can.length === 0) return { quet: tatCa.length, nhap: 0, khachMoi: 0, san };

  const soKhachSi = await wholesalePhoneSet(can.map((o) => o.customerMobile));
  let nhap = 0;
  let khachMoi = 0;

  // Cùng khoá với import-success: hai đường không cùng lúc ghi một đơn.
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(732001)`);
    const daCoTrongKhoa = new Set(
      (
        await tx
          .select({ id: shippingOrders.nhanhOrderId })
          .from(shippingOrders)
          .where(inArray(shippingOrders.nhanhOrderId, can.map((o) => o.id)))
      ).map((r) => r.id!),
    );
    // Khớp 9 số cuối: SĐT lead cũ có thể lưu dạng 84…/có dấu cách; so lại bằng normPhone bên dưới.
    const duoi = [...new Set(can.map((o) => normPhone(o.customerMobile).slice(-9)))];
    const leadCu = await tx
      .select({ id: leads.id, phone: leads.phone, status: leads.status, createdAt: leads.createdAt })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, projectId),
          // Hồ sơ phụ (một SĐT một hồ sơ — lib/mot-sdt.ts) không nhận đơn.
          isNull(leads.gopVao),
          sql`right(regexp_replace(${leads.phone}, '\\D', '', 'g'), 9) in (${sql.join(duoi.map((d) => sql`${d}`), sql`, `)})`,
        ),
      );

    for (const o of can) {
      if (daCoTrongKhoa.has(o.id)) continue;
      const phone = normPhone(o.customerMobile);
      const trangThai = mapNhanhStatus(o.statusCode || o.statusName);
      const taoLuc = parseVn(o.createdDateTime) ?? new Date();
      const pay = ((o.raw as { payment?: Record<string, unknown> })?.payment ?? {}) as Record<string, unknown>;
      const cod = Number(pay.codAmount ?? NaN);
      const tienCod = Number.isFinite(cod) ? cod : Math.max(0, o.calcTotalMoney - o.moneyDeposit - o.moneyTransfer);
      const ghiChu = buildNhanhImportNote(o, tienCod);
      const daGiao = trangThai === "da_giao";
      // Đơn huỷ / hoàn: chỉ để Tình trạng đơn khớp Nhanh — KHÔNG nâng khách lên "đã lên đơn",
      // khách mới thì vào hàng chờ với nhãn "Khách Nhanh chưa mua".
      const huyHoan = trangThai === "huy" || trangThai === "tra_hang";
      const giaoLuc = daGiao ? (parseVn(o.deliveryDate, true) ?? taoLuc) : null;

      const hit = pickLeadForPhone(
        leadCu.filter((l) => normPhone(l.phone) === phone).map((l) => ({ leadId: l.id, status: l.status, createdAt: l.createdAt })),
        taoLuc,
      );
      let leadId = hit?.leadId ?? null;
      if (leadId == null) {
        const [moi] = await tx
          .insert(leads)
          .values({
            projectId,
            name: (o.customerName || "Khách Nhanh").trim(),
            phone,
            address: o.customerAddress,
            product: extractNhanhProductNames(o.raw),
            qty: 1,
            value: o.calcTotalMoney > 0 ? o.calcTotalMoney : tienCod,
            realValue: tienCod > 0 ? tienCod : o.calcTotalMoney,
            status: huyHoan ? "cho_chia" : "len_don",
            ...(huyHoan ? { nhan: ["Khách Nhanh chưa mua"] } : {}),
            wholesale: soKhachSi.has(phone),
            createdAt: taoLuc,
            closedAt: huyHoan ? null : taoLuc,
            deliveredAt: giaoLuc,
            note: ghiChu,
            sourceMeta: {
              imported: true,
              nhanh_import: true,
              nhanh_tao_don: true,
              nhanh_order_id: o.id,
              nhanh_order_ids: [o.id],
              nhanh_sale: o.saleName || null,
              nhanh_source: o.trafficSourceName || null,
              nhanh_created: o.createdDateTime || null,
            },
          })
          .returning({ id: leads.id });
        leadId = moi.id;
        khachMoi++;
        leadCu.push({ id: moi.id, phone, status: huyHoan ? "cho_chia" : "len_don", createdAt: taoLuc });
        await tx.insert(leadActivities).values({
          leadId,
          userId: null,
          type: "tao",
          content: `Tạo từ đơn lên trên Nhanh (${o.saleName}, ${phone})`,
        });
      } else if (hit && !huyHoan && hit.status !== "chot" && hit.status !== "len_don" && taoLuc >= hit.createdAt) {
        // Giống luồng bấm "Lên đơn" trong CRM: khách đã có đơn thì lead lên `len_don`.
        // Đơn CŨ HƠN lead (khách mua trước, nay nhắn page lại — quét bù) chỉ gắn làm lịch sử
        // mua, KHÔNG kéo lead mới ra khỏi hàng chờ (05/10/2026).
        await tx
          .update(leads)
          .set({ status: "len_don", closedAt: sql`coalesce(${leads.closedAt}, ${taoLuc})`, updatedAt: new Date() })
          .where(eq(leads.id, leadId));
        await tx.insert(leadActivities).values({
          leadId,
          userId: null,
          type: "doi_trang_thai",
          content: `Có đơn lên trên Nhanh (${o.saleName}) — nâng "${hit.status}" → "len_don".`,
        });
        hit.status = "len_don";
      }

      await tx.insert(shippingOrders).values({
        leadId,
        projectId,
        nhanhOrderId: o.id,
        carrier: o.carrierName,
        status: trangThai,
        nhanhTrangThai: maTrangThaiNhanh(o.raw),
        codAmount: tienCod,
        customerName: o.customerName || "—",
        customerMobile: phone,
        customerAddress: o.customerAddress,
        note: ghiChu,
        isMock: false,
        rawResponse: { ...(o.raw as object), _v3: null },
        createdBy: null,
        createdAt: taoLuc,
        shippedAt: giaoLuc,
        updatedAt: new Date(),
      });
      await tx.insert(leadActivities).values({ leadId, userId: null, type: "len_don", content: ghiChu });
      // Khách đặt lại SAU lúc bị chuyển kho loại → tự ra khỏi kho (lib/kho-loai.ts).
      if (!huyHoan)
        await tx.execute(sql`
          with ra as (
            update leads set kho_loai_luc = null, kho_loai_ly_do = null, kho_loai_boi = null, updated_at = now()
            where id = ${leadId} and kho_loai_luc is not null and kho_loai_luc < ${taoLuc}
            returning id)
          insert into lead_activities (lead_id, user_id, type, content)
          select id, null, 'note', 'Tự ra khỏi kho loại — khách có đơn Nhanh mới.' from ra`);
      if (giaoLuc) {
        await tx
          .update(leads)
          .set({ deliveredAt: sql`coalesce(${leads.deliveredAt}, ${giaoLuc})`, updatedAt: new Date() })
          .where(eq(leads.id, leadId));
      }
      daCoTrongKhoa.add(o.id);
      nhap++;
    }
  });

  return { quet: tatCa.length, nhap, khachMoi, san };
}

/**
 * GỌI TỪ WEBHOOK (02/10/2026): Nhanh báo có đơn mà CRM chưa có → quét nhập ngay. Webhook bắn
 * dồn (một đơn vài sự kiện) → gộp: đang chạy thì chỉ hẹn THÊM MỘT lượt sau cùng, không chồng.
 */
const g = globalThis as unknown as { __nhapDonMoi?: { dang: Promise<void> | null; lai: boolean } };
export function keuNhapDonNhanhMoi(): Promise<void> {
  const st = (g.__nhapDonMoi ??= { dang: null, lai: false });
  if (st.dang) {
    st.lai = true;
    return st.dang;
  }
  st.dang = (async () => {
    do {
      st.lai = false;
      for (const j of await cacJobDungNhanh()) {
        await nhapDonNhanhMoi(j.projectId, j.cauHinh, SO_NGAY_QUET, laChuCuaHang(j.slug, j.cauHinh)).catch((e) =>
          console.error(`[nhap don nhanh moi] job ${j.projectId} lỗi:`, e),
        );
      }
    } while (st.lai);
  })().finally(() => {
    st.dang = null;
  });
  return st.dang;
}
