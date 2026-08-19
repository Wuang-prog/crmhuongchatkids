import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pageViews, projects } from "@/db/schema";
import { jsonError } from "@/lib/api";
import { vnDateString } from "@/lib/format";

// ============================================================================
//  WEBHOOK LƯỢT XEM LANDING — mẫu số của TỈ LỆ ĐIỀN FORM.
//
//  Xác thực bằng CHÍNH `webhook_secret` của project (giống webhook lead) — không đẻ
//  thêm một bí mật nữa để công ty phải quản, và landing đã có sẵn secret đó.
//
//  KHÔNG NHẬN THÔNG TIN CÁ NHÂN: chỉ visitor_id (UUID ngẫu nhiên do landing sinh, giữ
//  trong cookie 30 ngày) + slug + khối tracking ads. Không tên/SĐT/IP — kể cả IP hash
//  cũng không lưu (chống spam đã nằm ở rate-limit phía landing + secret ở đây).
//
//  KHÁC webhook lead ở một điểm quan trọng: lượt xem là dữ liệu KHỐI LƯỢNG LỚN, mất vài
//  bản ghi không sao. Vì vậy KHÔNG transaction, KHÔNG advisory lock, KHÔNG retry — chỉ
//  1 INSERT ... ON CONFLICT DO NOTHING.
// ============================================================================

function secretMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Trần độ dài mọi trường. Endpoint này ghi thẳng vào DB nên mỗi giá trị đều phải coi là
// không đáng tin: ai cầm secret (hoặc secret rò) cũng có thể nhồi vài MB vào `utm_content`
// để bơm phình bảng. Giá trị thật dài nhất (campaign_id/ad_id của Meta) ~20 ký tự.
const MAX_LEN = 200;
const MAX_VISITOR_LEN = 64;

function clamp(v: unknown, max = MAX_LEN): string {
  return String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, max);
}

/** Chuỗi rỗng → null (cột nullable), để báo cáo phân biệt "không gắn ad" với "rỗng". */
function orNull(v: string): string | null {
  return v === "" ? null : v;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectSlug: string }> },
) {
  try {
    const { projectSlug } = await params;
    const project = await db.query.projects.findFirst({
      where: eq(projects.slug, projectSlug),
    });
    // Slug lạ cũng trả 401 như sai secret — không cho dò slug project (giống webhook lead).
    const secret = req.headers.get("x-webhook-secret");
    if (!project || !secret || !secretMatches(secret, project.webhookSecret)) {
      return jsonError(401, "invalid_secret");
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return jsonError(400, "invalid_json");

    const visitorId = clamp(body.visitor_id, MAX_VISITOR_LEN);
    if (!visitorId) return jsonError(400, "visitor_id_required");

    await db
      .insert(pageViews)
      .values({
        projectId: project.id,
        slug: clamp(body.slug, 100),
        visitorId,
        campaignId: orNull(clamp(body.campaign_id)),
        adsetId: orNull(clamp(body.adset_id)),
        adId: orNull(clamp(body.ad_id)),
        utmSource: orNull(clamp(body.utm_source)),
        utmCampaign: orNull(clamp(body.utm_campaign)),
        utmContent: orNull(clamp(body.utm_content)),
        // NGÀY VN do SERVER quyết định — KHÔNG tin ngày client gửi lên (máy khách lệch
        // múi giờ / đặt sai ngày sẽ phá lưới dedupe và làm lệch báo cáo theo ngày).
        viewDate: vnDateString(),
      })
      // CHỐNG PHÌNH DB: unique (project, visitor, slug, ngày VN). Khách F5 20 lần vẫn 1
      // dòng. Đây là lưới ở TẦNG DB nên không phụ thuộc landing gọi đúng hay sai.
      .onConflictDoNothing();

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("webhook pageview error:", e);
    return jsonError(500, "internal_error");
  }
}
