"use server";

import { after } from "next/server";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  leadActivities,
  leads,
  nhanhProducts,
  nhanhSettings,
  shippingOrders,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { customerTag } from "@/lib/customer-tag";
import { blockedWholesale } from "@/lib/wholesale";
import { getMemberProjectIds } from "@/lib/api";
import { createShipOrder } from "@/lib/nhanh";
import { firePurchaseForLead } from "@/lib/purchase-capi";
import { clampDeposit, computeCod, isValidMoney, sumOrderLines } from "@/lib/money";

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
  // Tiền hàng (giá trị SP) — mặc định = real_value khi chốt; COD tính từ đây.
  goodsAmount?: number | null;
  shipFee?: number | null;
  moneyDeposit?: number | null; // tiền cọc/CK trước
  carrierId?: number | null; // 12 = tự vận chuyển
  /**
   * Mã DỊCH VỤ của hãng (carrier.serviceId). Thiếu là Nhanh từ chối đơn:
   * {"carrierServiceId":"carrier.serviceId không hợp lệ"} — 11/08/2026 sale chọn
   * JT Express, điền đủ mọi ô mà vẫn không gửi được đơn nào.
   */
  carrierServiceId?: number | null;
  source?: string; // nguồn đơn (đã derive + sale sửa được)
  customerNote?: string; // ghi chú khách (in đơn)
  internalNote?: string; // ghi chú nội bộ (kèm tên sale)
  note?: string; // tương thích cũ (ghi vào note bản ghi + customerNote)
  idempotencyKey?: string; // 1 khóa/lần bấm — chống lên đơn nhân đôi (double COD)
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
  }[];
};

export type ShipResult =
  | { ok: true; isMock: boolean; nhanhOrderId: string; status: string }
  | { ok: false; error: string };

