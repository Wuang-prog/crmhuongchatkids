// Facebook Conversions API — CHỈ SERVER. Kế thừa nghiệp vụ repo cũ (lib/fbCapi.ts):
// hash phone SHA-256 (E.164 84…), GIỮ NGUYÊN fbc/fbp, retry 1s/3s/9s.
// Khác bản cũ: pixel/token/test_event_code nhận qua tham số (per-project), KHÔNG
// đọc env — token giải mã từ project_ad_configs.
import crypto from "node:crypto";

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

export type CapiUserData = {
  phone?: string; // số gốc — hàm tự chuẩn hóa + hash
  fbc?: string; // KHÔNG hash
  fbp?: string; // KHÔNG hash
  clientIp?: string;
  userAgent?: string;
};

export type SendCapiArgs = {
  pixelId: string;
  accessToken: string;
  testEventCode?: string | null;
  eventName: "Purchase" | "Lead";
  eventId: string;
  actionSource?: string; // mặc định "website"
  eventSourceUrl?: string;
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
  if (ph) user_data.ph = sha256(ph);
  if (args.userData.fbc) user_data.fbc = args.userData.fbc;
  if (args.userData.fbp) user_data.fbp = args.userData.fbp;
  if (args.userData.clientIp) user_data.client_ip_address = args.userData.clientIp;
  if (args.userData.userAgent) user_data.client_user_agent = args.userData.userAgent;

  const eventData: Record<string, unknown> = {
    event_name: args.eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: args.eventId,
    action_source: args.actionSource || "website",
    user_data,
  };
  if (args.eventSourceUrl) eventData.event_source_url = args.eventSourceUrl;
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
    } catch (e) {
      last = { ok: false, status: 0, body: e instanceof Error ? e.message : String(e) };
    }
    if (attempt < MAX) await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt - 1]));
  }
  return last;
}
