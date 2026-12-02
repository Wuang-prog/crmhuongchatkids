"use server";

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  leadActivities,
  leads,
  nhanhProducts,
  nhanhSettings,
  shippingOrders,
  users,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { customerTag } from "@/lib/customer-tag";
import { nhanCtvNhanh, nhanUpsaleNhanh } from "@/lib/don-ctv";
import { donWebDeUpsale } from "@/lib/upsale";
import { moTaDongUpsale, tinhTienUpsale } from "@/lib/upsale-thuan";
import { blockedWholesale } from "@/lib/wholesale";
import { getMemberProjectIds } from "@/lib/api";
import {
  docDonNhanhTheoId,
  editShipOrder,
  NHANH_TRANG_THAI_MOI,
} from "@/lib/nhanh";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { docNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";
import {
  clampDeposit,
  computeCod,
  isValidMoney,
  sumOrderLines,
} from "@/lib/money";
import { ckPhanTramHopLe, ckTienHopLe, tinhCkTungDong } from "@/lib/chiet-khau";
import type { ShipInput } from "./ship-actions";
import { xemToanBoDon } from "@/lib/pham-vi-don";
import { traTruocChoNhanh } from "@/lib/tai-khoan-nhan-nhanh";
import { xaV2HopLe } from "@/lib/dia-gioi-v2";

/**
 * SỬA ĐƠN ĐÃ LÊN NHANH — chỉ khi đơn còn "Mới" (chị QL 15/09/2026).
 *
 * Luật (chị Mai chốt trong nhóm):
 *  • Sale / CSKH / telesale: chỉ TẠO và SỬA đơn của mình khi đơn còn trạng thái MỚI trên
 *    Nhanh; xem được đơn mình tạo. KHÔNG có quyền xoá đơn. QL/admin sửa được đơn Mới của
 *    bất kỳ ai trong job.
 *  • Đơn kho đã xác nhận → không sửa ở CRM, nhờ kho sửa trên Nhanh (kho đang đóng hàng).
 *
 * Cách làm an toàn với tiền: gọi `/order/edit` rồi ĐỌC LẠI đơn từ Nhanh, so từng trường
 * đã gửi. Trường nào Nhanh không nhận thì báo thẳng, và CRM ghi theo Nhanh (số Nhanh
 * thu mới là số thật). Không ghi vào CRM con số mà Nhanh không có.
 *
 * Phần tính tiền/CK/COD lặp lại đúng công thức của `createShippingOrder` (ship-actions.ts)
 * — sửa một nơi phải sửa nơi kia (bài học A11), nên giữ cùng thứ tự các bước để soi được.
 */
export type SuaDonInput = ShipInput & { orderId: number };

export type SuaDonResult =
  | { ok: true; nhanhOrderId: string; canhBao: string[] }
  | { ok: false; error: string };

export async function suaDonHang(input: SuaDonInput): Promise<SuaDonResult> {
  const user = await requireUser();
  const tag = `[sua-don order=${input.orderId} user=${user.id}/${user.role}]`;
  const fail = (reason: string, error: string): SuaDonResult => {
    console.info(`${tag} BAIL ${reason}: ${error}`);
    return { ok: false, error };
  };

  const don = await db.query.shippingOrders.findFirst({
    where: eq(shippingOrders.id, input.orderId),
  });
  if (!don) return fail("order_not_found", "Không tìm thấy đơn này.");
  if (!don.nhanhOrderId || don.isMock) {
    return fail(
      "not_real",
      "Đơn này chưa lên Nhanh (hoặc là đơn thử) — không có gì để sửa.",
    );
  }
  if (don.createdBy == null) {
    return fail(
      "not_crm",
      "Đơn này tạo trên Nhanh, không phải từ CRM — sửa trực tiếp trên Nhanh.",
    );
  }
  if (don.status !== "cho_xac_nhan") {
    return fail(
      "not_new",
      "Đơn đã được kho xác nhận/đang giao — không sửa ở CRM được nữa. Nhờ kho sửa trên Nhanh.",
    );
  }

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, don.leadId),
  });
  if (!lead || lead.id !== input.leadId)
    return fail("lead_mismatch", "Đơn không thuộc khách này.");
  if (blockedWholesale(user, lead)) {
    return fail("wholesale_forbidden", "Lead khách sỉ — chỉ admin thao tác.");
  }

  // QUYỀN (28/09/2026, lib/pham-vi-don.ts): người tạo đơn (còn trong job) hoặc admin. QL
  // KHÔNG sửa đơn người khác nữa — sửa được là xem được đơn/giá trị của người khác.
  const isManager = xemToanBoDon(user);
  if (user.role !== "admin") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(lead.projectId)) {
      return fail("not_member", "Bạn không thuộc job của khách này.");
    }
  }
  if (!isManager && don.createdBy !== user.id) {
    return fail(
      "not_creator",
      "Chỉ người lên đơn (hoặc admin) mới sửa được đơn này.",
    );
  }

  const cauHinhNhanh = await layCauHinhNhanh(lead.projectId);
  if (!cauHinhNhanh) {
    return fail("nhanh_chua_cau_hinh", "Job này chưa cắm tài khoản Nhanh.vn.");
  }

  // KIỂM TRẠNG THÁI THẬT TRÊN NHANH ngay trước khi sửa — CRM có thể trễ vài phút so với
  // kho (cron trạng thái chạy mỗi 2 giờ; webhook không phải lúc nào cũng bắn).
  const truoc = await docDonNhanhTheoId(don.nhanhOrderId, cauHinhNhanh);
  if (!truoc) {
    return fail(
      "not_on_nhanh",
      "Không đọc được đơn này trên Nhanh — thử lại sau một phút.",
    );
  }
  if (truoc.status !== null && truoc.status !== NHANH_TRANG_THAI_MOI) {
    return fail(
      "nhanh_not_new",
      `Trên Nhanh đơn đã sang trạng thái ${truoc.status} (không còn Mới) — kho đã xử lý, không sửa ở CRM.`,
    );
  }

  // ════ KIỂM + TÍNH TIỀN — cùng công thức createShippingOrder ════
  const name = input.customerName.trim() || lead.name;
  const mobile = input.customerMobile.trim() || lead.phone;
  if (!mobile) return fail("no_mobile", "Thiếu số điện thoại giao hàng.");
  // ĐỊA CHỈ 2 CẤP (02/10/2026): Tỉnh/TP + Phường/Xã theo bộ mã Nhanh "v2" — không có
  // Quận/Huyện. Kiểm phường thuộc đúng tỉnh ngay ở máy chủ.
  // 02/12/2026 — chủ: CRM chỉ lên đơn bằng địa chỉ 3 cấp (sửa đơn cũ 2 cấp cũng chọn lại 3 cấp).
  if (input.locationVersion === "v2") {
    return fail("missing_location", "CRM chỉ lên đơn bằng địa chỉ 3 cấp (Tỉnh/TP · Quận/Huyện · Phường/Xã).");
  }
  const laV2 = false as boolean;
  if (laV2) {
    if (!input.cityId || !input.wardId || !(await xaV2HopLe(input.cityId, input.wardId))) {
      return fail("missing_location", "Chọn đủ Tỉnh/TP · Phường/Xã (địa chỉ 2 cấp).");
    }
  } else if (!input.cityId || !input.districtId || !input.wardId) {
    return fail(
      "missing_location",
      "Chọn đủ Tỉnh/TP · Quận/Huyện · Phường/Xã.",
    );
  }
  const address = (input.customerAddress ?? "").trim();
  if (!address)
    return fail(
      "missing_address",
      "Thiếu địa chỉ chi tiết (số nhà, thôn/xóm).",
    );

  const money = (
    v: number | null | undefined,
    fallback: number,
    label: string,
  ) => {
    if (v == null) return { val: fallback };
    if (!isValidMoney(v)) return { err: `${label} phải là số nguyên ≥ 0.` };
    return { val: v };
  };
  const sRes = money(input.shipFee, 0, "Phí ship");
  const dRes = money(input.moneyDeposit, 0, "Tiền cọc");
  const firstErr = sRes.err ?? dRes.err;
  if (firstErr) return fail("money_invalid", firstErr);
  const shipFee = sRes.val!;

  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) {
    return fail(
      "no_items",
      "Đơn sửa phải có ít nhất một dòng sản phẩm (chọn mã SP).",
    );
  }
  const total = sumOrderLines(
    items.map((it) => ({ quantity: it.quantity, price: it.price })),
  );
  if (total === "invalid") {
    return fail("items_invalid", "Dòng sản phẩm có số lượng/giá không hợp lệ.");
  }
  if (items.some((it) => it.nhanhProductId == null)) {
    return fail("missing_product_code", "Chọn mã sản phẩm cho từng dòng.");
  }
  const goods = total;
  const pct = input.chietKhauPhanTram ?? 0;
  const ckTienDon = input.chietKhauTien ?? 0;
  if (!ckPhanTramHopLe(pct))
    return fail("money_invalid", "Chiết khấu % phải từ 0 đến 90.");
  if (!ckTienHopLe(ckTienDon))
    return fail("money_invalid", "Chiết khấu tiền phải là số nguyên ≥ 0.");
  for (const it of items) {
    if (
      !ckPhanTramHopLe(it.ckPhanTram ?? null) ||
      !ckTienHopLe(it.ckTien ?? null)
    ) {
      return fail(
        "money_invalid",
        `Chiết khấu của dòng ${it.name} không hợp lệ.`,
      );
    }
  }
  const ckTungDong = tinhCkTungDong(
    items.map((it) => ({
      gia: it.price,
      sl: it.quantity,
      ckPhanTram: it.ckPhanTram ?? null,
      ckTien: it.ckTien ?? null,
    })),
    pct,
    ckTienDon,
  );
  const chietKhau = ckTungDong.reduce((s, v) => s + v, 0);
  const goodsSauCK = goods - chietKhau;
  const deposit = clampDeposit(dRes.val!, goodsSauCK, shipFee);
  const cod = computeCod(goodsSauCK, shipFee, dRes.val!);
  // UPSALE (16/11/2026): giữ / đổi dòng upsale khi sửa. Đơn đã có upsale từ trước thì vẫn nhận cờ (khách có thể đã quá 30 ngày
  // từ lúc đặt web); đơn chưa có thì chỉ nhận khi khách còn đơn web hiệu lực.
  const nhanCoUpsale = items.some((it) => it.upsale) && ((don.tienUpsale ?? 0) > 0 || (await donWebDeUpsale(lead.id)) != null);
  const coUpsale = (i: number) => nhanCoUpsale && Boolean(items[i]?.upsale);
  const tienUpsale = nhanCoUpsale ? tinhTienUpsale(items.map((it, i) => ({ ...it, upsale: coUpsale(i) })), ckTungDong) : 0;
  const nguoiUpsale =
    don.upsaleBy && don.upsaleBy !== user.id
      ? ((await db.query.users.findFirst({ where: eq(users.id, don.upsaleBy), columns: { displayName: true } }))?.displayName ?? user.displayName)
      : user.displayName;
  // Tiền trả trước + tài khoản nhận (02/10/2026) — cùng luật với lên đơn mới.
  const traTruoc = await traTruocChoNhanh(cauHinhNhanh, deposit, input.hinhThucTraTruoc ?? "ck", input.taiKhoanNhanId);
  if (!traTruoc.ok) return fail("tai_khoan_nhan", traTruoc.loi);

  const settings = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, lead.projectId),
  });
  // Ghi đè nguồn/NV theo NGƯỜI TẠO ĐƠN (không phải người đang sửa): QL sửa hộ một đơn
  // của CSKH thì đơn vẫn phải nằm ở nguồn của CSKH đó, nếu không mỗi lần sửa là nguồn
  // nhảy sang TLsale và báo cáo theo nguồn lại lệch.
  const ghiDe = await docNguonNhanSu(lead.projectId, don.createdBy);
  // Cửa hàng Nhanh RIÊNG (30/09/2026): không dùng ID mặc định của HCMAB (xem ship-actions).
  const cuaHangRieng = !cauHinhNhanh.dungChung;
  // SỬA ĐƠN GIỮ NGUYÊN nguồn + NV đơn đang có (01/10/2026). Trước đây tính lại từ đầu (ghi
  // đè → TLsale) → sửa một đơn Sale page (nguồn "KM ads mới", NV của người đó) là đơn nhảy
  // sang TLsale / Telesale. Lấy từ payload đã gửi Nhanh lúc tạo; thiếu mới rơi về luật cũ.
  const guiLucTao = (don.rawRequest ?? {}) as {
    channel?: { sourceName?: unknown };
    info?: { trafficSourceId?: unknown; saleId?: unknown };
  };
  const nguonCu = typeof guiLucTao.channel?.sourceName === "string" ? guiLucTao.channel.sourceName.trim() : "";
  const idNguonCu = Number(guiLucTao.info?.trafficSourceId) || null;
  const nvCu = Number(guiLucTao.info?.saleId) || null;
  const cfgSource =
    nguonCu || ghiDe?.trafficSource?.trim() || settings?.sourceDefault?.trim() || (cuaHangRieng ? "" : "TLsale");
  const cfgSourceId =
    idNguonCu ?? ghiDe?.trafficSourceId ?? (cuaHangRieng ? (settings?.sourceDefaultId ?? null) : 31);
  const cfgSaleId =
    nvCu ??
    ghiDe?.nhanhSaleId ??
    (settings?.nhanhStaffId ? Number(settings.nhanhStaffId) : cuaHangRieng ? null : 3666391);

  // Khối lượng theo mã SP (server tra, không tin client) — như lúc tạo.
  const wantIds = [...new Set(items.map((it) => it.nhanhProductId as number))];
  const weightById = new Map<number, number>();
  const rows = await db
    .select({ id: nhanhProducts.nhanhId, w: nhanhProducts.weight })
    .from(nhanhProducts)
    .where(
      and(
        inArray(nhanhProducts.nhanhId, wantIds),
        eq(nhanhProducts.businessId, cuaHangRieng ? cauHinhNhanh.businessId : ""),
      ),
    );
  for (const r of rows) if (r.w && r.w > 0) weightById.set(r.id, r.w);

  // Giữ nguyên appOrderId của lần tạo (đọc từ request đã lưu) — không sinh mã mới.
  const goc = (don.rawRequest ?? {}) as { channel?: { appOrderId?: string } };
  const appOrderId = goc.channel?.appOrderId ?? String(lead.id);

  const kq = await editShipOrder(
    don.nhanhOrderId,
    {
      appOrderId,
      customerName: name,
      customerMobile: mobile,
      customerAddress: address,
      customerCityName: input.cityName?.trim() || null,
      customerDistrictName: input.districtName?.trim() || null,
      customerWardName: input.wardName?.trim() || null,
      customerCityId: input.cityId,
      customerDistrictId: laV2 ? null : input.districtId,
      locationVersion: laV2 ? "v2" : "v1",
      customerWardId: input.wardId,
      nhanhSaleId: cfgSaleId,
      depotId: cauHinhNhanh.depotId ?? (cuaHangRieng ? null : 216221),
      trafficSource: cfgSource,
      trafficSourceId: cfgSourceId,
      codMoney: cod,
      shipFee,
      ...traTruoc.truong,
      carrierId: input.carrierId ?? null,
      carrierServiceId: input.carrierServiceId ?? null,
      customerNote: (input.customerNote ?? input.note)?.trim() || undefined,
      // Chỉ chữ sale gõ (chủ 10/11/2026) — không tự ghép tên sale / CK / giờ sửa.
      internalNote: input.internalNote?.trim() || undefined,
      customerTag: customerTag(input.cityId, input.cityName ?? null, input.carrierId ?? null),
      // Đơn CTV giữ nhãn CTV khi sửa (order/edit gửi lại cả tagIds — thiếu là Nhanh gỡ nhãn); đơn có upsale giữ nhãn Upsale.
      extraTagIds: [...(don.maCtv ? await nhanCtvNhanh(cauHinhNhanh, don.maCtv) : []), ...(tienUpsale > 0 ? await nhanUpsaleNhanh(cauHinhNhanh) : [])],
      productList: items.map((it, i) => ({
        name: it.name.trim() || (lead.product ?? "Sản phẩm"),
        quantity: it.quantity,
        price: it.price,
        discount: ckTungDong[i],
        nhanhProductId: it.nhanhProductId ?? null,
        weight: weightById.get(it.nhanhProductId ?? -1) ?? null,
        // Giữ đúng tên người upsale lúc đầu nếu có; dòng mới đánh dấu khi sửa ghi tên người sửa.
        description: coUpsale(i) ? moTaDongUpsale(nguoiUpsale) : null,
      })),
    },
    cauHinhNhanh,
  );
  if (!kq.ok) return fail("nhanh_reject", kq.error);

  // ════ ĐỌC LẠI VÀ SO — không tin code 1 ════
  const sau = await docDonNhanhTheoId(don.nhanhOrderId, cauHinhNhanh);
  const canhBao: string[] = [];
  if (!sau) {
    canhBao.push(
      "Nhanh báo sửa xong nhưng không đọc lại được đơn — mở Nhanh kiểm tận mắt.",
    );
  } else {
    if (sau.ten.trim() !== name.trim())
      canhBao.push(`tên (Nhanh giữ "${sau.ten}")`);
    if (sau.sdt.replace(/\D/g, "") !== mobile.replace(/\D/g, ""))
      canhBao.push(`số điện thoại (Nhanh giữ ${sau.sdt})`);
    if (sau.diaChi.trim() !== address) canhBao.push("địa chỉ");
    if (sau.wardId != null && sau.wardId !== input.wardId)
      canhBao.push("phường/xã");
    const spGui = items
      .map((it) => `${it.nhanhProductId}x${it.quantity}`)
      .sort()
      .join(",");
    const spNhanh = sau.sanPham
      .map((p) => `${p.id}x${p.sl}`)
      .sort()
      .join(",");
    if (spGui !== spNhanh)
      canhBao.push(
        "sản phẩm/số lượng (Nhanh chưa đổi — có thể phải huỷ và lên đơn mới)",
      );
    if (sau.customerShipFee != null && sau.customerShipFee !== shipFee)
      canhBao.push(
        `phí ship (Nhanh giữ ${sau.customerShipFee.toLocaleString("vi-VN")}₫)`,
      );
  }

  // CRM ghi theo NHANH: COD lấy từ đơn đọc lại nếu có, không thì theo tính toán.
  const codThat =
    sau?.codAmount != null && sau.codAmount > 0 ? sau.codAmount : cod;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(shippingOrders)
      .set({
        customerName: sau?.ten || name,
        customerMobile: sau?.sdt || mobile,
        customerAddress: sau?.diaChi || address,
        codAmount: codThat,
        shipFee,
        discountPercent: pct > 0 ? pct : null,
        note: input.internalNote?.trim() || don.note,
        rawRequest: kq.rawRequest as object,
        rawResponse: (sau?.raw ?? kq.rawResponse) as object,
        // Admin đã gán upsale tay ở tab Upsale website → giữ nguyên số admin gán, không tính lại theo dòng.
        ...(don.upsaleGanBoi
          ? {}
          : { tienUpsale: tienUpsale > 0 ? tienUpsale : null, upsaleBy: tienUpsale > 0 ? (don.upsaleBy ?? user.id) : null }),
        updatedAt: now,
      })
      .where(eq(shippingOrders.id, don.id));

    // Doanh thu ghi nhận = tiền thực thu — như lúc tạo (goodsSauCK). Đã bắn CAPI thì Meta
    // giữ giá cũ → gắn cờ cho QL biết.
    if (
      goodsSauCK > 0 &&
      goodsSauCK !== lead.realValue &&
      canhBao.length === 0
    ) {
      await tx
        .update(leads)
        .set({
          realValue: goodsSauCK,
          ...(lead.capiPurchaseSent ? { capiValueChanged: true } : {}),
          updatedAt: now,
        })
        .where(eq(leads.id, lead.id));
    }

    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: user.id,
      type: "len_don",
      content:
        `Sửa đơn Nhanh ${don.nhanhOrderId} · COD ${(don.codAmount ?? 0).toLocaleString("vi-VN")}₫ → ${codThat.toLocaleString("vi-VN")}₫` +
        (canhBao.length ? ` · Nhanh CHƯA nhận: ${canhBao.join("; ")}` : ""),
    });
  });

  console.info(
    `${tag} ok cod ${don.codAmount} -> ${codThat}; canhBao=${canhBao.join("|")}`,
  );
  return { ok: true, nhanhOrderId: don.nhanhOrderId, canhBao };
}
