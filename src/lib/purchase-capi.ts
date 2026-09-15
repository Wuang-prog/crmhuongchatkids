import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  channelAccounts,
  conversations,
  leadActivities,
  leads,
  projectAdConfigs,
  resaleOrders,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { sendCapiEvent } from "@/lib/fb-capi";
import { resolveLeadProvince } from "@/lib/lead-geo";
import { isValidVnPhone } from "@/lib/lead-quality";
import { MIN_MONEY_VND } from "@/lib/money";

/**
 * Lead THỬ NGHIỆM — không bao giờ đẩy lên Meta.
 * Lý do: 21/07/2026 lead #471 "Đơn test" (SĐT 0675920999, đầu số không tồn tại ở VN)
 * bắn một Purchase 2.480.000₫ GIẢ lên Meta. Event_id cố định nên KHÔNG rút lại được —
 * Meta học nhầm tín hiệu chuyển đổi và ROAS ở /ads bị thổi. Chặn từ gốc để lần sau test
 * thoải mái mà không bẩn dữ liệu quảng cáo. Chỉ chặn CAPI, KHÔNG chặn nghiệp vụ CRM.
 */
function looksLikeTestLead(lead: {
  name: string;
  phone: string;
}): string | null {
  if (!isValidVnPhone(lead.phone)) return "phone_not_vn_mobile";
  if (/\btests?\b|thử nghiệm|thu nghiem/i.test(lead.name))
    return "name_looks_test";
  return null;
}

/**
 * KHÁCH ĐẾN TỪ INBOX? Lấy PSID + page của hội thoại gắn với lead (Pancake/FB kéo về đã
 * gắn theo SĐT). Có → Purchase gửi kèm `page_scoped_user_id` + `page_id`,
 * `action_source: business_messaging` — Meta mới gán được đơn về đúng quảng cáo tin
 * nhắn (câu hỏi anh Hoàng 15/09/2026: "lên đơn trên CRM thì máy học có hiệu quả hơn
 * không?" — có, NẾU gửi hai trường này; Pancake không tự làm việc đó cho đơn CRM).
 * Không có hội thoại → trả null, event đi đường cũ (SĐT băm, phone_call).
 */
async function nguonTinNhanCuaLead(leadId: number): Promise<{
  pageId: string;
  psid: string;
  kenh: "messenger" | "instagram";
} | null> {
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
  if (!h?.psid || !h.pageId) return null;
  // PSID phải là số trần; id dạng "page_psid" hay "t_xxx" không phải PSID.
  if (!/^\d{5,}$/.test(h.psid)) return null;
  if (h.kenh !== "facebook" && h.kenh !== "instagram") return null;
  return {
    pageId: h.pageId,
    psid: h.psid,
    kenh: h.kenh === "instagram" ? "instagram" : "messenger",
  };
}

/** Phần user_data + action_source thêm vào khi lead có hội thoại inbox. */
function themInbox(nguon: Awaited<ReturnType<typeof nguonTinNhanCuaLead>>) {
  if (!nguon)
    return {
      userData: {},
      actionSource: undefined as string | undefined,
      messagingChannel: undefined as "messenger" | "instagram" | undefined,
    };
  return {
    userData: { pageId: nguon.pageId, pageScopedUserId: nguon.psid },
    actionSource: "business_messaging" as const,
    messagingChannel: nguon.kenh,
  };
}

export type FireResult =
  | { status: "sent"; eventId: string; value: number }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

/**
 * SÀN GIÁ TRỊ TRƯỚC KHI BẮN META — lưới cuối cùng, đứng SAU mọi ô nhập.
 *
 * Giá trị dưới `MIN_MONEY_VND` gần như chắc chắn là gõ thiếu số 0 (audit 04/08/2026:
 * 330 lead có real_value < 50.000₫, thấp nhất 10₫, và MỘT lead đã bắn Purchase 780₫
 * thật lên Meta). event_id là deterministic nên bắn rồi thì KHÔNG rút lại được: Meta
 * ghi nhận khách này đáng 780₫ rồi đem tiền đi tìm thêm người "giá trị thấp" giống vậy.
 *
 * Vì thế chặn ở đây chứ không chỉ ở form: dữ liệu còn về qua import Nhanh, sửa tay DB,
 * script one-off… và mọi đường đó cuối cùng đều đi qua hàm bắn CAPI này.
 *
 * KHÔNG set cờ `capi_purchase_sent` → sửa lại giá cho đúng là bắn bù được ngay.
 */
async function chanGiaTriRac(
  leadId: number,
  value: number,
  nhan: string,
): Promise<FireResult> {
  await db.insert(leadActivities).values({
    leadId,
    userId: null,
    type: "note",
    content: `CẢNH BÁO: KHÔNG bắn Purchase CAPI cho ${nhan} vì giá trị ${value.toLocaleString("vi-VN")}₫ dưới sàn ${MIN_MONEY_VND.toLocaleString("vi-VN")}₫ (nghi gõ thiếu số 0). Sửa lại giá trị đúng rồi bấm "Gửi lại CAPI".`,
  });
  return { status: "skipped", reason: "value_below_floor" };
}

