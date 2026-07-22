import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  leadActivities,
  leads,
  projectAdConfigs,
  resaleOrders,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { sendCapiEvent } from "@/lib/fb-capi";
import { isValidVnPhone } from "@/lib/lead-quality";

/**
 * Lead THỬ NGHIỆM — không bao giờ đẩy lên Meta.
 * Lý do: 21/07/2026 lead #471 "Đơn test" (SĐT 0675920999, đầu số không tồn tại ở VN)
 * bắn một Purchase 2.480.000₫ GIẢ lên Meta. Event_id cố định nên KHÔNG rút lại được —
 * Meta học nhầm tín hiệu chuyển đổi và ROAS ở /ads bị thổi. Chặn từ gốc để lần sau test
 * thoải mái mà không bẩn dữ liệu quảng cáo. Chỉ chặn CAPI, KHÔNG chặn nghiệp vụ CRM.
 */
function looksLikeTestLead(lead: { name: string; phone: string }): string | null {
  if (!isValidVnPhone(lead.phone)) return "phone_not_vn_mobile";
  if (/\btests?\b|thử nghiệm|thu nghiem/i.test(lead.name)) return "name_looks_test";
  return null;
}

export type FireResult =
  | { status: "sent"; eventId: string; value: number }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

/**
 * Bắn Purchase CAPI cho 1 lead đã chốt. Idempotent + tự guard:
 * - bỏ qua nếu chưa cấu hình CAPI / lead import cũ / đã bắn rồi / chưa chốt.
 * - event_id = "purchase-{leadId}" (deterministic → Meta dedup nếu lỡ bắn 2 lần).
 * Gọi trong after() (hậu-commit) của route đổi trạng thái + nút "Gửi lại CAPI".
 */
export async function firePurchaseForLead(leadId: number): Promise<FireResult> {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
  if (!lead) return { status: "skipped", reason: "lead_not_found" };
  if (lead.capiPurchaseSent) return { status: "skipped", reason: "already_sent" };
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
    console.info(`[capi] lead ${lead.id} coi là lead test (${testReason}) — KHÔNG bắn Meta.`);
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
  const str = (k: string) =>
    typeof meta[k] === "string" ? (meta[k] as string) : undefined;

  const result = await sendCapiEvent({
    pixelId: cfg.fbPixelId,
    accessToken: token,
    testEventCode: cfg.capiTestEventCode,
    eventName: "Purchase",
    eventId,
    actionSource: "phone_call", // sale chốt qua điện thoại
    userData: {
      phone: lead.phone,
      fbc: str("fbc"),
      fbp: str("fbp"),
      clientIp: str("client_ip_address") ?? str("client_ip"),
      userAgent: str("user_agent") ?? str("client_user_agent"),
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
  const meta = (lead.sourceMeta as Record<string, unknown> | null) ?? {};
  const str = (k: string) =>
    typeof meta[k] === "string" ? (meta[k] as string) : undefined;

  const result = await sendCapiEvent({
    pixelId: cfg.fbPixelId,
    accessToken: token,
    testEventCode: cfg.capiTestEventCode,
    eventName: "Purchase",
    eventId,
    actionSource: "phone_call", // resale up đơn qua điện thoại
    userData: {
      phone: lead.phone,
      fbc: str("fbc"),
      fbp: str("fbp"),
      clientIp: str("client_ip_address") ?? str("client_ip"),
      userAgent: str("user_agent") ?? str("client_user_agent"),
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
        .set({ capiSent: true, capiEventId: eventId, capiAt: now, updatedAt: now })
        .where(and(eq(resaleOrders.id, order.id), eq(resaleOrders.capiSent, false)));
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