/** Lên đơn giao hàng (Nhanh.vn) cho 1 lead đã chốt. */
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
  } else {
    return fail("role_denied", "Không đủ quyền.");
  }

  // Chỉ lead đã chốt/đã lên đơn (cho phép lên lại khi giao lại/đổi trả).
  if (lead.status !== "chot" && lead.status !== "len_don") {
    return fail(`bad_status(${lead.status})`, "Chỉ lên đơn cho lead đã Chốt.");
  }

  const name = input.customerName.trim() || lead.name;
  const mobile = input.customerMobile.trim() || lead.phone;
  if (!mobile) return fail("no_mobile", "Thiếu số điện thoại giao hàng.");

  // ĐỦ ĐỊA GIỚI 3 CẤP — hãng vận chuyển bắt buộc; thiếu Phường/Xã thì đơn về Nhanh
  // nhưng không đẩy sang J&T được, kho phải sửa tay từng đơn (audit 03/08/2026).
  // Chặn ở SERVER vì client chỉ là lớp ngoài (server action gọi thẳng được).
  if (!input.cityId || !input.districtId || !input.wardId) {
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
  // Cọc không vượt quá (hàng + ship): clamp để COD ≥ 0 VÀ dùng CÙNG số này cho payload
  // Nhanh → COD Nhanh = goods − deposit + ship = cod (không lệch, không âm phía Nhanh).
  const deposit = clampDeposit(dRes.val!, goods, shipFee);
  const cod = computeCod(goods, shipFee, dRes.val!);
  const address = input.customerAddress.trim() || lead.address;

  // Cấu hình Nhanh cấp project (config UI sửa được); mặc định = giá trị thật đã tra:
  // nguồn "TLsale" (id 31), NV tlsale (id 3666391), kho Hương Chất Kids (216221).
  const settings = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, lead.projectId),
  });
  const NHANH_DEFAULT_SOURCE = "TLsale";
  const NHANH_DEFAULT_SOURCE_ID = 31; // TLsale = 31 (v3 dùng ID; đã tra sẵn)
  const NHANH_DEFAULT_SALE_ID = 3666391;
  const NHANH_DEFAULT_DEPOT_ID = 216221;
  const cfgSource = settings?.sourceDefault?.trim() || NHANH_DEFAULT_SOURCE;
  const cfgSaleId = settings?.nhanhStaffId
    ? Number(settings.nhanhStaffId)
    : NHANH_DEFAULT_SALE_ID;
  const customerNote = (input.customerNote ?? input.note)?.trim() || undefined;
  const keyRaw = input.idempotencyKey?.trim();
  const idempotencyKey = keyRaw ? keyRaw.slice(0, 100) : null;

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
    const existingCount = await tx.$count(
      shippingOrders,
      and(
        eq(shippingOrders.leadId, lead.id),
        isNotNull(shippingOrders.nhanhOrderId),
      ),
    );
    const appOrderId =
      existingCount > 0 ? `${lead.id}-r${existingCount + 1}` : String(lead.id);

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
        .where(inArray(nhanhProducts.nhanhId, wantIds));
      for (const r of rows) if (r.w && r.w > 0) weightById.set(r.id, r.w);
    }

    console.info(
      `${tag} calling Nhanh appOrderId=${appOrderId} cod=${cod} goods=${goods} ship=${shipFee} deposit=${deposit}`,
    );
    const result = await createShipOrder({
      appOrderId,
      customerName: name,
      customerMobile: mobile,
      customerAddress: address,
      customerCityName: input.cityName?.trim() || null,
      customerDistrictName: input.districtName?.trim() || null,
      customerWardName: input.wardName?.trim() || null,
      customerCityId: input.cityId ?? null,
      customerDistrictId: input.districtId ?? null,
      customerWardId: input.wardId ?? null,
      nhanhSaleId: cfgSaleId,
      depotId: NHANH_DEFAULT_DEPOT_ID,
      trafficSource: input.source?.trim() || cfgSource, // nguồn cố định "TLsale"
      trafficSourceId: NHANH_DEFAULT_SOURCE_ID, // v3 (TLsale=31)
      codMoney: cod,
      shipFee,
      moneyDeposit: deposit,
      carrierId: input.carrierId ?? null,
      carrierServiceId: input.carrierServiceId ?? null,
      customerNote,
      // TÊN SALE LÊN ĐƠN — 05/08/2026, đội vận hành báo đơn về Nhanh "không có tên
      // sale" nên phải dò tay từng đơn. Nhanh chỉ nhận `saleId` (một tài khoản dùng
      // chung "Telesale" cho cả nhóm) và API v3 KHÔNG cho lấy danh sách nhân viên để
      // map từng người sang id riêng — nên tên người lên đơn được ghép vào ghi chú nội
      // bộ, chỗ này in ra trên đơn cho kho đọc. Ghi chú sale tự nhập vẫn giữ nguyên
      // phía sau. (Có mã nhân viên Nhanh của từng người thì thay bằng saleId riêng.)
      internalNote:
        [`Sale: ${user.displayName || user.username}`, input.internalNote?.trim()]
          .filter(Boolean)
          .join(" — ") || undefined,
      // Nhãn khách tính ở SERVER theo tỉnh/TP thật của đơn (Hà Nội = nội, còn lại =
      // tỉnh) — không tin client gửi lên.
      customerTag: customerTag(input.cityId ?? null, input.cityName ?? null),
      // productList: khách mua NHIỀU mã → mỗi dòng riêng (Nhanh trừ kho đúng từng mã).
      // 1 mã (hoặc client cũ) → giữ đường gộp 1 dòng: giá = TRỌN goods, qty 1 (tổng khớp
      // tuyệt đối, không lệch làm tròn). Cả 2 nhánh: Σ(giá×SL) = goods → COD Nhanh khớp.
      productList: hasItems
        ? input.items!.map((it) => ({
            name: it.name.trim() || (lead.product ?? "Sản phẩm"),
            quantity: it.quantity,
            price: it.price,
            nhanhProductId: it.nhanhProductId ?? null,
            // KL tra từ DB theo mã SP — KHÔNG tin client (phí ship theo cân nặng).
            weight: weightById.get(it.nhanhProductId ?? -1) ?? null,
          }))
        : [
            {
              name:
                input.productName?.trim() ||
                ((lead.qty ?? 1) > 1
                  ? `${lead.product ?? "Sản phẩm"} (x${lead.qty})`
                  : (lead.product ?? "Sản phẩm")),
              quantity: 1,
              price: goods,
              nhanhProductId: input.nhanhProductId ?? null,
              // Đường 1-dòng gộp: nhân sẵn KL với SL thật của lead (qty), vì quantity
              // gửi Nhanh luôn = 1 để tổng tiền khớp tuyệt đối.
              weight:
                (weightById.get(input.nhanhProductId ?? -1) ?? 0) *
                  Math.max(1, lead.qty ?? 1) || null,
            },
          ],
    });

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
    });

    // ĐỒNG BỘ NGƯỢC "tiền hàng" -> giá trị thật khi chốt. Trước đây sale sửa Tiền hàng
    // trong dialog thì COD đi theo số mới nhưng leads.real_value GIỮ số cũ → báo cáo
    // doanh thu và tiền thực thu trôi xa nhau vĩnh viễn, không ai biết. Nay 2 nơi là
    // MỘT số. Đã bắn CAPI rồi thì Meta giữ giá cũ → gắn cờ + ghi vết như route status.
    if (goods > 0 && goods !== lead.realValue) {
      const capiStale = lead.capiPurchaseSent;
      // Lead đang chot/len_don (đã guard trên) + CAPI chưa bắn → bắn bù sau commit.
      if (!capiStale) backfillCapi = true;
      await tx
        .update(leads)
        .set({
          realValue: goods,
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
          `${(lead.realValue ?? 0).toLocaleString("vi-VN")}₫ → ${goods.toLocaleString("vi-VN")}₫` +
          (capiStale ? " · CẢNH BÁO: đã bắn Purchase CAPI, Meta giữ giá cũ." : ""),
      });
    }

    // chốt -> lên đơn (nếu chưa)
    if (lead.status !== "len_don") {
      await tx
        .update(leads)
        .set({ status: "len_don", updatedAt: now })
        .where(and(eq(leads.id, lead.id), eq(leads.status, "chot")));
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
  return shipResult;
}
