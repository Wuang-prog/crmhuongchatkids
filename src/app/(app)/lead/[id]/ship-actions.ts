"use server";

import { after } from "next/server";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { ShippingStatusValue } from "@/lib/shipping-meta";
import { db } from "@/db";
import {
  leadActivities,
  leads,
  nhanhProducts,
  nhanhSettings,
  resaleOrders,
  shippingOrders,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { customerTag } from "@/lib/customer-tag";
import { donWebCtvChoDon, nhanCtvNhanh, nhanUpsaleNhanh } from "@/lib/don-ctv";
import { donWebDeUpsale, dsDonWebMo } from "@/lib/upsale";
import { moTaDongUpsale, tinhTienUpsale } from "@/lib/upsale-thuan";
import { blockedWholesale } from "@/lib/wholesale";
import { laKhachNhanPage } from "@/lib/scope";
import { getMemberProjectIds } from "@/lib/api";
import { createShipOrder, datPhiShipBaoKhach, listNhanhOrders, mapNhanhStatus, type NhanhCred } from "@/lib/nhanh";
import { vnDateStr } from "@/lib/nhanh-sync-utils";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { docNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";
import { firePurchaseForLead, fireResalePurchase } from "@/lib/purchase-capi";
import { clampDeposit, computeCod, isValidMoney, sumOrderLines } from "@/lib/money";
import { ckPhanTramHopLe, ckTienHopLe, tinhCkTungDong } from "@/lib/chiet-khau";
import { layDsNguonNhanh, nguonHopThuCuaKhach } from "@/lib/nguon-page-db";
import { lamHopThu } from "@/lib/vai-tro";
import { maNvNhanhCuaNguoi } from "@/lib/nhanh-nv-tu-dong";
import { traTruocChoNhanh } from "@/lib/tai-khoan-nhan-nhanh";
import { xaV2HopLe } from "@/lib/dia-gioi-v2";
import { maDonTiepTheo } from "@/lib/ma-don-crm";
import { baoDonMoiChoAdmin } from "@/lib/thong-bao/don-moi";

export type ShipInput = {
  leadId: number;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  // Địa giới — TÊN (v3 vẫn lưu để hiển thị) + ID (v3 order/add BẮT BUỘC, từ picker).
  cityName?: string;
  districtName?: string;
  wardName?: string;
  cityId?: number | null;
  districtId?: number | null;
  wardId?: number | null;
  /** 02/10/2026 — "v2" = địa chỉ 2 cấp (Tỉnh/TP → Phường/Xã, bộ mã mới); mặc định "v1" 3 cấp. */
  locationVersion?: "v1" | "v2";
  // Tiền hàng (giá trị SP) — mặc định = real_value khi chốt; COD tính từ đây.
  goodsAmount?: number | null;
  shipFee?: number | null;
  moneyDeposit?: number | null; // tiền cọc/CK (chuyển khoản) trước
  /** 02/10/2026 — tiền trên là khách CHUYỂN KHOẢN ("ck", mặc định) hay ĐẶT CỌC ("coc"). */
  hinhThucTraTruoc?: "ck" | "coc";
  /** Tài khoản kế toán Nhanh nhận số tiền đó — BẮT BUỘC khi tiền > 0. */
  taiKhoanNhanId?: number | null;
  chietKhauPhanTram?: number | null; // CK % áp cho CẢ ĐƠN (dòng nào không có CK riêng)
  /** CK bằng TIỀN cho cả đơn — cộng thêm lên trên CK %, rải xuống từng dòng. */
  chietKhauTien?: number | null;
  carrierId?: number | null; // 12 = tự vận chuyển
  /**
   * Mã DỊCH VỤ của hãng (carrier.serviceId). Thiếu là Nhanh từ chối đơn:
   * {"carrierServiceId":"carrier.serviceId không hợp lệ"} — 11/08/2026 sale chọn
   * JT Express, điền đủ mọi ô mà vẫn không gửi được đơn nào.
   */
  carrierServiceId?: number | null;
  /**
   * @deprecated 12/09/2026 — KHÔNG CÒN TÁC DỤNG, giữ lại để chỗ gọi cũ không vỡ.
   *
   * Trước đây đây là ô gõ tự do trên màn lên đơn ("sửa lại nếu cần"). Kết quả: người
   * chăm sóc sửa thành "Resale" cho hợp với việc mình đang làm — đo ngày 12/09/2026
   * được 12/76 đơn gửi sang Nhanh mang nguồn Resale/resale thay vì TLsale. Chị QL
   * theo dõi doanh số THEO NGUỒN TLsale nên 12 đơn đó rơi khỏi báo cáo của chị mà
   * không ai biết. Nguồn giờ do cấu hình job quyết định, màn hình chỉ hiện để đọc.
   */
  source?: string;
  /**
   * Đơn bấm TỪ HỘP THƯ (chat) thay vì trang khách — chọn nguồn của luồng "sale".
   * Chỉ là cờ NƠI BẤM; tên/ID nguồn vẫn do cấu hình job quyết định (21/09/2026).
   */
  tuHopThu?: boolean;
  /** Đơn từ hộp thư: nhân viên đổi sang biến thể nguồn khác của CÙNG page (ID Nhanh). */
  nguonPageId?: number | null;
  customerNote?: string; // ghi chú khách (in đơn)
  internalNote?: string; // ghi chú nội bộ (kèm tên sale)
  note?: string; // tương thích cũ (ghi vào note bản ghi + customerNote)
  idempotencyKey?: string; // 1 khóa/lần bấm — chống lên đơn nhân đôi (double COD)
  /** Sale đã xác nhận "vẫn lên thêm đơn" sau cảnh báo NGHI_TRUNG (13/10/2026). */
  xacNhanTrung?: boolean;
  // Mã SP thật đã chọn (nhanh_products) — tên chuẩn gửi Nhanh + productId cho v3.
  // Bỏ trống = giữ hành vi cũ (tên từ lead.product). (1 sản phẩm — tương thích cũ)
  nhanhProductId?: number | null;
  productName?: string | null;
  // NHIỀU sản phẩm (khách mua combo): mỗi dòng 1 mã + số lượng + đơn giá. Nếu gửi items
  // thì goods = Σ(giá×SL) (ưu tiên hơn goodsAmount/nhanhProductId đơn lẻ); mỗi dòng thành
  // 1 productList → Nhanh trừ kho ĐÚNG từng mã. Rỗng = dùng đường 1-sản-phẩm cũ.
  items?: {
    nhanhProductId?: number | null;
    name: string;
    quantity: number;
    price: number;
    /** CK RIÊNG của dòng theo %, ưu tiên hơn CK % của cả đơn. */
    ckPhanTram?: number | null;
    /** CK RIÊNG của dòng theo TIỀN (cả dòng), ưu tiên hơn cả ckPhanTram. */
    ckTien?: number | null;
    /** Dòng UPSALE trên đơn web (16/11/2026) — máy chủ chỉ nhận khi khách có đơn web còn hiệu lực. */
    upsale?: boolean;
  }[];
  /** Các đơn web (hồ sơ tu_web) đơn Nhanh này GỘP (16/11/2026) — máy chủ chỉ giữ id thuộc đơn web còn mở của khách. */
  webLeadIds?: number[];
  /**
   * ĐƠN TÁI MUA — ghi doanh thu tái mua NGAY trong cùng lần lên đơn này.
   *
   * 26/08/2026 — chủ chốt: "đã bấm ghi đơn rồi là đẩy qua nhanh". Trước đây ghi doanh
   * thu và đẩy đơn là HAI bước riêng, nên người bán ghi xong tưởng đã xong: đơn
   * 1.016.000đ của khách Vũ Mộng Huyền ghi lúc 17:22 mà kho không hề có vận đơn nào.
   * Lần thứ hai vấp đúng chỗ này (lần đầu 13/08, ba đơn nằm im). Gộp một bước là hết.
   */
  taiMua?: boolean;
};

export type ShipResult =
  | { ok: true; isMock: boolean; nhanhOrderId: string; status: string }
  | { ok: false; error: string };

/**
 * Lên đơn giao hàng (Nhanh.vn) cho 1 lead đã chốt. Người chịu trách nhiệm đơn (doanh
 * số, nguồn đơn, tên sale in trên đơn) LUÔN là người đang đăng nhập.
 *
 * 21/09/2026 — bỏ cổng duyệt đơn CSKH theo yêu cầu của chủ: CSKH bắn thẳng sang Nhanh
 * như telesale, chỉ khác NGUỒN ĐƠN (CSKH/id 9 thay vì TLsale/31 — xem khối chọn nguồn
 * bên dưới), nên doanh số hai đội vẫn tách bạch trong báo cáo.
 */
export async function createShippingOrder(input: ShipInput): Promise<ShipResult> {
  const user = await requireUser();
  // Phase 0 (chẩn đoán lỗi đẩy đơn): log ĐIỂM BAIL + kết quả Nhanh vào log Vercel.
  // Nếu server KHÔNG in "[ship] start" khi sale bấm → client không gọi tới action.
  const tag = `[ship lead=${input.leadId} user=${user.id}/${user.role}]`;
  const fail = (reason: string, error: string): ShipResult => {
    console.info(`${tag} BAIL ${reason}: ${error}`);
    return { ok: false, error };
  };
  console.info(`${tag} start`);

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, input.leadId),
  });
  if (!lead) return fail("lead_not_found", "Không tìm thấy lead.");
  // KHÁCH SỈ: sếp giữ riêng — server action gọi thẳng được từ client với leadId bất kỳ,
  // nên phải chặn ở đây như các route /api/leads/[id]/*, không chỉ giấu nút trên UI.
  if (blockedWholesale(user, lead)) {
    return fail("wholesale_forbidden", "Lead khách sỉ — chỉ admin thao tác.");
  }

  // Phân quyền: admin toàn quyền; ql phải là member project; sale chỉ lead của mình.
  const isManager = user.role === "admin" || user.role === "ql";
  if (isManager) {
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return fail("ql_not_member", "Bạn không thuộc job của lead này.");
      }
    }
  } else if (user.role === "sale" || user.role === "resale") {
    // Bị gỡ khỏi project = mất quyền thao tác lead project đó (kể cả lead cũ của mình)
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(lead.projectId)) {
      return fail("sale_not_member", "Bạn không còn thuộc job của lead này.");
    }
    // 13/08/2026 — MỞ QUYỀN LÊN ĐƠN CHO role `resale`. Hôm 11/08 chỉ mở nút ở trang
    // (canShip trong page.tsx) mà quên mở ở server action này: người chăm sau bán thấy
    // nút, mở được form, điền xong bấm gửi thì dính "Không đủ quyền" — nên 3 đơn tái
    // mua (420k, 1.170k, 2.356k) ghi doanh thu xong vẫn không có vận đơn nào.
    // Người chăm chỉ được lên đơn cho lead HỌ ĐANG CHĂM, không đụng lead của sale khác.
    const mine =
      user.role === "resale"
        ? lead.resaleUserId === user.id
        : lead.assignedTo === user.id || lead.resaleUserId === user.id;
    if (!mine) return fail("sale_not_owner", "Chỉ lên đơn cho lead của bạn.");
  } else if (lamHopThu(user.role)) {
    // ĐỘI PAGE — CSKH page + Sale page (25/09 · 01/10/2026): lên đơn cho MỌI khách đã nhắn page của job (chủ chọn —
    // ai trực page cũng phục vụ được, như Pancake). Không đụng khách telesale/resale
    // đang giữ mà chưa từng nhắn page.
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(lead.projectId)) {
      return fail("cskh_not_member", "Bạn không thuộc job của khách này.");
    }
    // + Khách CHÍNH HỌ tạo ở trang "Tạo đơn hàng" (06/10/2026, app/(app)/tao-don) — khách mới
    // gọi/nhắn ngoài page vẫn lên đơn được, không mở cho khách người khác tạo.
    const meta = (lead.sourceMeta ?? {}) as Record<string, unknown>;
    const toiTaoDon = meta.tao_don_moi === true && Number(meta.nguoi_tao_don) === user.id;
    // + Khách ĐANG GIAO CHO CHÍNH HỌ (gọi / chăm) dù chưa nhắn page (23/11/2026 — Phan Hải CSKH page được
    // giao chăm khách telesale cũ mà không thấy nút lên đơn).
    const khachCuaToi = lead.assignedTo === user.id || lead.resaleUserId === user.id;
    if (!toiTaoDon && !khachCuaToi && !(await laKhachNhanPage(lead.id, lead.projectId))) {
      return fail("cskh_khong_nhan_page", "Khách này chưa nhắn page — CSKH page chỉ lên đơn cho khách trong hộp thư.");
    }
  } else {
    return fail("role_denied", "Không đủ quyền.");
  }

  // Chỉ lead đã chốt/đã lên đơn (cho phép lên lại khi giao lại/đổi trả).
  // NGOẠI LỆ CSKH page: khách nhắn page không đi qua bước "Chốt" của telesale — đo
  // 25/09: 1.664/3.457 khách nhắn page 30 ngày đang "Chờ chia". Chốt ngay trong chat là
  // lên đơn luôn; lên đơn thành công thì lead tự sang "Đã lên đơn" (khối giao dịch dưới).
  // Đội page (CSKH page + Sale page) cùng quyền lên đơn; chỉ khác NGUỒN (xem dưới).
  // Marketing (02/10/2026) lên đơn từ hộp thư như Sale page — nguồn theo page.
  const laDoiPageChat = lamHopThu(user.role);
  // CHỈ CSKH page đi nguồn CSKH (01/10/2026 — tách Sale page): Sale page đi nguồn theo page.
  const laCskhPage = user.role === "cskh";
  if (!laDoiPageChat && lead.status !== "chot" && lead.status !== "len_don") {
    return fail(`bad_status(${lead.status})`, "Chỉ lên đơn cho lead đã Chốt.");
  }

  const name = input.customerName.trim() || lead.name;
  const mobile = input.customerMobile.trim() || lead.phone;
  if (!mobile) return fail("no_mobile", "Thiếu số điện thoại giao hàng.");

  // ĐỦ ĐỊA GIỚI 3 CẤP — hãng vận chuyển bắt buộc; thiếu Phường/Xã thì đơn về Nhanh
  // nhưng không đẩy sang J&T được, kho phải sửa tay từng đơn (audit 03/08/2026).
  // Chặn ở SERVER vì client chỉ là lớp ngoài (server action gọi thẳng được).
  // ĐỊA CHỈ 2 CẤP (02/10/2026): Tỉnh/TP + Phường/Xã theo bộ mã Nhanh "v2" — không có
  // Quận/Huyện. Kiểm phường thuộc đúng tỉnh ngay ở máy chủ.
  // 02/12/2026 — chủ: CRM chỉ lên đơn bằng địa chỉ 3 cấp.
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
      "Chọn đủ Tỉnh/TP · Quận/Huyện · Phường/Xã trước khi lên đơn.",
    );
  }
  if (!(input.customerAddress ?? "").trim()) {
    return fail("missing_address", "Thiếu địa chỉ chi tiết (số nhà, thôn/xóm).");
  }

  // COD = tiền hàng + phí ship − cọc. Đây LÀ số Nhanh thu hộ (Nhanh tự tính từ
  // productList − cọc + phí ship), nên productList price = goods để 2 bên khớp.
  // Validate tiền: số nguyên ≥ 0 (chặn âm/float/NaN → lệch bigint & lệch số Nhanh).
  const money = (v: number | null | undefined, fallback: number, label: string) => {
    if (v == null) return { val: fallback };
    if (!isValidMoney(v)) return { err: `${label} phải là số nguyên ≥ 0.` };
    return { val: v };
  };
  const sRes = money(input.shipFee, 0, "Phí ship");
  const dRes = money(input.moneyDeposit, 0, "Tiền cọc");
  // GOODS: nếu có items (khách mua nhiều mã) → tổng = Σ(giá×SL), server tự cộng để KHÔNG
  // tin client (chống lệch COD). Không có items → đường 1-sản-phẩm cũ (goodsAmount).
  const hasItems = Array.isArray(input.items) && input.items.length > 0;
  let goods: number;
  if (hasItems) {
    const total = sumOrderLines(
      input.items!.map((it) => ({ quantity: it.quantity, price: it.price })),
    );
    if (total === "invalid") {
      return fail("items_invalid", "Dòng sản phẩm có số lượng/giá không hợp lệ.");
    }
    // BẮT BUỘC mã SP thật: thiếu mã thì Nhanh TẠO SẢN PHẨM MỚI cho mỗi đơn (đo thật:
    // productId 333, 334… mỗi đơn một mã rác) → không trừ tồn kho, không có khối lượng
    // để tính phí ship, báo cáo bán theo SP ở Nhanh vô nghĩa.
    if (input.items!.some((it) => it.nhanhProductId == null)) {
      return fail(
        "missing_product_code",
        "Chọn mã sản phẩm cho từng dòng (để Nhanh trừ đúng kho và tính phí ship).",
      );
    }
    goods = total;
  } else {
    const gRes = money(input.goodsAmount, lead.realValue ?? lead.value ?? 0, "Tiền hàng");
    if (gRes.err) return fail("money_invalid", gRes.err);
    goods = gRes.val!;
  }
  const firstErr = sRes.err ?? dRes.err;
  if (firstErr) return fail("money_invalid", firstErr);
  const shipFee = sRes.val!;
  // ════ CHIẾT KHẤU % ════ (chị QL 27/08/2026 xin "CK 5%"; 03/09/2026 yêu cầu Nhanh phải
  // HIỆN NGUYÊN GIÁ + dòng chiết khấu, chứ không phải giá đã trừ sẵn.)
  //
  // Gửi qua field `discount` của TỪNG DÒNG sản phẩm. Ngữ nghĩa ĐÃ KIỂM CHỨNG bằng đơn test
  // thật 839863642 (tạo rồi huỷ ngay, 03/09/2026):
  //   gửi  price=390.000, quantity=2, discount=39.000
  //   Nhanh lưu: price=390.000 (NGUYÊN GIÁ), discount=19.500 (mỗi đv), discountAmount=39.000,
  //              totalAmount=741.000 = 390.000×2 − 39.000
  // ⇒ `discount` GỬI LÊN là SỐ TIỀN GIẢM CẢ DÒNG (không phải giảm mỗi đơn vị — field cùng
  //   tên nhưng ĐỌC RA lại là mỗi đơn vị). Đoán theo chiều đọc sẽ áp CK sai (chia cho SL)
  //   → khách bị thu dư. Công thức Nhanh: totalAmount = price×SL − discount.
  //
  // KHÔNG gộp CK vào depositAmount (cách cũ): depositAmount>0 làm Nhanh đòi "tài khoản đặt
  // cọc" (chưa cấu hình) → từ chối cả đơn. Cọc giữ mặc định 0.
  const pct = input.chietKhauPhanTram ?? 0;
  const ckTienDon = input.chietKhauTien ?? 0;
  if (!ckPhanTramHopLe(pct)) {
    return fail("money_invalid", "Chiết khấu % phải là số nguyên từ 0 đến 90.");
  }
  if (!ckTienHopLe(ckTienDon)) {
    return fail("money_invalid", "Chiết khấu tiền phải là số nguyên ≥ 0.");
  }
  if (hasItems) {
    for (const it of input.items!) {
      if (!ckPhanTramHopLe(it.ckPhanTram ?? null) || !ckTienHopLe(it.ckTien ?? null)) {
        return fail("money_invalid", "Chiết khấu của dòng " + it.name + " không hợp lệ.");
      }
    }
  }
  // Tính CK từng dòng MỘT LẦN bằng hàm THUẦN dùng chung với màn hình
  // (lib/chiet-khau.ts) → COD xem trước và COD Nhanh thu không thể lệch nhau.
  // Đường 1-dòng gộp: cả đơn là 1 dòng giá `goods`, SL 1.
  const ckTungDong = tinhCkTungDong(
    hasItems
      ? input.items!.map((it) => ({
          gia: it.price,
          sl: it.quantity,
          ckPhanTram: it.ckPhanTram ?? null,
          ckTien: it.ckTien ?? null,
        }))
      : [{ gia: goods, sl: 1 }],
    pct,
    ckTienDon,
  );
  const chietKhau = ckTungDong.reduce((s, v) => s + v, 0);
  // Tiền hàng THỰC THU = nguyên giá − CK (đúng bằng Σ totalAmount Nhanh tính).
  const goodsSauCK = goods - chietKhau;
  const deposit = clampDeposit(dRes.val!, goodsSauCK, shipFee);
  const cod = computeCod(goodsSauCK, shipFee, dRes.val!);
  const address = input.customerAddress.trim() || lead.address;

  // Cấu hình Nhanh cấp project (config UI sửa được); mặc định = giá trị thật đã tra:
  // nguồn "TLsale" (id 31), NV tlsale (id 3666391), kho Hương Chất Kids (216221).
  const settings = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, lead.projectId),
  });
  // Các ID mặc định dưới đây là của CỬA HÀNG CHUNG (HCMAB). Job có cửa hàng Nhanh RIÊNG
  // (30/09/2026 — HC COS) KHÔNG được dùng chúng: ID nguồn/NV/kho khác nhau giữa các cửa
  // hàng — lấy từ cấu hình đã chọn khi kết nối, chưa chọn thì để trống (Nhanh tự để trống).
  const cuaHangRieng = !!settings?.nhanhBusinessId && !settings.nhanhDungChung;
  const NHANH_DEFAULT_SOURCE = cuaHangRieng ? "" : "TLsale";
  const NHANH_DEFAULT_SOURCE_ID = cuaHangRieng ? (settings?.sourceDefaultId ?? null) : 31; // TLsale = 31
  const NHANH_DEFAULT_SALE_ID = cuaHangRieng ? null : 3666391;
  const NHANH_DEFAULT_DEPOT_ID = cuaHangRieng ? null : 216221;
  const ID_CSKH_MAC_DINH = cuaHangRieng ? null : 9;
  /**
   * NGUỒN ĐƠN — BỐN TẦNG, ƯU TIÊN TỪ TRÊN XUỐNG:
   *
   *  1. GHI ĐÈ THEO NGƯỜI (bảng `nhanh_nguon_nhan_su`, khai ở Project & webhook →
   *     "Nguồn riêng theo người"). Vd Thuỷ Tiên (tài khoản resale) → CSKH (id 9).
   *  2. TÀI KHOẢN CSKH PAGE (role `cskh`, 25/09/2026) → `source_cskh` (mặc định "CSKH",
   *     id 9). Chủ: "chưa có loại tk cskh nên chưa chia được người theo id nguồn TLsale
   *     và CSKH". Telesale + resale KHÔNG vào tầng này — họ là đội TLsale.
   *  3. THEO LUỒNG — đơn bấm trong HỘP THƯ đi `source_inbox` nếu job có khai, KHÔNG khai
   *     thì đi CSKH (`source_cskh`, id 9). Chủ 28/09/2026: "tất cả người trong hộp thư đều
   *     là nguồn đơn Nhanh CSKH" — hộp thư page là việc của đội Page, đội TLsale không vào.
   *  4. Mặc định TLsale.
   *
   * ⚠️ CHỈ vai trò `cskh` mới đổi nguồn. Bản 21/09 cho mọi tài khoản `resale` đi CSKH vì
   * tưởng `resale` = đội CSKH. Sai: đội bán TLsale (Huyền, Hồng Chúc, Hằng, Phạm Anh…)
   * CŨNG là tài khoản `resale` — nên 21→25/09 toàn bộ đơn TLsale bị bắn sang CSKH, báo
   * cáo theo nguồn của chị QL hụt im lặng. Test khoá: lib/nguon-don.test.ts.
   *
   * Không tầng nào đọc TÊN NGUỒN do trình duyệt gửi — chỉ cờ "bấm ở đâu"; tên và ID
   * luôn lấy từ cấu hình phía máy chủ.
   */
  const ghiDe = await docNguonNhanSu(lead.projectId, user.id);
  const nguonCskhPage = laCskhPage ? settings?.sourceCskh?.trim() || "CSKH" : null;
  const idCskhPage = laCskhPage ? (settings?.sourceCskhId ?? ID_CSKH_MAC_DINH) : null;
  const nguonInbox = settings?.sourceInbox?.trim() || null;
  // SALE PAGE luôn là luồng hộp thư (01/10/2026): kể cả bấm ở trang khách, không tra được
  // nguồn theo page thì đi nguồn hộp thư / CSKH — KHÔNG BAO GIỜ rơi về TLsale (đơn Phương Ly
  // 30/09 09:20 bấm ở trang khách, page không có tiền tố → rơi TLsale).
  const luongHopThu = input.tuHopThu || user.role === "sale_page";
  const nguonLuong = luongHopThu
    ? nguonInbox || settings?.sourceCskh?.trim() || "CSKH"
    : null;
  const idLuong = luongHopThu
    ? nguonInbox
      ? (settings?.sourceInboxId ?? null)
      : (settings?.sourceCskhId ?? ID_CSKH_MAC_DINH)
    : null;
  let cfgSource =
    ghiDe?.trafficSource?.trim() ||
    nguonCskhPage ||
    nguonLuong ||
    settings?.sourceDefault?.trim() ||
    NHANH_DEFAULT_SOURCE;
  let cfgSourceId: number | null =
    ghiDe?.trafficSourceId ?? idCskhPage ?? idLuong ?? NHANH_DEFAULT_SOURCE_ID;
  let cfgSaleId: number | null =
    ghiDe?.nhanhSaleId ??
    (settings?.nhanhStaffId ? Number(settings.nhanhStaffId) : NHANH_DEFAULT_SALE_ID);
  const customerNote = (input.customerNote ?? input.note)?.trim() || undefined;
  const keyRaw = input.idempotencyKey?.trim();
  const idempotencyKey = keyRaw ? keyRaw.slice(0, 100) : null;
  /** Id đơn tái mua vừa ghi (nếu có) — để bắn Purchase sau khi commit. */
  let idTaiMua: number | null = null;

  // TÀI KHOẢN NHANH CỦA ĐÚNG JOB NÀY (26/08/2026).
  // Chủ đã chốt mỗi job một tài khoản. Không có cấu hình thì DỪNG — thà không lên
  // được đơn còn hơn đẩy nhầm sang gian hàng của job khác rồi kho bên đó đi giao.
  // Lấy NGOÀI transaction vì bước set phí ship sau khi commit cũng cần.
  const cauHinhNhanh = await layCauHinhNhanh(lead.projectId);
  if (!cauHinhNhanh) {
    return fail(
      "nhanh_chua_cau_hinh",
      "Job này chưa cắm tài khoản Nhanh.vn — báo quản trị job vào Cài đặt để thêm.",
    );
  }
  // TIỀN TRẢ TRƯỚC + TÀI KHOẢN NHẬN (02/10/2026): Nhanh bắt buộc tài khoản kế toán khi có
  // cọc/CK — thiếu là từ chối cả đơn. Kiểm ở đây để sale biết ngay phải chọn gì.
  const traTruoc = await traTruocChoNhanh(cauHinhNhanh, deposit, input.hinhThucTraTruoc ?? "ck", input.taiKhoanNhanId);
  if (!traTruoc.ok) return fail("tai_khoan_nhan", traTruoc.loi);
  // NV BÁN = CHÍNH NGƯỜI LÊN ĐƠN cho đội page (01/10/2026): tên Nhanh trong bảng nhân sự khớp
  // danh sách NV thật của cửa hàng (lib/nhanh-nv-tu-dong.ts). Ghi đè theo người vẫn thắng.
  if (laDoiPageChat && ghiDe?.nhanhSaleId == null) {
    const nv = await maNvNhanhCuaNguoi(lead.projectId, user.id, cauHinhNhanh).catch(() => null);
    if (nv) cfgSaleId = nv;
  }

  // NGUỒN THEO PAGE (29/09/2026 — chủ chọn "tự chọn theo page"): đơn bấm TỪ HỘP THƯ đi
  // "<KT|KM> <ads|mess> <mới|cũ>" theo page của hội thoại (lib/nguon-page.ts) — đứng TRƯỚC
  // mọi tầng trên. Nhân viên đổi được sang biến thể khác CỦA CÙNG PAGE (`nguonPageId`) —
  // máy chủ chỉ nhận ID nằm trong 4 biến thể đó, không nhận tên nguồn từ trình duyệt.
  // 01/10/2026 — tách vai trò: SALE PAGE luôn đi nguồn theo page (cả khi bấm ở trang khách);
  // CSKH PAGE luôn đi nguồn CSKH (tầng 2 ở trên), không áp khối này.
  // 01/10/2026: NGUỒN RIÊNG THEO NGƯỜI (admin khai, vd Thủy Tiên → CSKH) THẮNG nguồn theo page —
  // resale nay vào hộp thư, không có dòng này thì đơn của cô ấy từ hộp thư đi "KT ads…".
  if ((input.tuHopThu || user.role === "sale_page") && !laCskhPage && !ghiDe?.trafficSource?.trim()) {
    const np = await nguonHopThuCuaKhach(lead.id, cauHinhNhanh);
    if (np) {
      const doi = input.nguonPageId
        ? np.bienThe.find((x) => x.id === input.nguonPageId)
        : undefined;
      const n = doi ?? np.chon;
      cfgSource = n.ten;
      cfgSourceId = n.id;
    }
  }
  // ĐƠN WEB (29/09/2026): khách vào từ web huongchatkids.vn (lib/web-ket-noi*.ts) → nguồn
  // Nhanh "Web" (id 12, lấy theo tên từ danh sách nguồn thật). Không áp khi bấm từ hộp thư.
  if (!input.tuHopThu && (lead.sourceMeta as Record<string, unknown> | null)?.tu_web === true) {
    const web = (await layDsNguonNhanh(cauHinhNhanh)).find((x) => x.ten.trim().toLowerCase() === "web");
    if (web) {
      cfgSource = web.ten;
      cfgSourceId = web.id;
    }
  }

  // Bắn BÙ Purchase CAPI: nếu lúc chốt CAPI skip vì chưa có giá (no_value) thì lần lên
  // đơn này là lúc real_value được ghi → bắn với giá thật. Chỉ khi cờ còn false (đã bắn
  // rồi thì Meta giữ giá cũ — không bắn lại). Set trong tx, gọi HẬU-COMMIT qua after().
  let backfillCapi = false;

  // CHỐNG NHÂN ĐÔI ĐƠN (double COD): ôm advisory lock theo lead QUA lời gọi Nhanh → 2
  // submit đồng thời cùng lead bị tuần tự hóa; submit sau thấy đơn của submit trước
  // (dedup theo idempotencyKey) → KHÔNG tạo vận đơn Nhanh thứ 2. Lời gọi Nhanh nằm trong
  // transaction (CRM nội bộ, lưu lượng thấp — chấp nhận giữ kết nối trong lúc gọi mạng).
  const shipResult = await db.transaction(async (tx): Promise<ShipResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${lead.id})`);

    // Đã có đơn THÀNH CÔNG cho đúng khóa này → trả lại, không gọi Nhanh lần 2.
    if (idempotencyKey) {
      const dup = await tx.query.shippingOrders.findFirst({
        where: and(
          eq(shippingOrders.idempotencyKey, idempotencyKey),
          isNotNull(shippingOrders.nhanhOrderId),
        ),
      });
      if (dup) {
        console.info(`${tag} dedup idempotencyKey → trả đơn ${dup.nhanhOrderId}`);
        return {
          ok: true,
          isMock: dup.isMock,
          nhanhOrderId: dup.nhanhOrderId!,
          status: dup.status,
        };
      }
    }

    // Mã đơn gửi Nhanh phải DUY NHẤT mỗi lần lên đơn (chống Nhanh dedupe theo merchant id
    // khi lên đơn LẠI → trùng nhanhOrderId → double-count COD ở /reconcile). Lần đầu = leadId,
    // các lần sau thêm hậu tố -r{n} theo số đơn đã có (đếm dưới lock → nhất quán).
    //
    // CHỈ đếm đơn THẬT (nhanhOrderId != null): bản ghi lỗi (dòng dưới, nhanhOrderId=null)
    // KHÔNG được tính. Nếu tính, kịch bản false-negative (Nhanh tạo đơn xong mới trả
    // timeout → lưu bản ghi lỗi) khiến retry đổi id gốc → `-r2` → Nhanh coi là đơn MỚI →
    // tạo đơn thứ 2 (khách nhận 2 kiện, thu COD 2 lần). Đếm đúng thì retry dùng LẠI id
    // gốc → Nhanh dedupe theo merchant id → trả đơn cũ, không double.
    // 13/10/2026 — CHỈ đếm đơn CRM BẤM (created_by có). Đơn kéo từ Nhanh (gõ tay, hoặc chính đơn
    // vừa tạo lúc mạng chậm mà cron nhập về trước) không dùng mã CRM — đếm vào thì lần bấm lại đổi
    // -r3 → -r4 và Nhanh tạo đơn MỚI (sự cố 13/10: 2 khách bị trùng đơn trên Nhanh).
    const existingCount = await tx.$count(
      shippingOrders,
      and(
        eq(shippingOrders.leadId, lead.id),
        isNotNull(shippingOrders.nhanhOrderId),
        isNotNull(shippingOrders.createdBy),
      ),
    );
    // 19/10/2026 — sự cố khách #4717: đơn CRM cũ đã mang "4717-r2" (đánh số lúc còn đếm cả đơn gõ
    // tay) mà cách đếm mới lại ra -r2 → Nhanh "đã tồn tại". Đọc MÃ ĐÃ DÙNG của các đơn thành công
    // rồi lấy số kế tiếp (lib/ma-don-crm.ts); cách đếm cũ giữ làm sàn cho đơn cũ không đọc được mã.
    const maDaDung = await tx.execute<{ ma: string | null }>(sql`
      select coalesce(raw_request->'channel'->>'appOrderId', raw_response->'channel'->>'appOrderId') as ma
      from shipping_orders where lead_id = ${lead.id} and nhanh_order_id is not null`);
    const appOrderId = maDonTiepTheo(lead.id, [
      ...maDaDung.rows.map((r) => r.ma),
      existingCount > 0 ? `${lead.id}-r${existingCount}` : null,
    ]);

    // KHỐI LƯỢNG: tra từ danh mục Nhanh đã sync (nhanh_products.weight, gram/đơn vị).
    // Hãng vận chuyển tính phí ship theo cân nặng — thiếu KL thì Nhanh áp mặc định và
    // phí ship lệch. Tra ở SERVER để client không sửa được con số này.
    const wantIds = [
      ...new Set(
        (hasItems
          ? input.items!.map((it) => it.nhanhProductId)
          : [input.nhanhProductId]
        ).filter((v): v is number => typeof v === "number"),
      ),
    ];
    const weightById = new Map<number, number>();
    if (wantIds.length > 0) {
      const rows = await tx
        .select({ id: nhanhProducts.nhanhId, w: nhanhProducts.weight })
        .from(nhanhProducts)
        .where(
          and(
            inArray(nhanhProducts.nhanhId, wantIds),
            eq(nhanhProducts.businessId, cauHinhNhanh.dungChung ? "" : cauHinhNhanh.businessId),
          ),
        );
      for (const r of rows) if (r.w && r.w > 0) weightById.set(r.id, r.w);
    }

    // CHỐNG TRÙNG KHI NHANH CHẬM (13/10/2026 — chủ: "sale lên đơn bị trùng, crm chưa ghi nhận đơn").
    // 07:33–08:24 13/10 Nhanh trả lời 7–25s → CRM báo lỗi quá giờ dù Nhanh ĐÃ tạo đơn; sale bấm lại
    // → đơn thứ 2 trên Nhanh. Trước khi tạo: khách vừa có đơn trong 20 phút (CRM hoặc chính lần bấm
    // lỗi trước đã lên Nhanh) → hỏi lại, sale xác nhận mới tạo thêm.
    if (!input.xacNhanTrung) {
      const sdt9 = mobile.replace(/\D/g, "").slice(-9);
      const ganDay = await tx.execute<{ ma: string; luc: string }>(sql`
        select s.nhanh_order_id as ma, s.created_at as luc
        from shipping_orders s join leads o on o.id = s.lead_id
        where o.project_id = ${lead.projectId} and s.is_mock = false and s.nhanh_order_id is not null
          and s.status::text not in ('huy')
          and (s.lead_id = ${lead.id} or right(regexp_replace(coalesce(o.phone, ''), '[^0-9]', '', 'g'), 9) = ${sdt9})
          and s.created_at >= now() - interval '20 minutes'
        order by s.created_at desc limit 1`);
      if (ganDay.rows[0]) {
        const g = ganDay.rows[0];
        return fail(
          "nghi_trung",
          `NGHI_TRUNG|Khách vừa có đơn #${g.ma} lên lúc ${gioVn(g.luc)} (có thể là lần bấm trước — Nhanh chậm nhưng đơn vẫn lên). Kiểm tra Tình trạng đơn trước.`,
        );
      }
      const loiTruoc = await tx.execute<{ luc: string }>(sql`
        select created_at as luc from shipping_orders
        where lead_id = ${lead.id} and nhanh_order_id is null and is_mock = false
          and created_at >= now() - interval '20 minutes'
        order by created_at asc limit 1`);
      if (loiTruoc.rows[0]) {
        const da = await donNhanhVuaTao(cauHinhNhanh, mobile, new Date(loiTruoc.rows[0].luc).getTime() - 60_000);
        if (da) {
          return fail(
            "nghi_trung",
            `NGHI_TRUNG|Lần bấm lúc ${gioVn(loiTruoc.rows[0].luc)} báo lỗi nhưng Nhanh ĐÃ tạo đơn #${da.id} cho khách này. CRM sẽ tự nhận đơn đó trong vài phút — không cần lên lại.`,
          );
        }
      }
    }

    // ĐƠN CTV (10/11/2026): khách đặt web qua link CTV mà đơn web đó chưa có đơn Nhanh còn hiệu lực → đây là đơn đầu, tính cho CTV.
    // Ghi mã vào vận đơn + gắn nhãn CTV trên Nhanh (nhãn chưa tạo trên Nhanh thì đơn vẫn lên, chỉ thiếu nhãn).
    const ctv = await donWebCtvChoDon(lead.projectId, mobile).catch((e) => {
      console.error(`${tag} không đọc được đơn web CTV`, e);
      return null;
    });
    const nhanCtv = ctv ? await nhanCtvNhanh(cauHinhNhanh, ctv.ma) : [];
    // UPSALE (16/11/2026): dòng sale đánh dấu Upsale chỉ có nghĩa khi khách có đơn web còn hiệu lực — không thì bỏ cờ.
    const coDonWeb = hasItems && input.items!.some((it) => it.upsale) ? await donWebDeUpsale(lead.id) : null;
    const coUpsale = (i: number) => Boolean(coDonWeb && input.items![i]?.upsale);
    const tienUpsale = coDonWeb ? tinhTienUpsale(input.items!.map((it, i) => ({ ...it, upsale: coUpsale(i) })), ckTungDong) : 0;
    const nhanUp = tienUpsale > 0 ? await nhanUpsaleNhanh(cauHinhNhanh) : [];
    // ĐƠN GỘP NHIỀU ĐƠN WEB (16/11/2026): sale tích các đơn web đơn này gồm → lưu web_lead_ids, đối chiếu ghép đúng thay vì đoán SĐT.
    const moCuaKhach = input.webLeadIds?.length ? await dsDonWebMo(lead.id) : [];
    const webGop = (input.webLeadIds ?? []).map(Number).filter((x) => moCuaKhach.some((w) => w.leadId === x));
    if (ctv) console.info(`${tag} đơn CTV ${ctv.ma} (đơn web lead ${ctv.webLeadId}) nhãn=${nhanCtv.join(",") || "chưa có"}`);

    console.info(
      `${tag} calling Nhanh appOrderId=${appOrderId} cod=${cod} goods=${goods} ship=${shipFee} deposit=${deposit}`,
    );
    const batDauGoi = Date.now();
    let result = await createShipOrder({
      appOrderId,
      customerName: name,
      customerMobile: mobile,
      customerAddress: address,
      customerCityName: input.cityName?.trim() || null,
      customerDistrictName: input.districtName?.trim() || null,
      customerWardName: input.wardName?.trim() || null,
      customerCityId: input.cityId ?? null,
      customerDistrictId: laV2 ? null : (input.districtId ?? null),
      locationVersion: laV2 ? "v2" : "v1",
      customerWardId: input.wardId ?? null,
      nhanhSaleId: cfgSaleId,
      // Kho của job này; chưa cấu hình thì dùng kho mặc định cũ.
      depotId: cauHinhNhanh.depotId ?? NHANH_DEFAULT_DEPOT_ID,
      // NGUỒN CỐ ĐỊNH THEO CẤU HÌNH JOB — cố tình KHÔNG đọc `input.source`.
      // Trình duyệt gửi gì cũng mặc kệ: chặn ở màn hình thôi thì một lệnh gọi API
      // thẳng vẫn nhét được nguồn lạ, mà báo cáo theo nguồn của chị QL thì hỏng im.
      trafficSource: cfgSource,
      trafficSourceId: cfgSourceId, // v3 dùng ID (TLsale=31, CSKH=9) — theo ghi đè nếu có
      codMoney: cod,
      shipFee,
      ...traTruoc.truong,
      carrierId: input.carrierId ?? null,
      carrierServiceId: input.carrierServiceId ?? null,
      customerNote,
      // GHI CHÚ NỘI BỘ = ĐÚNG chữ sale gõ (chủ 10/11/2026: ô này chỉ để lệnh chuyển khoản và
      // lưu ý đặc biệt cho kho đi đơn). Bỏ phần tự ghép "Sale: …" + "CK … (tổng -…)" có từ
      // 05/08/2026 — người lên đơn vẫn lưu ở CRM (created_by), CK đã nằm ở dòng SP trên Nhanh.
      internalNote: input.internalNote?.trim() || undefined,
      // Nhãn khách tính ở SERVER theo tỉnh/TP thật của đơn (Hà Nội = nội, còn lại =
      // tỉnh) — không tin client gửi lên.
      customerTag: customerTag(input.cityId ?? null, input.cityName ?? null, input.carrierId ?? null),
      extraTagIds: [...nhanCtv, ...nhanUp],
      // productList: khách mua NHIỀU mã → mỗi dòng riêng (Nhanh trừ kho đúng từng mã).
      // 1 mã (hoặc client cũ) → giữ đường gộp 1 dòng: giá = TRỌN goods, qty 1.
      // Cả 2 nhánh gửi NGUYÊN GIÁ + `discount` (tiền CK cả dòng) để trên Nhanh hiện đúng
      // nguyên giá và dòng chiết khấu. Nhanh tính Σ(giá×SL − discount) = goodsSauCK →
      // COD Nhanh = goodsSauCK + ship − cọc = codAmount CRM lưu (khớp tuyệt đối).
      productList: hasItems
        ? input.items!.map((it, i) => ({
            name: it.name.trim() || (lead.product ?? "Sản phẩm"),
            quantity: it.quantity,
            price: it.price, // NGUYÊN GIÁ (CK đi riêng ở `discount`)
            discount: ckTungDong[i],
            nhanhProductId: it.nhanhProductId ?? null,
            // KL tra từ DB theo mã SP — KHÔNG tin client (phí ship theo cân nặng).
            weight: weightById.get(it.nhanhProductId ?? -1) ?? null,
            description: coUpsale(i) ? moTaDongUpsale(user.displayName) : null,
          }))
        : [
            {
              name:
                input.productName?.trim() ||
                ((lead.qty ?? 1) > 1
                  ? `${lead.product ?? "Sản phẩm"} (x${lead.qty})`
                  : (lead.product ?? "Sản phẩm")),
              quantity: 1,
              price: goods, // NGUYÊN GIÁ (CK đi riêng ở `discount`)
              discount: ckTungDong[0],
              nhanhProductId: input.nhanhProductId ?? null,
              // Đường 1-dòng gộp: nhân sẵn KL với SL thật của lead (qty), vì quantity
              // gửi Nhanh luôn = 1 để tổng tiền khớp tuyệt đối.
              weight:
                (weightById.get(input.nhanhProductId ?? -1) ?? 0) *
                  Math.max(1, lead.qty ?? 1) || null,
            },
          ],
    },
      // TRUYỀN TÀI KHOẢN CỦA ĐÚNG JOB. Quên đối số này thì đơn bay lên gian hàng
      // job khác mà lại mang mã kho của job này — đơn rơi vào kho lạ.
      cauHinhNhanh,
    );

    // LỖI MẠNG / QUÁ GIỜ (13/10/2026): chưa chắc Nhanh không tạo. Đợi vài giây rồi tra đơn của
    // khách vừa tạo trên Nhanh — thấy thì coi như THÀNH CÔNG (nhận đúng đơn đó), không để sale bấm lại.
    if (!result.ok && !result.isMock && /timeout|abort|fetch failed|ECONN|socket/i.test(JSON.stringify(result.rawResponse ?? ""))) {
      await new Promise((r) => setTimeout(r, 4000));
      const da = await donNhanhVuaTao(cauHinhNhanh, mobile, batDauGoi - 60_000).catch(() => null);
      if (da) {
        console.info(`${tag} Nhanh quá giờ nhưng ĐÃ tạo đơn ${da.id} → nhận đơn này`);
        // Cron có thể đã kéo đơn này về dưới dạng "gõ tay trên Nhanh" → thay bằng dòng CRM bấm.
        await tx.delete(shippingOrders).where(and(eq(shippingOrders.nhanhOrderId, da.id), isNull(shippingOrders.createdBy)));
        result = {
          ok: true,
          isMock: false,
          nhanhOrderId: da.id,
          carrier: da.carrier,
          status: da.status,
          rawRequest: result.rawRequest,
          rawResponse: da.raw,
        };
      } else {
        result = {
          ...result,
          error:
            "Nhanh phản hồi quá chậm — CRM đã tra lại và CHƯA thấy đơn trên Nhanh. Đợi 1–2 phút rồi bấm lên đơn lại (CRM sẽ kiểm tra trùng trước khi tạo).",
        };
      }
    }

    if (!result.ok) {
      // Phase 0: Nhanh (hoặc build payload) TRẢ LỖI → log nguyên văn để chẩn đoán.
      console.error(
        `${tag} Nhanh FAIL isMock=${result.isMock} error=${result.error} rawResponse=${JSON.stringify(result.rawResponse)?.slice(0, 600)}`,
      );
      // Lưu bản ghi lỗi để tra cứu, KHÔNG đổi trạng thái lead, KHÔNG gắn idempotencyKey
      // (để sale sửa & thử lại được — lần thử lại không bị dedup nhầm).
      // codAmount = null: đơn KHÔNG lên được Nhanh (không có nhanhOrderId) → không có
      // khoản COD nào để đối soát. Nếu lưu cod>0, /reconcile sẽ tính vào "COD chưa nhận"
      // ẢO treo vĩnh viễn (webhook/sync không bao giờ khớp được vì thiếu nhanhOrderId).
      await tx.insert(shippingOrders).values({
        leadId: lead.id,
        projectId: lead.projectId,
        status: "cho_xac_nhan",
        codAmount: null,
        customerName: name,
        customerMobile: mobile,
        customerAddress: address,
        shipFee: input.shipFee ?? null,
        note: input.internalNote?.trim() || input.note?.trim() || null,
        isMock: result.isMock,
        rawRequest: result.rawRequest as object,
        rawResponse: result.rawResponse as object,
        createdBy: user.id,
      });
      return { ok: false, error: result.error };
    }

    const now = new Date();
    await tx.insert(shippingOrders).values({
      leadId: lead.id,
      projectId: lead.projectId,
      nhanhOrderId: result.nhanhOrderId,
      carrier: result.carrier,
      status: result.status,
      codAmount: cod,
      discountPercent: pct > 0 ? pct : null,
      customerName: name,
      customerMobile: mobile,
      customerAddress: address,
      shipFee: input.shipFee ?? null,
      note: input.internalNote?.trim() || input.note?.trim() || null,
      idempotencyKey,
      isMock: result.isMock,
      rawRequest: result.rawRequest as object,
      rawResponse: result.rawResponse as object,
      createdBy: user.id,
      maCtv: ctv?.ma ?? null,
      webLeadId: ctv?.webLeadId ?? null,
      tienUpsale: tienUpsale > 0 ? tienUpsale : null,
      upsaleBy: tienUpsale > 0 ? user.id : null,
      webLeadIds: webGop.length ? [...new Set(webGop)] : null,
    });

    // ĐƠN TÁI MUA: ghi doanh thu trong CÙNG giao dịch với vận đơn. Cùng một lần bấm
    // ra cả hàng lẫn tiền — không còn bước thứ hai để quên.
    if (input.taiMua && lead.resaleUserId) {
      const [taiMua] = await tx
        .insert(resaleOrders)
        .values({
          leadId: lead.id,
          projectId: lead.projectId,
          resaleUserId: lead.resaleUserId,
          // TIỀN THỰC THU, không phải nguyên giá (03/09/2026). Đơn có chiết khấu thì
          // Nhanh chỉ thu `goodsSauCK`; ghi `goods` vào đây là doanh thu tái mua bị
          // THỔI LÊN đúng bằng tiền CK, kéo theo cả báo cáo thưởng resale và tỉ lệ up.
          value: goodsSauCK,
          product: hasItems
            ? input.items!.map((it) => it.name.trim()).filter(Boolean).join(" + ")
            : (input.productName?.trim() || lead.product),
          products: hasItems
            ? input.items!.map((it) => ({
                ten: it.name.trim(),
                sl: it.quantity,
                gia: it.price,
              }))
            : [
                {
                  ten: input.productName?.trim() || lead.product || "Sản phẩm",
                  sl: 1,
                  // Snapshot dòng hàng giữ NGUYÊN GIÁ (khớp cách Nhanh hiển thị: nguyên giá
                  // + dòng chiết khấu riêng). Tổng thực thu nằm ở `value` phía trên.
                  gia: goods,
                },
              ],
          note: input.internalNote?.trim() || null,
          closedAt: now,
          // Cùng khoá chống trùng với vận đơn: bấm hai lần chỉ ra một đơn, một khoản.
          idempotencyKey: idempotencyKey ? `tm-${idempotencyKey}` : null,
          createdBy: user.id,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: resaleOrders.id });
      if (taiMua) {
        await tx.insert(leadActivities).values({
          leadId: lead.id,
          userId: user.id,
          type: "tai_mua",
          // In ĐÚNG số đã ghi vào resale_orders.value (tiền thực thu sau CK), nếu không
          // nhật ký và báo cáo nói hai con số khác nhau cho cùng một đơn.
          content:
            `Đơn tái mua ${goodsSauCK.toLocaleString("vi-VN")}₫` +
            (chietKhau > 0
              ? ` (nguyên giá ${goods.toLocaleString("vi-VN")}₫ − CK ${chietKhau.toLocaleString("vi-VN")}₫)`
              : "") +
            ` — đã đẩy sang Nhanh.vn`,
        });
        idTaiMua = taiMua.id;
      }
    }

    // ĐỒNG BỘ NGƯỢC "tiền hàng" -> giá trị thật khi chốt. Trước đây sale sửa Tiền hàng
    // trong dialog thì COD đi theo số mới nhưng leads.real_value GIỮ số cũ → báo cáo
    // doanh thu và tiền thực thu trôi xa nhau vĩnh viễn, không ai biết. Nay 2 nơi là
    // MỘT số. Đã bắn CAPI rồi thì Meta giữ giá cũ → gắn cờ + ghi vết như route status.
    //
    // 03/09/2026 — DÙNG `goodsSauCK`, KHÔNG PHẢI `goods`. Chính khối này đặt mục tiêu
    // "doanh thu ghi nhận = tiền thực thu", nhưng đơn có chiết khấu thì Nhanh chỉ thu
    // `goodsSauCK` (đã trừ CK) trong khi ta lại ghi nguyên giá → doanh thu cao hơn tiền
    // về đúng bằng tiền CK, và Purchase CAPI cũng báo Meta số cao hơn thực tế nên tối ưu
    // quảng cáo chạy trên giá trị ảo.
    if (goodsSauCK > 0 && goodsSauCK !== lead.realValue) {
      const capiStale = lead.capiPurchaseSent;
      // Lead đang chot/len_don (đã guard trên) + CAPI chưa bắn → bắn bù sau commit.
      if (!capiStale) backfillCapi = true;
      await tx
        .update(leads)
        .set({
          realValue: goodsSauCK,
          ...(capiStale && { capiValueChanged: true }),
          updatedAt: now,
        })
        .where(eq(leads.id, lead.id));
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "note",
        content:
          `Giá trị thật khi chốt cập nhật theo đơn giao: ` +
          `${(lead.realValue ?? 0).toLocaleString("vi-VN")}₫ → ${goodsSauCK.toLocaleString("vi-VN")}₫` +
          (chietKhau > 0 ? ` (đã trừ CK ${chietKhau.toLocaleString("vi-VN")}₫)` : "") +
          (capiStale ? " · CẢNH BÁO: đã bắn Purchase CAPI, Meta giữ giá cũ." : ""),
      });
    }

    // chốt -> lên đơn (nếu chưa)
    if (lead.status !== "len_don") {
      if (laDoiPageChat) {
        // CSKH page chốt ngay trong chat: khách từ bất kỳ trạng thái nào (thường "Chờ
        // chia") sang thẳng "Đã lên đơn", ghi luôn mốc chốt nếu chưa có — để báo cáo
        // theo ngày chốt và Purchase CAPI (chạy hậu-commit, tự kiểm lại) thấy đơn này.
        await tx
          .update(leads)
          .set({
            status: "len_don",
            closedAt: sql`coalesce(${leads.closedAt}, ${now})`,
            updatedAt: now,
          })
          .where(and(eq(leads.id, lead.id), sql`${leads.status} <> 'len_don'`));
      } else {
        await tx
          .update(leads)
          .set({ status: "len_don", updatedAt: now })
          .where(and(eq(leads.id, lead.id), eq(leads.status, "chot")));
      }
    }

    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: user.id,
      type: "len_don",
      content: `Lên đơn Nhanh.vn ${result.nhanhOrderId}${result.isMock ? " (thử/mock)" : ""} · COD ${cod.toLocaleString("vi-VN")}₫`,
    });

    return {
      ok: true,
      isMock: result.isMock,
      nhanhOrderId: result.nhanhOrderId,
      status: result.status,
    };
  });

  // HẬU-COMMIT: firePurchaseForLead tự re-check guard (status/cờ/config) nên idempotent.
  if (shipResult.ok && backfillCapi) {
    after(async () => {
      try {
        await firePurchaseForLead(lead.id);
      } catch (err) {
        console.error(`${tag} firePurchaseForLead lỗi:`, err);
      }
    });
  }

  // PHÍ SHIP BÁO KHÁCH — phải set RIÊNG sau khi tạo đơn.
  //
  // Nhanh bỏ qua im lặng `customerShipFee` khi đơn không kèm khối `carrier`, mà đường
  // duy nhất đi được với hãng ngoài lại là KHÔNG kèm khối đó. Không set thì khách bị
  // thu thiếu đúng số phí ship và không ai biết — đơn 835270543 hụt 30.000đ.
  //
  // Chạy trong `after()` để không giữ người bán chờ, nhưng lỗi thì LA TO trong log:
  // đây là chênh lệch tiền giữa CRM và Nhanh, không được im lặng.
  if (shipResult.ok && !shipResult.isMock && (input.shipFee ?? 0) > 0) {
    const maDon = shipResult.nhanhOrderId;
    const phi = input.shipFee!;
    after(async () => {
      const r = await datPhiShipBaoKhach(maDon, phi, cauHinhNhanh);
      if (r.ok) {
        console.info(`${tag} da set phi ship bao khach ${phi} cho don ${maDon}`);
      } else {
        console.error(
          `${tag} KHONG set duoc phi ship ${phi} cho don ${maDon}: ${r.loi} — ` +
            `Nhanh se thu THIEU ${phi}d so voi COD ghi trong CRM. Phai sua tay ben Nhanh.`,
        );
      }
    });
  }

  // Đơn tái mua vừa ghi cùng lần lên đơn → bắn Purchase, hậu-commit như đường cũ.
  if (idTaiMua) {
    const id = idTaiMua;
    after(async () => {
      try {
        await fireResalePurchase(id);
      } catch (err) {
        console.error(`${tag} fireResalePurchase lỗi:`, err);
      }
    });
  }

  // BÁO ADMIN CÓ ĐƠN MỚI (23/11/2026 — chủ): đơn thật do tài khoản KHÁC admin lên → thông báo đẩy cho admin.
  if (shipResult.ok && !shipResult.isMock && user.role !== "admin") {
    const maDon = shipResult.nhanhOrderId;
    after(() =>
      baoDonMoiChoAdmin({
        nguoiLenId: user.id,
        nguoiLen: user.displayName,
        projectId: lead.projectId,
        maNhanh: maDon,
        tenKhach: lead.name,
        soSanPham: Array.isArray(input.items) ? input.items.filter((it) => (it.price ?? 0) > 0).length : 0,
      }),
    );
  }
  return shipResult;
}