/**
 * Bắn Purchase CAPI cho 1 lead đã chốt. Idempotent + tự guard:
 * - bỏ qua nếu chưa cấu hình CAPI / lead import cũ / đã bắn rồi / chưa chốt.
 * - event_id = "purchase-{leadId}" (deterministic → Meta dedup nếu lỡ bắn 2 lần).
 * Gọi trong after() (hậu-commit) của route đổi trạng thái + nút "Gửi lại CAPI".
 */
export async function firePurchaseForLead(leadId: number): Promise<FireResult> {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
  if (!lead) return { status: "skipped", reason: "lead_not_found" };
  if (lead.capiPurchaseSent)
    return { status: "skipped", reason: "already_sent" };
  if (lead.status !== "chot" && lead.status !== "len_don") {
    return { status: "skipped", reason: "not_closed" };
  }

  const meta = (lead.sourceMeta as Record<string, unknown> | null) ?? {};
  // Import cũ đã bắn Purchase từ hệ kia → KHÔNG bắn lại.
  if (meta.imported === true || meta.capi_purchase_sent) {
    return { status: "skipped", reason: "imported_or_prior" };
  }
  const testReason = looksLikeTestLead(lead);
  if (testReason) {
    console.info(
      `[capi] lead ${lead.id} coi là lead test (${testReason}) — KHÔNG bắn Meta.`,
    );
    return { status: "skipped", reason: `test_lead_${testReason}` };
  }

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, lead.projectId),
  });
  if (!cfg?.capiEnabled || !cfg.fbPixelId || !cfg.fbCapiTokenCipher) {
    return { status: "skipped", reason: "not_configured" };
  }

  let token: string;
  try {
    token = decryptSecret(cfg.fbCapiTokenCipher);
  } catch {
    return { status: "failed", reason: "token_decrypt_failed" };
  }

  const eventId = `purchase-${lead.id}`;
  const value = lead.realValue ?? lead.value ?? 0;
  // KHÔNG bắn Purchase 0₫ — VBO của Meta học theo value, event 0₫ làm loãng tín hiệu.
  // Return TRƯỚC khi set cờ capiPurchaseSent (cờ vẫn false) → khi real_value được ghi
  // sau đó (route status / ship-actions) sẽ gọi lại hàm này để bắn BÙ với giá thật.
  if (value <= 0) return { status: "skipped", reason: "no_value" };
  if (value < MIN_MONEY_VND) {
    return chanGiaTriRac(lead.id, value, `lead #${lead.id}`);
  }
  const str = (k: string) =>
    typeof meta[k] === "string" ? (meta[k] as string) : undefined;
  // Tỉnh/thành → ct/st (EMQ). Lỗi tra cứu KHÔNG được chặn Purchase: thiếu 1 field match
  // quality còn hơn mất cả doanh thu về Meta.
  const province = await resolveLeadProvince(lead).catch(() => null);
  const inbox = themInbox(await nguonTinNhanCuaLead(lead.id).catch(() => null));

  const result = await sendCapiEvent({
    pixelId: cfg.fbPixelId,
    accessToken: token,
    testEventCode: cfg.capiTestEventCode,
    eventName: "Purchase",
    eventId,
    // Khách từ inbox → business_messaging (kèm PSID); còn lại sale chốt qua điện thoại.
    actionSource: inbox.actionSource ?? "phone_call",
    messagingChannel: inbox.messagingChannel,
    fallbackActionSource: "phone_call",
    // landing mới gửi landing_url trong source_meta → Meta biết event bắt nguồn URL nào
    eventSourceUrl: str("landing_url"),
    userData: {
      phone: lead.phone,
      name: lead.name, // fn/ln hash — tăng match quality
      fbc: str("fbc"),
      fbp: str("fbp"),
      clientIp: str("client_ip_address") ?? str("client_ip"),
      userAgent: str("user_agent") ?? str("client_user_agent"),
      city: province ?? undefined,
      ...inbox.userData,
    },
    customData: {
      value,
      currency: "VND",
      content_name: lead.product ?? undefined,
      content_type: "product",
      num_items: lead.qty ?? 1,
    },
  });

  if (result.ok) {
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(leads)
        .set({
          capiPurchaseSent: true,
          capiPurchaseEventId: eventId,
          capiPurchaseAt: now,
          updatedAt: now,
        })
        .where(and(eq(leads.id, lead.id), eq(leads.capiPurchaseSent, false)));
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: null,
        type: "note",
        content: `CAPI Purchase gửi Meta OK · ${eventId} · ${value.toLocaleString("vi-VN")}₫${cfg.capiTestEventCode ? " (TEST)" : ""}`,
      });
    });

    // Bắn kèm LeadQualified SAU KHI đã chốt sổ Purchase (xem chú thích hàm dưới).
    await fireLeadQualified({
      lead,
      cfg: { pixelId: cfg.fbPixelId, testEventCode: cfg.capiTestEventCode },
      token,
      province,
      landingUrl: str("landing_url"),
      fbc: str("fbc"),
      fbp: str("fbp"),
      clientIp: str("client_ip_address") ?? str("client_ip"),
      userAgent: str("user_agent") ?? str("client_user_agent"),
    });
    return { status: "sent", eventId, value };
  }

  // Thất bại sau retry → ghi vết, KHÔNG set cờ (cho phép "Gửi lại CAPI").
  await db.insert(leadActivities).values({
    leadId: lead.id,
    userId: null,
    type: "note",
    content: `CAPI Purchase LỖI (${result.status}): ${JSON.stringify(result.body).slice(0, 300)}`,
  });
  return { status: "failed", reason: `capi_http_${result.status}` };
}

