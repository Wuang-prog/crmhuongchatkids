import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projectAdConfigs } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import {
  fetchCampaignInsights,
  fetchCampaignList,
  resolveTermsToCampaignIds,
} from "@/lib/meta-ads";
import { chiMetaTheoPage } from "@/lib/chi-phi-page";

/**
 * CHI TIÊU QUẢNG CÁO META CỦA MỘT JOB trong một khoảng ngày VN — cho tab Marketing · chi
 * phí và khối lợi nhuận trên Dashboard (25/09/2026, chủ chọn "ads tự lấy từ Meta").
 *
 * ⚠️ `project_ad_configs.campaign_ids` đang lưu TỪ KHOÁ ("HCMAB", "KBHC"), không phải ID:
 * 2 job dùng CHUNG một tài khoản ads, từ khoá là thứ tách camp của từng job. Phải đổi từ
 * khoá → ID theo đúng cách `/api/ads` đang làm (khớp tên camp). Truyền thẳng "HCMAB" vào
 * bộ lọc `campaign.id IN [...]` của Meta thì ra 0đ mà không báo lỗi gì.
 *
 * Cache 10 phút trong bộ nhớ tiến trình: Meta tính rate limit, Dashboard bị mở/F5 liên tục.
 */

export type ChiTieuMeta =
  | { ok: true; spend: number; soCamp: number; tuKhoa: string[]; /** Chi theo page (tiền tố tên camp, lib/chi-phi-page.ts); "" = chưa rõ page. */ theoPage: Record<string, number> }
  | { ok: false; loi: string };

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; data: ChiTieuMeta }>();

export async function layChiTieuMetaJob(
  projectId: number,
  /** YYYY-MM-DD theo lịch VN, tính CẢ hai đầu (Meta time_range cũng tính cả hai đầu). */
  tu: string,
  den: string,
): Promise<ChiTieuMeta> {
  const key = `${projectId}:${tu}:${den}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;

  const data = await layMoi(projectId, tu, den);
  // Lỗi cũng cache (ngắn hơn) — Meta đang chặn thì đừng dội thêm mỗi lần F5.
  cache.set(key, { at: data.ok ? Date.now() : Date.now() - TTL_MS + 60_000, data });
  return data;
}

/**
 * Lỗi Meta là tiếng Anh kỹ thuật — dịch loại hay gặp sang việc cần làm. 25/09/2026 đo
 * thật: token job hcmab (dán 04/08) trả "The application does not belong to system
 * user's business" — ứng dụng không còn gắn với Business của system user, trang /ads
 * cũng chết theo. Chỉ chủ tài khoản Business mới sửa được.
 */
function dichLoiMeta(loi: string): string {
  if (/does not belong to system user|access token|session has expired|OAuth/i.test(loi))
    return `Token quảng cáo Meta của job đã hỏng — cần cấp token system user mới (ứng dụng phải được gán vào Business) rồi dán lại ở Project & webhook. (Meta: ${loi.slice(0, 140)})`;
  if (/rate limit|too many calls|#17|#4\b/i.test(loi))
    return "Meta đang giới hạn số lần gọi — thử lại sau vài phút.";
  return `Meta: ${loi.slice(0, 200)}`;
}

async function layMoi(projectId: number, tu: string, den: string): Promise<ChiTieuMeta> {
  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, projectId),
  });
  if (!cfg?.enabled || !cfg.fbAdAccountId || !cfg.fbTokenCipher) {
    return { ok: false, loi: "Job chưa nối tài khoản quảng cáo Meta (Project & webhook)." };
  }
  let token: string;
  try {
    token = decryptSecret(cfg.fbTokenCipher);
  } catch {
    return { ok: false, loi: "Không giải mã được token Meta của job." };
  }

  const tuKhoa = (cfg.campaignIds || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // Không khai từ khoá = cả tài khoản. Hai job chung tài khoản thì số này là TỔNG hai job
  // — không được coi là chi phí của riêng job này.
  if (tuKhoa.length === 0) {
    return {
      ok: false,
      loi: "Job chưa khai từ khoá campaign (Project & webhook) — tài khoản ads dùng chung nhiều job nên không tách được chi tiêu.",
    };
  }

  let campaignIds: string[];
  if (tuKhoa.some((t) => !/^\d{5,}$/.test(t))) {
    const list = await fetchCampaignList(cfg.fbAdAccountId, token);
    if (!list.ok) return { ok: false, loi: dichLoiMeta(list.error) };
    campaignIds = resolveTermsToCampaignIds(tuKhoa, list.campaigns).ids;
    // Từ khoá không khớp camp nào: chi tiêu kỳ này THẬT SỰ là 0 (không phải lỗi).
    if (campaignIds.length === 0) return { ok: true, spend: 0, soCamp: 0, tuKhoa, theoPage: {} };
  } else {
    campaignIds = tuKhoa;
  }

  const r = await fetchCampaignInsights(cfg.fbAdAccountId, token, "last_30d", campaignIds, {
    from: tu,
    to: den,
  });
  if (!r.ok) return { ok: false, loi: dichLoiMeta(r.error) };
  const camps = Object.values(r.campaigns);
  return {
    ok: true,
    spend: Math.round(camps.reduce((t, c) => t + c.spend, 0)),
    soCamp: camps.filter((c) => c.spend > 0).length,
    tuKhoa,
    theoPage: chiMetaTheoPage(camps),
  };
}
