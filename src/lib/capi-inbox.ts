import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  channelAccounts,
  conversations,
  leads,
  projectAdConfigs,
  shippingOrders,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { sendCapiEvent } from "@/lib/fb-capi";
import { isValidVnPhone } from "@/lib/lead-quality";
import { MIN_MONEY_VND } from "@/lib/money";

// ════════════════════════════════════════════════════════════════════════════
// HAI TÍN HIỆU THÊM CHO META (sếp 15/09/2026: "input data càng nhiều — và đúng — thì FB
// tối ưu càng ổn"; chị My: Ads Manager HCK hiện 157 lượt mua · 0₫ vì đơn lên ở Nhanh).
//
//  1. "LeadSubmitted" từ INBOX: hội thoại có SĐT → gắn được lead. Kèm PSID + page nên
//     Meta gán về đúng quảng cáo tin nhắn. Tín hiệu giữa phễu: dày hơn Purchase, sạch
//     hơn "bắt đầu hội thoại". Mỗi hội thoại một lần (`conversations.capi_lead_at`).
//     ⚠️ Kênh business_messaging có BỘ EVENT RIÊNG — không nhận "Lead" hay "Contact"
//     (xem chú thích tại chỗ gọi sendCapiEvent bên dưới).
//  2. "Purchase" cho ĐƠN KÉO TỪ NHANH (createdBy null): trước đây bỏ qua vì tưởng hệ kia
//     đã bắn — thực tế bên kia bắn không có value. Mỗi đơn thành công một event, value =
//     COD, event_id theo mã đơn Nhanh (`shipping_orders.capi_sent_at`).
//
// Luật chung giữ nguyên với Purchase cũ: bỏ đầu số ảo, sàn 50.000₫, chỉ trong 7 ngày
// (Meta không nhận event cũ hơn), có PSID thì đi đường business_messaging.
// ════════════════════════════════════════════════════════════════════════════

const BAY_NGAY_MS = 7 * 86400_000;

async function cauHinh(projectId: number) {
  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, projectId),
  });
  if (!cfg?.capiEnabled || !cfg.fbPixelId || !cfg.fbCapiTokenCipher)
    return null;
  try {
    return {
      pixelId: cfg.fbPixelId,
      token: decryptSecret(cfg.fbCapiTokenCipher),
      testEventCode: cfg.capiTestEventCode,
    };
  } catch {
    return null;
  }
}

/** PSID + page của hội thoại inbox gắn với lead (mới nhất). */
async function inboxCuaLead(leadId: number) {
  const r = await db
    .select({
      psid: conversations.khachExternalId,
      pageId: channelAccounts.externalId,
      kenh: channelAccounts.kenh,
    })
    .from(conversations)
    .innerJoin(
      channelAccounts,
      eq(channelAccounts.id, conversations.channelAccountId),
    )
    .where(
      and(
        eq(conversations.leadId, leadId),
        isNotNull(conversations.khachExternalId),
      ),
    )
    .orderBy(desc(conversations.tinCuoiAt))
    .limit(1);
  const h = r[0];
  if (!h?.psid || !h.pageId || !/^\d{5,}$/.test(h.psid)) return null;
  if (h.kenh !== "facebook" && h.kenh !== "instagram") return null;
  return {
    pageId: h.pageId,
    psid: h.psid,
    kenh: (h.kenh === "instagram" ? "instagram" : "messenger") as
      "messenger" | "instagram",
  };
}

/**
 * Bắn "Lead" cho MỘT hội thoại vừa gắn lead. Gọi được nhiều lần — tự bỏ qua nếu đã bắn,
 * chưa gắn lead, không có PSID, hay hội thoại cũ quá 7 ngày.
 */