const gioVn = (v: string | Date) =>
  new Date(v).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

/**
 * Đơn trên Nhanh của SĐT này tạo từ `tuMs` (13/10/2026 — chống trùng khi Nhanh chậm). Đọc danh sách
 * đơn hôm nay (vài trang) và khớp 9 số cuối SĐT người nhận. null = không thấy / không hỏi được.
 */
async function donNhanhVuaTao(
  cred: NhanhCred,
  mobile: string,
  tuMs: number,
): Promise<{ id: string; status: ShippingStatusValue; carrier: string | null; raw: unknown } | null> {
  const sdt9 = mobile.replace(/\D/g, "").slice(-9);
  if (sdt9.length < 9) return null;
  const den = vnDateStr(new Date());
  const tu = vnDateStr(new Date(tuMs));
  for (let trang = 1, tong = 1; trang <= tong && trang <= 3; trang++) {
    const r = await listNhanhOrders(tu, den, trang, 100, undefined, cred);
    tong = r.totalPages;
    const thay = r.orders
      .filter((o) => o.customerMobile.replace(/\D/g, "").slice(-9) === sdt9)
      .filter((o) => {
        const t = Number((o.raw as { info?: { createdAt?: number } })?.info?.createdAt ?? 0) * 1000;
        return t >= tuMs;
      })
      .sort((a, b) => Number(b.id) - Number(a.id))[0];
    if (thay) return { id: thay.id, status: mapNhanhStatus(thay.statusCode || thay.statusName), carrier: thay.carrierName, raw: thay.raw };
  }
  return null;
}