/**
 * ── LeadQualified — CUSTOM EVENT "lead CHẤT" ────────────────────────────────────────
 *
 * TẠI SAO: Meta đang tối ưu camp theo event "Lead" (có người điền form) → nó đi tìm
 * NGƯỜI DỄ ĐIỀN FORM, không phải người dễ mua. Sự thật "lead này là khách thật, chốt
 * được" chỉ CRM biết. Bắn LeadQualified về Meta từ lúc lead chốt để pixel tích lũy lịch
 * sử; vài tuần nữa đủ số (Meta cần ~50 event/tuần/adset) thì chuyển camp sang tối ưu
 * theo event này — khi đó tiền quảng cáo đi tìm người GIỐNG KHÁCH ĐÃ MUA.
 *
 * Vì sao gọi SAU transaction chốt sổ Purchase, không nằm trong đó:
 *  • Purchase = doanh thu, phải ghi cờ xong trước; LeadQualified chỉ là tín hiệu học máy.
 *    Nếu để trước, một lần Meta ngậm kết nối (tối đa ~45s retry) có thể ăn hết maxDuration
 *    60s của after() → cờ capi_purchase_sent không kịp ghi → doanh thu bắn lại/lệch.
 *  • Vì thế lỗi ở đây KHÔNG làm hỏng Purchase, chỉ ghi vết vào nhật ký lead.
 *
 * Chống bắn trùng (không cần thêm cột cờ — ít xâm lấn nhất):
 *  • Hàm này CHỈ được gọi trong nhánh Purchase gửi thành công, mà nhánh đó nằm sau guard
 *    `capiPurchaseSent` → mỗi lead chỉ đi qua đây 1 lần.
 *  • event_id "leadqualified-{leadId}" là lưới thứ 2: Meta tự dedupe nếu lỡ trùng. KHÔNG
 *    trùng event_id của Purchase nên 2 event vẫn được tính riêng.
 *  • Đơn TÁI MUA không bắn lại (cùng lead = đã "qualified" từ lần chốt đầu, bắn nữa cũng
 *    bị dedupe theo cùng event_id).
 * Guard lead test / imported / chưa cấu hình: đã lọc từ trước ở firePurchaseForLead.
 */
async function fireLeadQualified(args: {
  lead: { id: number; phone: string; name: string; product: string | null };
  cfg: { pixelId: string; testEventCode: string | null };
  token: string;
  province: string | null;
  landingUrl?: string;
  fbc?: string;
  fbp?: string;
  clientIp?: string;
  userAgent?: string;
}): Promise<void> {
  const { lead } = args;
  const eventId = `leadqualified-${lead.id}`;
  try {
    const res = await sendCapiEvent({
      pixelId: args.cfg.pixelId,
      accessToken: args.token,
      testEventCode: args.cfg.testEventCode,
      eventName: "LeadQualified",
      eventId,
      actionSource: "phone_call", // sale xác nhận qua điện thoại
      eventSourceUrl: args.landingUrl,
      // Dùng LẠI nguyên user_data của Purchase — chất lượng khớp (EMQ) càng cao thì Meta
      // càng gán đúng event này về đúng người đã thấy quảng cáo.
      userData: {
        phone: lead.phone,
        name: lead.name,
        fbc: args.fbc,
        fbp: args.fbp,
        clientIp: args.clientIp,
        userAgent: args.userAgent,
        city: args.province ?? undefined,
      },
      // Tối thiểu: KHÔNG gửi value/currency — đây là event "chất lượng lead", để Meta học
      // theo SỐ LƯỢNG lead chất; doanh thu đã có Purchase lo (gửi cả 2 sẽ đếm tiền 2 lần).
      customData: { content_name: lead.product ?? undefined },
    });
    if (res.ok) {
      console.info(`[capi] LeadQualified OK · ${eventId}`);
      return;
    }
    await db.insert(leadActivities).values({
      leadId: lead.id,
      userId: null,
      type: "note",
      content: `CAPI LeadQualified LỖI (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`,
    });
  } catch (err) {
    console.error(`[capi] LeadQualified lỗi lead ${lead.id}:`, err);
  }
}

