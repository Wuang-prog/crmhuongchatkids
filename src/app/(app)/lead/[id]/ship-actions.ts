"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  leadActivities,
  leads,
  nhanhSettings,
  shippingOrders,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { createShipOrder } from "@/lib/nhanh";

export type ShipInput = {
  leadId: number;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  // Địa giới (v2 dùng TÊN) — tùy chọn, để trống thì nhân viên chọn trong Nhanh
  cityName?: string;
  districtName?: string;
  wardName?: string;
  codAmount: number | null;
  shipFee?: number | null;
  moneyDeposit?: number | null; // tiền cọc/CK trước
  carrierId?: number | null; // 12 = tự vận chuyển
  source?: string; // nguồn đơn (đã derive + sale sửa được)
  customerNote?: string; // ghi chú khách (in đơn)
  internalNote?: string; // ghi chú nội bộ (kèm tên sale)
  note?: string; // tương thích cũ (ghi vào note bản ghi + customerNote)
};

export type ShipResult =
  | { ok: true; isMock: boolean; nhanhOrderId: string; status: string }
  | { ok: false; error: string };

/** Lên đơn giao hàng (Nhanh.vn) cho 1 lead đã chốt. */
export async function createShippingOrder(input: ShipInput): Promise<ShipResult> {
  const user = await requireUser();

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, input.leadId),
  });
  if (!lead) return { ok: false, error: "Không tìm thấy lead." };

  // Phân quyền: admin toàn quyền; ql phải là member project; sale chỉ lead của mình.
  const isManager = user.role === "admin" || user.role === "ql";
  if (isManager) {
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return { ok: false, error: "Bạn không thuộc job của lead này." };
      }
    }
  } else if (user.role === "sale") {
    // Bị gỡ khỏi project = mất quyền thao tác lead project đó (kể cả lead cũ của mình)
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(lead.projectId)) {
      return { ok: false, error: "Bạn không còn thuộc job của lead này." };
    }
    const mine = lead.assignedTo === user.id || lead.resaleUserId === user.id;
    if (!mine) return { ok: false, error: "Chỉ lên đơn cho lead của bạn." };
  } else {
    return { ok: false, error: "Không đủ quyền." };
  }

  // Chỉ lead đã chốt/đã lên đơn (cho phép lên lại khi giao lại/đổi trả).
  if (lead.status !== "chot" && lead.status !== "len_don") {
    return { ok: false, error: "Chỉ lên đơn cho lead đã Chốt." };
  }

  const name = input.customerName.trim() || lead.name;
  const mobile = input.customerMobile.trim() || lead.phone;
  if (!mobile) return { ok: false, error: "Thiếu số điện thoại giao hàng." };

  const cod = input.codAmount ?? lead.realValue ?? lead.value ?? 0;
  const address = input.customerAddress.trim() || lead.address;

  // Cấu hình Nhanh cấp project (config UI sửa được); mặc định = giá trị thật đã tra:
  // nguồn "TLsale" (id 31), NV tlsale (id 3666391), kho Hương Chất Kids (216221).
  const settings = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, lead.projectId),
  });
  const NHANH_DEFAULT_SOURCE = "TLsale";
  const NHANH_DEFAULT_SALE_ID = 3666391;
  const NHANH_DEFAULT_DEPOT_ID = 216221;
  const cfgSource = settings?.sourceDefault?.trim() || NHANH_DEFAULT_SOURCE;
  const cfgSaleId = settings?.nhanhStaffId
    ? Number(settings.nhanhStaffId)
    : NHANH_DEFAULT_SALE_ID;
  const customerNote = (input.customerNote ?? input.note)?.trim() || undefined;

  const result = await createShipOrder({
    appOrderId: String(lead.id),
    customerName: name,
    customerMobile: mobile,
    customerAddress: address,
    customerCityName: input.cityName?.trim() || null,
    customerDistrictName: input.districtName?.trim() || null,
    customerWardName: input.wardName?.trim() || null,
    nhanhSaleId: cfgSaleId,
    depotId: NHANH_DEFAULT_DEPOT_ID,
    trafficSource: input.source?.trim() || cfgSource, // nguồn cố định "TLsale"
    codMoney: cod,
    shipFee: input.shipFee ?? null,
    moneyDeposit: input.moneyDeposit ?? null,
    carrierId: input.carrierId ?? null,
    customerNote,
    internalNote: input.internalNote?.trim() || undefined,
    productList: [
      {
        name: lead.product ?? "Sản phẩm",
        quantity: lead.qty ?? 1,
        price: lead.realValue ?? lead.value ?? 0,
      },
    ],
  });

  if (!result.ok) {
    // Vẫn lưu bản ghi lỗi để tra cứu, nhưng không đổi trạng thái lead.
    await db.insert(shippingOrders).values({
      leadId: lead.id,
      projectId: lead.projectId,
      status: "cho_xac_nhan",
      codAmount: cod,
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
  await db.transaction(async (tx) => {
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
      isMock: result.isMock,
      rawRequest: result.rawRequest as object,
      rawResponse: result.rawResponse as object,
      createdBy: user.id,
    });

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
  });

  return {
    ok: true,
    isMock: result.isMock,
    nhanhOrderId: result.nhanhOrderId,
    status: result.status,
  };
}