export async function banLeadInbox(
  conversationId: number,
): Promise<"sent" | "skipped" | "failed" | "chua_noi_page"> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht || !ht.leadId || ht.capiLeadAt) return "skipped";
  if (!ht.khachExternalId || !/^\d{5,}$/.test(ht.khachExternalId))
    return "skipped";
  if (ht.tinCuoiAt && Date.now() - ht.tinCuoiAt.getTime() > BAY_NGAY_MS)
    return "skipped";

  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk || (tk.kenh !== "facebook" && tk.kenh !== "instagram"))
    return "skipped";
  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, ht.leadId),
  });
  if (!lead || !isValidVnPhone(lead.phone)) return "skipped";
  const cfg = await cauHinh(ht.projectId);
  if (!cfg) return "skipped";

  const res = await sendCapiEvent({
    pixelId: cfg.pixelId,
    accessToken: cfg.token,
    testEventCode: cfg.testEventCode,
    /**
     * "LeadSubmitted" — KHÔNG phải "Lead", cũng KHÔNG phải "Contact" (21/09/2026).
     *
     * Kênh `business_messaging` chỉ nhận một BỘ EVENT RIÊNG, khác hẳn bộ event website.
     * Danh sách Meta công bố: Purchase · LeadSubmitted · InitiateCheckout · AddToCart ·
     * ViewContent · OrderCreated · OrderShipped · OrderDelivered · OrderCanceled ·
     * OrderReturned · CartAbandoned · QualifiedLead · RatingProvided · ReviewProvided.
     * (developers.facebook.com/docs/marketing-api/conversions-api/business-messaging)
     *
     * Bản đầu gửi "Lead" → Meta từ chối 100% với code 100 / subcode 2804066 «Sự kiện
     * nhắn tin có loại sự kiện không hợp lệ». Từ 15/09 đến 21/09: 0 event gửi được, 74
     * hội thoại xếp hàng, không ai biết vì log chỉ ghi mã 400 chứ không ghi nội dung.
     * Thử "Contact" cũng bị từ chối y hệt — vì nó cũng không có trong danh sách trên.
     *
     * "LeadSubmitted" đúng ngữ nghĩa: khách nhắn tin và ĐỂ LẠI SỐ, tức đã gửi thông tin
     * liên hệ. Giữ nguyên `event_id` cũ (chưa event nào gửi đi nên không lệch lịch sử).
     */
    eventName: "LeadSubmitted",
    eventId: `lead-inbox-${ht.id}`,
    actionSource: "business_messaging",
    khongGuiLaiKhiChuaNoiPage: true,
    messagingChannel: tk.kenh === "instagram" ? "instagram" : "messenger",
    eventTime: ht.tinCuoiAt ?? new Date(),
    userData: {
      phone: lead.phone,
      name: lead.name,
      pageId: tk.externalId,
      pageScopedUserId: ht.khachExternalId,
    },
    customData: { content_name: lead.product ?? undefined },
  });
  if (!res.ok) {
    const sub = (res.body as { error?: { error_subcode?: number } })?.error
      ?.error_subcode;
    if (sub === 2804131) {
      console.warn(
        `[capi] Lead inbox #${ht.id}: tập dữ liệu chưa nối page ${tk.externalId} — chờ chủ nối trong Events Manager`,
      );
      return "chua_noi_page";
    }
    // 21/09/2026 — GHI CẢ NỘI DUNG LỖI. Trước đây chỉ ghi mã 400, nên suốt 6 ngày
    // 74 hội thoại thất bại mà không ai biết Meta từ chối vì gì (nhánh Purchase bên
    // dưới vốn đã ghi body — hai nhánh phải nói cùng một thứ tiếng).
    console.warn(
      `[capi] Lead inbox #${ht.id} lỗi HTTP ${res.status}`,
      JSON.stringify(res.body).slice(0, 300),
    );
    return "failed";
  }
  await db
    .update(conversations)
    .set({ capiLeadAt: new Date() })
    .where(eq(conversations.id, ht.id));
  return "sent";
}

