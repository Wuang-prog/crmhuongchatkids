// Facebook Conversions API — CHỈ SERVER. Kế thừa nghiệp vụ repo cũ (lib/fbCapi.ts):
// hash phone SHA-256 (E.164 84…), GIỮ NGUYÊN fbc/fbp, retry 1s/3s/9s.
// Khác bản cũ: pixel/token/test_event_code nhận qua tham số (per-project), KHÔNG
// đọc env — token giải mã từ project_ad_configs.
import crypto from "node:crypto";
import { resolveVnProvince } from "@/lib/geo-vn";

const GRAPH_VERSION = "v21.0";

function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/** 0987… → 84987…; 84… giữ nguyên; bỏ ký tự không phải số. */
export function normalizePhoneVN(raw: string): string {
  const d = (raw || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("84")) return d;
  if (d.startsWith("0")) return "84" + d.slice(1);
  return "84" + d;
}

/**
 * Tách tên tiếng Việt → { fn, ln } cho user_data Meta (giữ dấu, lowercase):
 * "Nguyễn Văn An" → ln "nguyễn" (họ đứng ĐẦU), fn "an" (tên đứng CUỐI).
 * 1 token → chỉ fn. Rỗng → cả hai undefined.
 */
export function splitVnName(raw: string): { fn?: string; ln?: string } {
  const tokens = (raw || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return {};
  if (tokens.length === 1) return { fn: tokens[0] };
  return { fn: tokens[tokens.length - 1], ln: tokens[0] };
}

export type CapiUserData = {
  phone?: string; // số gốc — hàm tự chuẩn hóa + hash (ph + external_id)
  name?: string; // tên khách thô — hàm tự tách fn/ln (splitVnName) + hash
  fbc?: string; // KHÔNG hash
  fbp?: string; // KHÔNG hash
  clientIp?: string;
  userAgent?: string;
  // Tỉnh/thành THÔ: tên tỉnh ("Hà Nội") hoặc cả chuỗi địa chỉ ("… , Cầu Giấy, Hà Nội").
  // Hàm tự rút tỉnh + chuẩn hóa + hash thành ct/st; KHÔNG nhận ra tỉnh → bỏ field.
  city?: string;
  state?: string; // để trống = dùng chung nguồn với city (xem chú thích ở sendCapiEvent)
  /**
   * KHÁCH TỪ INBOX (Conversions API for Business Messaging, 15/09/2026): `page_id` +
   * `page_scoped_user_id` (PSID) gửi THÔ, không băm — đây là cách Meta nối Purchase về
   * đúng cuộc hội thoại và quảng cáo tin nhắn đã sinh ra nó. Không có hai trường này,
   * quảng cáo Click-to-Messenger chỉ học được "có người nhắn", không học được "ai mua".
   */
  pageId?: string;
  pageScopedUserId?: string;
};

/**
 * Tên event gửi Meta. "Purchase"/"Lead" là 2 event chuẩn đang dùng; cho phép chuỗi tự do
 * để bắn CUSTOM EVENT (vd "LeadQualified" — lead được sale xác nhận là khách thật, dùng
 * làm mục tiêu tối ưu camp sau này). `string & Record<never, never>` giữ được gợi ý IDE
 * cho 2 giá trị chuẩn mà vẫn nhận chuỗi khác.
 */
export type CapiEventName =
  "Purchase" | "Lead" | (string & Record<never, never>);

export type SendCapiArgs = {
  pixelId: string;
  accessToken: string;
  testEventCode?: string | null;
  eventName: CapiEventName;
  eventId: string;
  actionSource?: string; // mặc định "website"
  eventSourceUrl?: string;
  /** Kèm `action_source: "business_messaging"` — kênh tin nhắn sinh ra đơn. */
  messagingChannel?: "messenger" | "instagram" | "whatsapp";
  /** Mốc event (Date). Bỏ trống = bây giờ. Meta chỉ nhận trong 7 ngày gần nhất. */
  eventTime?: Date;
  /**
   * Khi Meta từ chối event nhắn tin vì tập dữ liệu CHƯA NỐI PAGE (mã 2804131 — đo 11:05
   * 15/09/2026), gửi lại KHÔNG kèm PSID với action_source này để value vẫn về. Bỏ trống
   * = "other".
   */
  fallbackActionSource?: string;
  /**
   * KHÔNG gửi lại bản không PSID khi gặp 2804131 — dùng cho event "Lead" từ inbox: bỏ
   * PSID thì nó thành Lead thường, lẫn vào tín hiệu tối ưu của camp landing. Để null
   * cột đánh dấu → cron thử lại tới khi chủ nối page vào tập dữ liệu.
   */
  khongGuiLaiKhiChuaNoiPage?: boolean;
  userData: CapiUserData;
  customData?: Record<string, unknown>;
};

export type CapiResult = { ok: boolean; status: number; body: unknown };

const RETRY_DELAYS_MS = [1000, 3000, 9000];
// fetch tới Meta KHÔNG được treo vô hạn: chạy trong after() nên nếu Meta ngậm kết nối,
// hàm serverless bị cắt trước khi kịp set cờ capi_purchase_sent → doanh thu KHÔNG về
// Meta mà CRM cũng không biết. 8s/lần + 13s ngủ = tối đa ~45s, vẫn dưới maxDuration 60s.
const FETCH_TIMEOUT_MS = 8000;

export async function sendCapiEvent(args: SendCapiArgs): Promise<CapiResult> {
  const user_data: Record<string, unknown> = {};
  const ph = normalizePhoneVN(args.userData.phone || "");
  if (ph) {
    user_data.ph = sha256(ph);
    // external_id = sha256(84xxxxxxxxx) — KHỚP với external_id landing gửi ở event
    // Lead/PageView → Meta nối chuỗi pixel↔CAPI chính xác hơn (match quality).
    user_data.external_id = sha256(ph);
  }
  if (args.userData.name) {
    const { fn, ln } = splitVnName(args.userData.name);
    if (fn) user_data.fn = sha256(fn);
    if (ln) user_data.ln = sha256(ln);
  }
  user_data.country = sha256("vn");
  // ct/st — TỈNH/THÀNH (EMQ). VN chỉ có 1 cấp hành chính trên cùng (tỉnh/thành trực
  // thuộc TW) nên ct và st cùng lấy từ đó: với HN/HCM/ĐN/HP/CT thì đó đúng là "city",
  // với các tỉnh còn lại thì hồ sơ Facebook của người VN cũng thường điền tên tỉnh.
  // resolveVnProvince trả null khi không chắc → BỎ QUA field (giá trị rác hại hơn thiếu).
  const ct = resolveVnProvince(args.userData.city);
  if (ct) user_data.ct = sha256(ct);
  const st = resolveVnProvince(args.userData.state ?? args.userData.city);
  if (st) user_data.st = sha256(st);
  if (args.userData.fbc) user_data.fbc = args.userData.fbc;
  if (args.userData.fbp) user_data.fbp = args.userData.fbp;
  if (args.userData.clientIp)
    user_data.client_ip_address = args.userData.clientIp;
  if (args.userData.userAgent)
    user_data.client_user_agent = args.userData.userAgent;
  // Business Messaging: hai trường này Meta yêu cầu gửi THÔ (không sha256).
  if (args.userData.pageId && args.userData.pageScopedUserId) {
    user_data.page_id = args.userData.pageId;
    user_data.page_scoped_user_id = args.userData.pageScopedUserId;
  }

  const eventData: Record<string, unknown> = {
    event_name: args.eventName,
    event_time: Math.floor((args.eventTime?.getTime() ?? Date.now()) / 1000),
    event_id: args.eventId,
    action_source: args.actionSource || "website",
    user_data,
  };
  if (args.eventSourceUrl) eventData.event_source_url = args.eventSourceUrl;
  if (args.messagingChannel)
    eventData.messaging_channel = args.messagingChannel;
  if (args.customData) eventData.custom_data = args.customData;

  const body: Record<string, unknown> = { data: [eventData] };
  if (args.testEventCode) body.test_event_code = args.testEventCode;

  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${args.pixelId}/events?access_token=${encodeURIComponent(args.accessToken)}`;

  let last: CapiResult = { ok: false, status: 0, body: null };
  const MAX = RETRY_DELAYS_MS.length + 1;
  for (let attempt = 1; attempt <= MAX; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      const rb = await res.json().catch(() => ({}));
      last = { ok: res.ok, status: res.status, body: rb };
      if (res.ok) return last;
      // 2804131 "Sự kiện nhắn tin không có trang nào liên kết với tập dữ liệu": pixel
      // chưa nối page trong Events Manager (việc của chủ tài khoản). Không phải lỗi tạm
      // → thử lại vô ích; gửi lại bản KHÔNG PSID để ít nhất value + SĐT vẫn về Meta.
      const subcode = (rb as { error?: { error_subcode?: number } })?.error
        ?.error_subcode;
      if (
        res.status === 400 &&
        subcode === 2804131 &&
        user_data.page_id &&
        !args.khongGuiLaiKhiChuaNoiPage
      ) {
        console.warn(
          `[capi] pixel ${args.pixelId} chưa nối page ${String(user_data.page_id)} — gửi lại ${args.eventName} ${args.eventId} không PSID. Chủ vào Events Manager → tập dữ liệu → Kết nối page.`,
        );
        delete user_data.page_id;
        delete user_data.page_scoped_user_id;
        delete eventData.messaging_channel;
        eventData.action_source = args.fallbackActionSource ?? "other";
        continue; // vòng sau gửi body đã sửa (body giữ tham chiếu tới eventData)
      }
      // 4xx KHÔNG tạm thời (token sai, tham số sai, page chưa nối) → thử lại chỉ tốn 13 giây
      // mỗi event; 30 event là cron 110 giây bị cắt (11:21 15/09). Trả ngay.
      const tamThoi = (rb as { error?: { is_transient?: boolean } })?.error
        ?.is_transient;
      if (res.status >= 400 && res.status < 500 && tamThoi !== true)
        return last;
    } catch (e) {
      last = {
        ok: false,
        status: 0,
        body: e instanceof Error ? e.message : String(e),
      };
    }
    if (attempt < MAX)
      await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt - 1]));
  }
  return last;
}
