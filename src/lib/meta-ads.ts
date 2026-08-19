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

// ─── CẤP AD (quảng cáo) ─────────────────────────────────────────────────────────
// Campaign trộn chung nhiều ad hiệu quả chênh nhau hàng chục lần → muốn cắt/scale
// phải đọc ở cấp ad. Lấy MỘT lần level=ad rồi tự roll-up lên adset (adset_id/
// adset_name có sẵn trong từng dòng) — không tốn thêm 1 call level=adset.

type MetaAdRow = MetaRow & {
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
};

export type AdInsight = {
  adId: string;
  adName: string;
  adsetId: string;
  adsetName: string;
  campaignId: string;
  campaignName: string;
  spend: number;
  impressions: number;
  clicks: number;
  leadPixel: number;
};

export type AdInsightsResult =
  | { ok: true; ads: Record<string, AdInsight> }
  | { ok: false; error: string };

/**
 * Insights cấp AD (chỉ đọc). CÙNG khung thời gian & CÙNG bộ lọc campaign với
 * `fetchCampaignInsights` → spend cấp ad cộng lại khớp cấp campaign, và cùng mốc với
 * lead/đơn CRM. Phân trang tới 3 lần (≤1500 ad).
 */
export async function fetchAdInsights(
  adAccountId: string,
  token: string,
  preset: AdPreset,
  campaignIds: string[],
  range: { from: string; to: string } | null,
): Promise<AdInsightsResult> {
  const acct = normalizeAdAccountId(adAccountId);
  const fields =
    "ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks,actions";
  const filtering =
    campaignIds.length > 0
      ? `&filtering=${encodeURIComponent(
          JSON.stringify([
            { field: "campaign.id", operator: "IN", value: campaignIds },
          ]),
        )}`
      : "";
  const timeParam = range
    ? `&time_range=${encodeURIComponent(JSON.stringify({ since: range.from, until: range.to }))}`
    : `&date_preset=${preset}`;

  let url: string | undefined =
    `https://graph.facebook.com/${GRAPH_VERSION}/${acct}/insights` +
    `?level=ad&fields=${fields}${timeParam}&limit=500${filtering}` +
    `&access_token=${encodeURIComponent(token)}`;

  const ads: Record<string, AdInsight> = {};
  try {
    for (let page = 0; url && page < 3; page++) {
      const res: Response = await fetch(url, { cache: "no-store" });
      const json: {
        data?: MetaAdRow[];
        paging?: { next?: string };
        error?: { message?: string };
      } = await res.json().catch(() => ({}));
      if (!res.ok || json.error) {
        return {
          ok: false,
          error: json.error?.message || `Meta lỗi HTTP ${res.status}`,
        };
      }
      for (const row of json.data ?? []) {
        const id = row.ad_id;
        if (!id) continue;
        const cur = (ads[id] ??= {
          adId: id,
          adName: row.ad_name || "",
          adsetId: row.adset_id || "",
          adsetName: row.adset_name || "",
          campaignId: row.campaign_id || "",
          campaignName: row.campaign_name || "",
          spend: 0,
          impressions: 0,
          clicks: 0,
          leadPixel: 0,
        });
        if (!cur.adName && row.ad_name) cur.adName = row.ad_name;
        if (!cur.adsetName && row.adset_name) cur.adsetName = row.adset_name;
        if (!cur.campaignName && row.campaign_name)
          cur.campaignName = row.campaign_name;
        cur.spend += Number(row.spend) || 0;
        cur.impressions += Number(row.impressions) || 0;
        cur.clicks += Number(row.clicks) || 0;
        cur.leadPixel += leadFromActions(row.actions);
      }
      url = json.paging?.next;
    }
    return { ok: true, ads };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Không gọi được Meta API.",
    };
  }
}

export type AdsetInsight = {
  adsetId: string;
  adsetName: string;
  campaignId: string;
  campaignName: string;
  spend: number;
  impressions: number;
  clicks: number;
  leadPixel: number;
};

