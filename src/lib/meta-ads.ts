// Client Meta Marketing API — CHỈ ĐỌC (GET). Kế thừa nghiệp vụ từ dashboard cũ
// (HCKIDS): tuyệt đối không POST/DELETE, không tạo/sửa/tắt campaign ở đây.
// Token đọc per-project (giải mã từ project_ad_configs), không hardcode.
//
// 3A.1 chỉ dùng testAdAccount() cho nút "Test kết nối". Phần insights (spend/
// CPL/CPA + gộp today) sẽ thêm ở 3A.2.

const GRAPH_VERSION = "v21.0";

/** Chuẩn hóa "123" | "act_123" -> "act_123". */
export function normalizeAdAccountId(raw: string): string {
  const s = raw.trim();
  return s.startsWith("act_") ? s : `act_${s}`;
}

// Preset date_preset CHUẨN của Meta — truyền thẳng xuống API, không tự tính ngày.
export const VALID_AD_PRESETS = [
  "today",
  "yesterday",
  "last_7d",
  "last_14d",
  "last_30d",
  "this_month",
  "last_month",
  "maximum",
] as const;
export type AdPreset = (typeof VALID_AD_PRESETS)[number];

export function isValidAdPreset(v: string | null | undefined): v is AdPreset {
  return (VALID_AD_PRESETS as readonly string[]).includes(v || "");
}

// action_type mang ý nghĩa "lead" từ pixel/on-site. Lấy MAX các loại này (không
// cộng dồn) để tránh đếm trùng khi Meta trả cả "lead" lẫn bản grouped.
const LEAD_ACTION_TYPES = new Set([
  "lead",
  "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead",
  "onsite_conversion.messaging_conversation_started_7d",
]);

type MetaRow = {
  campaign_id?: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  actions?: Array<{ action_type?: string; value?: string }>;
};

export type CampaignInsight = {
  campaignId: string;
  campaignName: string;
  spend: number;
  impressions: number;
  clicks: number;
  leadPixel: number;
};

export type InsightsResult =
  | {
      ok: true;
      currency: string;
      accountName: string;
      timezone: string;
      campaigns: Record<string, CampaignInsight>;
    }
  | { ok: false; error: string };

function leadFromActions(
  actions: Array<{ action_type?: string; value?: string }> | undefined,
): number {
  if (!actions) return 0;
  let max = 0;
  for (const a of actions) {
    if (a.action_type && LEAD_ACTION_TYPES.has(a.action_type)) {
      max = Math.max(max, Number(a.value) || 0);
    }
  }
  return max;
}

/**
 * Lấy insights cấp CAMPAIGN (chỉ đọc). Đo ĐÚNG cùng khung ngày với CRM qua time_range
 * (since/until) — bỏ hack "gộp today" cũ vốn gây lệch 1 ngày spend (last_Nd của Meta
 * không tính hôm nay → 8 ngày, trong khi CRM 7 ngày → CPL/CPA/ROAS sai lệch hệ thống).
 * Lọc theo campaignIds nếu có. Trả spend/impressions/clicks + lead pixel mỗi campaign.
 */
export async function fetchCampaignInsights(
  adAccountId: string,
  token: string,
  preset: AdPreset,
  campaignIds: string[],
  // Khung ngày VN chính xác (từ presetToVnRange). null = maximum → date_preset lifetime.
  range: { from: string; to: string } | null,
): Promise<InsightsResult> {
  const acct = normalizeAdAccountId(adAccountId);
  const fields = "campaign_id,campaign_name,spend,impressions,clicks,actions";
  const filtering =
    campaignIds.length > 0
      ? `&filtering=${encodeURIComponent(
          JSON.stringify([
            { field: "campaign.id", operator: "IN", value: campaignIds },
          ]),
        )}`
      : "";
  // Có khung → time_range {since,until} (BAO GỒM cả hôm nay, đúng như CRM); không khung
  // (maximum) → date_preset lifetime. Cùng khung 2 phía = spend & lead/đơn khớp mốc.
  const timeParam = range
    ? `&time_range=${encodeURIComponent(JSON.stringify({ since: range.from, until: range.to }))}`
    : `&date_preset=${preset}`;
  const insightsUrl =
    `https://graph.facebook.com/${GRAPH_VERSION}/${acct}/insights` +
    `?level=campaign&fields=${fields}${timeParam}&limit=500${filtering}` +
    `&access_token=${encodeURIComponent(token)}`;
  const accountUrl =
    `https://graph.facebook.com/${GRAPH_VERSION}/${acct}` +
    `?fields=name,currency,timezone_name&access_token=${encodeURIComponent(token)}`;

  try {
    const [res, acctRes] = await Promise.all([
      fetch(insightsUrl, { cache: "no-store" }),
      fetch(accountUrl, { cache: "no-store" }).catch(() => null),
    ]);

    const json: { data?: MetaRow[]; error?: { message?: string } } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok || json.error) {
      return { ok: false, error: json.error?.message || `Meta lỗi HTTP ${res.status}` };
    }

    const campaigns: Record<string, CampaignInsight> = {};
    const add = (row: MetaRow) => {
      const id = row.campaign_id;
      if (!id) return;
      const cur = (campaigns[id] ??= {
        campaignId: id,
        campaignName: row.campaign_name || "",
        spend: 0,
        impressions: 0,
        clicks: 0,
        leadPixel: 0,
      });
      if (!cur.campaignName && row.campaign_name) cur.campaignName = row.campaign_name;
      cur.spend += Number(row.spend) || 0;
      cur.impressions += Number(row.impressions) || 0;
      cur.clicks += Number(row.clicks) || 0;
      cur.leadPixel += leadFromActions(row.actions);
    };
    for (const row of json.data ?? []) add(row);

    let currency = "VND";
    let accountName = acct;
    let timezone = "";
    if (acctRes) {
      const aj: {
        name?: string;
        currency?: string;
        timezone_name?: string;
        error?: unknown;
      } = await acctRes.json().catch(() => ({}));
      if (acctRes.ok && !aj.error) {
        currency = aj.currency || "VND";
        accountName = aj.name || acct;
        timezone = aj.timezone_name || "";
      }
    }

    return { ok: true, currency, accountName, timezone, campaigns };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Không gọi được Meta API." };
  }
}

export type TestResult =
  | { ok: true; name: string; currency: string; timezone?: string }
  | { ok: false; error: string };

/**
 * Đọc thông tin tài khoản ads (read-only) để xác nhận token + ad account đúng.
 * Trả tên + đơn vị tiền tệ (cảnh báo nếu != VND ở tầng trên).
 */
export async function testAdAccount(
  adAccountId: string,
  token: string,
): Promise<TestResult> {
  const acct = normalizeAdAccountId(adAccountId);
  const url =
    `https://graph.facebook.com/${GRAPH_VERSION}/${acct}` +
    `?fields=name,currency,timezone_name&access_token=${encodeURIComponent(token)}`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    const json: {
      name?: string;
      currency?: string;
      timezone_name?: string;
      error?: { message?: string; code?: number };
    } = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      return {
        ok: false,
        error: json.error?.message || `Meta API lỗi (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      name: json.name ?? acct,
      currency: json.currency ?? "?",
      timezone: json.timezone_name,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Không gọi được Meta API.",
    };
  }
}