/** Quét những hội thoại đã gắn lead trong 7 ngày mà chưa bắn "Lead" — cron gọi. */
export async function banLeadInboxConThieu(
  soToiDa = 30,
): Promise<{ quet: number; gui: number; hong: number }> {
  const ds = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        isNotNull(conversations.leadId),
        isNull(conversations.capiLeadAt),
        isNotNull(conversations.khachExternalId),
        gt(conversations.tinCuoiAt, new Date(Date.now() - BAY_NGAY_MS)),
      ),
    )
    .orderBy(desc(conversations.tinCuoiAt))
    .limit(soToiDa);
  let gui = 0;
  let hong = 0;
  for (const h of ds) {
    try {
      const kq = await banLeadInbox(h.id);
      if (kq === "sent") gui++;
      // Page chưa nối vào tập dữ liệu: mọi hội thoại còn lại cũng sẽ bị từ chối y vậy.
      if (kq === "chua_noi_page") break;
      // Không có cấu hình / không đủ điều kiện → đánh dấu để không quét lại mãi.
      if (kq === "skipped") {
        await db
          .update(conversations)
          .set({ capiLeadAt: new Date(0) })
          .where(
            and(eq(conversations.id, h.id), isNull(conversations.capiLeadAt)),
          );
      }
      // ⚠️ 21/09/2026 — LỖI CŨNG PHẢI ĐÁNH DẤU.
      // Trước đây hỏng thì không ghi gì, nên lượt cron sau lấy lại ĐÚNG 30 hội thoại
      // đó, hỏng tiếp, mãi mãi. Đo được: từ 15/09 tới 21/09 gửi thành công 0 event,
      // 74 hội thoại xếp hàng — 44 cái sau 30 cái đầu KHÔNG BAO GIỜ tới lượt (nghẽn
      // đầu hàng), mà log thì đầy dòng 400 lặp lại của cùng mấy id.
      // Nay hỏng N lần liên tiếp thì bỏ qua hẳn hội thoại đó để hàng đợi chạy tiếp;
      // số lần đếm trong `source_meta` của chính hội thoại (không thêm cột).
      if (kq === "failed") {
        hong++;
        await ghiNhanHong(h.id);
      }
    } catch (e) {
      console.warn(
        `[capi] Lead inbox #${h.id}:`,
        e instanceof Error ? e.message : e,
      );
    }
  }
  return { quet: ds.length, gui, hong };
}

/** Số lần bắn hỏng liên tiếp thì thôi không thử hội thoại đó nữa. */
const HONG_TOI_DA = 3;

/**
 * Đếm lần hỏng; chạm trần thì đánh dấu bỏ qua (mốc 1970, cùng quy ước với `skipped`)
 * để hàng đợi không nghẽn ở vài hội thoại hỏng vĩnh viễn.
 */
async function ghiNhanHong(conversationId: number): Promise<void> {
  const r = await db.execute<{ so: number }>(sql`
    update conversations
       set nhan_capi_hong = coalesce(nhan_capi_hong, 0) + 1,
           capi_lead_at = case
             when coalesce(nhan_capi_hong, 0) + 1 >= ${HONG_TOI_DA}
               then to_timestamp(0) else capi_lead_at end
     where id = ${conversationId}
     returning nhan_capi_hong as so
  `);
  const so = Number(r.rows[0]?.so ?? 0);
  if (so === HONG_TOI_DA) {
    console.warn(
      `[capi] Lead inbox #${conversationId}: hỏng ${so} lần liên tiếp — bỏ qua để hàng đợi chạy tiếp. Xem log dòng trên để biết Meta từ chối vì gì.`,
    );
  }
}

/**
 * Bắn Purchase cho đơn KÉO TỪ NHANH thành công trong 7 ngày, chưa báo Meta. Đơn lên từ CRM
 * (createdBy có giá trị) KHÔNG đi đường này — lead của nó đã bắn Purchase lúc chốt.
 */