/** Roll-up ad → adset (không gọi thêm API). Ad thiếu adset_id gom vào `khoaTrong`. */
export function rollupAdsToAdsets(
  ads: Record<string, AdInsight>,
  khoaTrong: string,
): Record<string, AdsetInsight> {
  const out: Record<string, AdsetInsight> = {};
  for (const a of Object.values(ads)) {
    const id = a.adsetId || khoaTrong;
    const cur = (out[id] ??= {
      adsetId: id,
      adsetName: a.adsetName || "",
      campaignId: a.campaignId || "",
      campaignName: a.campaignName || "",
      spend: 0,
      impressions: 0,
      clicks: 0,
      leadPixel: 0,
    });
    if (!cur.adsetName && a.adsetName) cur.adsetName = a.adsetName;
    if (!cur.campaignName && a.campaignName) cur.campaignName = a.campaignName;
    cur.spend += a.spend;
    cur.impressions += a.impressions;
    cur.clicks += a.clicks;
    cur.leadPixel += a.leadPixel;
  }
  return out;
}

export type CampaignRef = { id: string; name: string };
export type CampaignListResult =
  | { ok: true; campaigns: CampaignRef[] }
  | { ok: false; error: string };

/**
 * Danh sách MỌI campaign của tài khoản (id + tên), KHÔNG lọc theo spend — để map theo
 * TỪ KHÓA tên (kể cả campaign 0 chi tiêu trong kỳ vẫn khớp được). Chỉ đọc (GET).
 * Phân trang tới 3 lần (≤1500 camp — dư cho mọi tài khoản nội bộ).
 */
export async function fetchCampaignList(
  adAccountId: string,
  token: string,
): Promise<CampaignListResult> {
  const acct = normalizeAdAccountId(adAccountId);
  const campaigns: CampaignRef[] = [];
  let url:
    | string
    | undefined = `https://graph.facebook.com/${GRAPH_VERSION}/${acct}/campaigns?fields=id,name&limit=500&access_token=${encodeURIComponent(token)}`;
  try {
    for (let page = 0; url && page < 3; page++) {
      const res = await fetch(url, { cache: "no-store" });
      const json: {
        data?: Array<{ id?: string; name?: string }>;
        paging?: { next?: string };
        error?: { message?: string };
      } = await res.json().catch(() => ({}));
      if (!res.ok || json.error) {
        return { ok: false, error: json.error?.message || `Meta lỗi HTTP ${res.status}` };
      }
      for (const c of json.data ?? []) {
        if (c.id) campaigns.push({ id: c.id, name: c.name || "" });
      }
      url = json.paging?.next;
    }
    return { ok: true, campaigns };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Không gọi được Meta API." };
  }
}

/**
 * Chuẩn hóa tên bỏ dấu + thường hóa để so khớp từ khóa "mềm" (gõ có/không dấu đều khớp).
 */
function normLoose(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * Tách "terms" (mỗi dòng chip) thành: ID trực tiếp (toàn số) + từ khóa (còn lại).
 * Từ khóa khớp TÊN campaign kiểu CHỨA (không dấu, không phân biệt hoa/thường).
 * Trả danh sách ID campaign khớp (dedup) + map term→số campaign khớp (để hiện cho user).
 */
export function resolveTermsToCampaignIds(
  terms: string[],
  campaigns: CampaignRef[],
): { ids: string[]; matchByTerm: Record<string, number> } {
  const ids = new Set<string>();
  const matchByTerm: Record<string, number> = {};
  for (const raw of terms) {
    const term = raw.trim();
    if (!term) continue;
    if (/^\d{5,}$/.test(term)) {
      // Token toàn số dài → coi là campaign_id (tương thích cấu hình cũ).
      ids.add(term);
      matchByTerm[term] = 1;
      continue;
    }
    const needle = normLoose(term);
    let n = 0;
    for (const c of campaigns) {
      if (normLoose(c.name).includes(needle)) {
        ids.add(c.id);
        n++;
      }
    }
    matchByTerm[term] = n;
  }
  return { ids: [...ids], matchByTerm };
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