/**
 * Bắn Purchase CAPI cho 1 ĐƠN TÁI MUA (doanh thu thật do resale up thêm). Idempotent:
 * - event_id = "purchase-{leadId}-r{orderId}" (KHÁC đơn gốc "purchase-{leadId}" → không dedup nhầm).
 * - KHÔNG check meta.imported (đơn tái mua luôn là doanh thu MỚI, chưa từng bắn).
 * - value = order.value (giá trị đơn up). Gọi trong after() sau khi tạo đơn.
 */
export async function fireResalePurchase(orderId: number): Promise<FireResult> {
  const order = await db.query.resaleOrders.findFirst({
    where: eq(resaleOrders.id, orderId),
  });
  if (!order) return { status: "skipped", reason: "order_not_found" };
  if (order.capiSent) return { status: "skipped", reason: "already_sent" };

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, order.leadId),
  });
  if (!lead) return { status: "skipped", reason: "lead_not_found" };
  const testReason = looksLikeTestLead(lead);
  if (testReason) {
    console.info(
      `[capi] đơn tái mua ${order.id} thuộc lead test (${testReason}) — KHÔNG bắn Meta.`,
    );
    return { status: "skipped", reason: `test_lead_${testReason}` };
  }

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, order.projectId),
  });
  if (!cfg?.capiEnabled || !cfg.fbPixelId || !cfg.fbCapiTokenCipher) {
    return { status: "skipped", reason: "not_configured" };
  }

  let token: string;
  try {
    token = decryptSecret(cfg.fbCapiTokenCipher);
  } catch {
    return { status: "failed", reason: "token_decrypt_failed" };
  }

  const eventId = `purchase-${order.leadId}-r${order.id}`;
  const value = order.value;
  // Đơn tái mua cũng đi qua sàn: 780₫ bắn từ đơn up cũng bẩn pixel y hệt đơn đầu.
  if (value < MIN_MONEY_VND) {
    return chanGiaTriRac(order.leadId, value, `đơn tái mua #${order.id}`);
  }
  const meta = (lead.sourceMeta as Record<string, unknown> | null) ?? {};
  const str = (k: string) =>
    typeof meta[k] === "string" ? (meta[k] as string) : undefined;
  const province = await resolveLeadProvince(lead).catch(() => null);
  const inbox = themInbox(await nguonTinNhanCuaLead(lead.id).catch(() => null));

  const result = await sendCapiEvent({
    pixelId: cfg.fbPixelId,
    accessToken: token,
    testEventCode: cfg.capiTestEventCode,
    eventName: "Purchase",
    eventId,
    actionSource: inbox.actionSource ?? "phone_call", // resale up đơn qua điện thoại
    messagingChannel: inbox.messagingChannel,
    fallbackActionSource: "phone_call",
    eventSourceUrl: str("landing_url"),
    userData: {
      phone: lead.phone,
      name: lead.name, // đơn tái mua không lưu tên riêng — dùng tên khách trên lead
      fbc: str("fbc"),
      fbp: str("fbp"),
      clientIp: str("client_ip_address") ?? str("client_ip"),
      userAgent: str("user_agent") ?? str("client_user_agent"),
      city: province ?? undefined,
      ...inbox.userData,
    },
    customData: {
      value,
      currency: "VND",
      content_name: lead.product ?? undefined,
      content_type: "product",
      num_items: 1,
    },
  });

  if (result.ok) {
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(resaleOrders)
        .set({
          capiSent: true,
          capiEventId: eventId,
          capiAt: now,
          updatedAt: now,
        })
        .where(
          and(eq(resaleOrders.id, order.id), eq(resaleOrders.capiSent, false)),
        );
      await tx.insert(leadActivities).values({
        leadId: order.leadId,
        userId: null,
        type: "note",
        content: `CAPI Purchase (tái mua) gửi Meta OK · ${eventId} · ${value.toLocaleString("vi-VN")}₫${cfg.capiTestEventCode ? " (TEST)" : ""}`,
      });
    });
    return { status: "sent", eventId, value };
  }

  await db.insert(leadActivities).values({
    leadId: order.leadId,
    userId: null,
    type: "note",
    content: `CAPI Purchase (tái mua) LỖI (${result.status}): ${JSON.stringify(result.body).slice(0, 300)}`,
  });
  return { status: "failed", reason: `capi_http_${result.status}` };
}