export async function banPurchaseDonNhanhConThieu(
  soToiDa = 40,
): Promise<{ quet: number; gui: number; boQua: number }> {
  const ds = await db
    .select({
      id: shippingOrders.id,
      leadId: shippingOrders.leadId,
      projectId: shippingOrders.projectId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      cod: shippingOrders.codAmount,
      phone: shippingOrders.customerMobile,
      ten: shippingOrders.customerName,
      createdAt: shippingOrders.createdAt,
      shippedAt: shippingOrders.shippedAt,
    })
    .from(shippingOrders)
    .where(
      and(
        isNotNull(shippingOrders.nhanhOrderId),
        isNull(shippingOrders.createdBy),
        isNull(shippingOrders.capiSentAt),
        eq(shippingOrders.isMock, false),
        eq(shippingOrders.status, "da_giao"),
        gt(shippingOrders.createdAt, new Date(Date.now() - BAY_NGAY_MS)),
      ),
    )
    .orderBy(desc(shippingOrders.createdAt))
    .limit(soToiDa);

  let gui = 0;
  let boQua = 0;
  const danhDau = (id: number, luc: Date) =>
    db
      .update(shippingOrders)
      .set({ capiSentAt: luc })
      .where(eq(shippingOrders.id, id));

  for (const d of ds) {
    const value = Number(d.cod ?? 0);
    const phone = d.phone ?? "";
    // Không đủ điều kiện → đánh dấu bằng mốc 1970 để không quét lại; vẫn phân biệt được
    // với đơn đã bắn thật (mốc thật).
    if (value < MIN_MONEY_VND || !isValidVnPhone(phone)) {
      await danhDau(d.id, new Date(0));
      boQua++;
      continue;
    }
    const cfg = await cauHinh(d.projectId);
    if (!cfg) {
      boQua++;
      continue; // job chưa cắm CAPI — để đó, cấu hình xong sẽ bắn (còn trong 7 ngày)
    }
    const lead = d.leadId
      ? await db.query.leads.findFirst({ where: eq(leads.id, d.leadId) })
      : null;
    const inbox = d.leadId
      ? await inboxCuaLead(d.leadId).catch(() => null)
      : null;
    const luc = d.createdAt ?? new Date();

    const res = await sendCapiEvent({
      pixelId: cfg.pixelId,
      accessToken: cfg.token,
      testEventCode: cfg.testEventCode,
      eventName: "Purchase",
      eventId: `purchase-nhanh-${d.nhanhOrderId}`,
      actionSource: inbox ? "business_messaging" : "other",
      messagingChannel: inbox?.kenh,
      eventTime: luc,
      userData: {
        phone,
        name: lead?.name ?? d.ten ?? undefined,
        city: lead?.address ?? undefined,
        ...(inbox
          ? { pageId: inbox.pageId, pageScopedUserId: inbox.psid }
          : {}),
      },
      customData: {
        value,
        currency: "VND",
        content_name: lead?.product ?? undefined,
        content_type: "product",
        order_id: d.nhanhOrderId ?? undefined,
      },
    });
    if (res.ok) {
      await danhDau(d.id, new Date());
      gui++;
    } else {
      console.warn(
        `[capi] Purchase đơn Nhanh ${d.nhanhOrderId} lỗi HTTP ${res.status}`,
        JSON.stringify(res.body).slice(0, 200),
      );
    }
  }
  return { quet: ds.length, gui, boQua };
}

/** Đơn Nhanh đã giao nhưng chưa báo Meta — để màn sức khoẻ/Ads nhìn. */
export async function soDonNhanhChuaBaoMeta(
  projectId: number,
): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(shippingOrders)
    .where(
      and(
        eq(shippingOrders.projectId, projectId),
        isNotNull(shippingOrders.nhanhOrderId),
        isNull(shippingOrders.createdBy),
        isNull(shippingOrders.capiSentAt),
        eq(shippingOrders.isMock, false),
        eq(shippingOrders.status, "da_giao"),
        gt(shippingOrders.createdAt, new Date(Date.now() - BAY_NGAY_MS)),
      ),
    );
  return Number(n);
}
