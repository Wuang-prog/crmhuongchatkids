import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, projects } from "@/db/schema";
import { jsonError, parseOptionalInt } from "@/lib/api";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { isWholesalePhone } from "@/lib/wholesale";
import { baoSauNoi, duoi9, noiVaoHoSo, timHoSoChinh, type KetQuaNoi } from "@/lib/mot-sdt";

const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

// Submit trùng trong 5 phút thường là lần re-submit CÓ tracking đầy đủ hơn (lần đầu
// pixel/redirect chưa kịp gắn fbc/fbp/utm). Chỉ merge các key tracking này vào lead cũ
// khi lead cũ đang THIẾU/rỗng — không bao giờ ghi đè giá trị đã có.
const TRACKING_KEYS = [
  "fbclid",
  "fbc",
  "fbp",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "ad_id",
  "adset_id",
  "campaign_id",
  "ad_name",
  "campaign_name",
  "event_id",
  "landing_url",
  "client_ip_address",
  "client_user_agent",
] as const;

function secretMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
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
    // Slug lạ cũng trả 401 như sai secret — không cho dò slug project
    const secret = req.headers.get("x-webhook-secret");
    if (!project || !secret || !secretMatches(secret, project.webhookSecret)) {
      return jsonError(401, "invalid_secret");
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return jsonError(400, "invalid_json");

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!name || !rawPhone) return jsonError(400, "name_and_phone_required");

    const phone = normalizePhone(rawPhone);
    if (!isValidPhone(phone)) return jsonError(400, "invalid_phone");

    const address =
      typeof body.address === "string" ? body.address.trim() : null;
    const product =
      typeof body.product === "string" ? body.product.trim() : null;
    // Field rác từ landing → null (không chặn lead — SĐT mới là vàng)
    const qtyParsed = parseOptionalInt(body.qty, 2_000_000_000);
    const qty = qtyParsed === "invalid" ? null : qtyParsed;
    const valueParsed = parseOptionalInt(body.value);
    const value = valueParsed === "invalid" ? null : valueParsed;
    // source_meta giữ NGUYÊN khối tracking từ landing (không parse/chuẩn hóa) NHƯNG có
    // trần kích thước: endpoint này công khai, ai có secret cũng nhồi được khối JSON
    // khổng lồ vào cột jsonb → phình DB + mọi truy vấn đọc lead chậm theo. 16KB dư sức
    // cho utm/fbc/fbp/campaign; vượt thì bỏ khối meta chứ KHÔNG chặn lead (SĐT mới là vàng).
    const MAX_META_BYTES = 16_384;
    let sourceMeta =
      body.source_meta &&
      typeof body.source_meta === "object" &&
      !Array.isArray(body.source_meta)
        ? (body.source_meta as Record<string, unknown>)
        : {};
    if (Buffer.byteLength(JSON.stringify(sourceMeta)) > MAX_META_BYTES) {
      console.warn(
        `[webhook lead] source_meta vượt ${MAX_META_BYTES}B (project ${project.slug}) — bỏ khối meta, vẫn tạo lead.`,
      );
      sourceMeta = { meta_too_large: true };
    }
    // Cờ returning do server quyết định — không tin landing gửi lên
    delete sourceMeta.returning;

    // Chống trùng: cùng project + phone trong 5 phút → không tạo mới. Check-trùng + insert
    // GỘP trong 1 transaction + advisory lock theo (project, phone) để landing double-fire
    // (retry mạng / double-submit) KHÔNG lọt qua 2 SELECT cùng thấy rỗng rồi INSERT 2 lead.
    // Không đặt unique cứng (project,phone) vì khách cũ vẫn được tạo lead mới ngoài cửa sổ.
    const dedupeSince = new Date(Date.now() - DEDUPE_WINDOW_MS);
    const result = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`lead:${project.id}:${phone}`}))`,
      );
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sdt9:${project.id}:${duoi9(phone)}`}))`);

      const recent = await tx.query.leads.findFirst({
        where: and(
          eq(leads.projectId, project.id),
          eq(leads.phone, phone),
          gte(leads.createdAt, dedupeSince),
        ),
        orderBy: desc(leads.createdAt),
      });
      if (recent) {
        // Không vứt tracking của submit trùng: bù key đang THIẾU/rỗng ở lead cũ.
        const oldMeta =
          (recent.sourceMeta as Record<string, unknown> | null) ?? {};
        // PHÂN BIỆT retry mạng với duplicate thật — so event_id TRƯỚC khi merge
        // patch (patch có thể bù event_id vào lead cũ đang rỗng; rỗng thì KHÔNG
        // được coi là retry). Kịch bản thật: landing gọi webhook với timeout 3s,
        // INSERT đã thành công nhưng response về chậm → client abort rồi retry
        // ~1s sau → request retry rơi đúng cửa sổ dedupe 5 phút. Mỗi lần khách
        // submit form sinh 1 event_id MỚI, còn retry mạng gửi lại NGUYÊN payload
        // cũ ⇒ event_id TRÙNG (và không rỗng) = chính submit đó gửi lại → phải
        // trả {ok, leadId} BÌNH THƯỜNG (không deduped/duplicate), nếu trả
        // duplicate thì landing sẽ nuốt luôn pixel + CAPI + Zalo của lead THẬT.
        const newEventId =
          typeof sourceMeta.event_id === "string" ? sourceMeta.event_id : "";
        const oldEventId =
          typeof oldMeta.event_id === "string" ? oldMeta.event_id : "";
        const isSameSubmitRetry =
          newEventId !== "" && newEventId === oldEventId;
        const patch: Record<string, unknown> = {};
        for (const k of TRACKING_KEYS) {
          const oldV = oldMeta[k];
          const newV = sourceMeta[k];
          const oldEmpty = oldV === undefined || oldV === null || oldV === "";
          const newFilled = newV !== undefined && newV !== null && newV !== "";
          if (oldEmpty && newFilled) patch[k] = newV;
        }
        if (Object.keys(patch).length > 0) {
          await tx
            .update(leads)
            .set({ sourceMeta: { ...oldMeta, ...patch }, updatedAt: new Date() })
            .where(eq(leads.id, recent.id));
        }
        if (isSameSubmitRetry) {
          // Retry của chính submit đã tạo lead này — không phải khách gửi lần
          // 2, không ghi note "trùng lặp" gây hiểu nhầm cho telesale.
          return { deduped: false, leadId: recent.id, returning: false, noi: null as KetQuaNoi | null };
        }
        await tx.insert(leadActivities).values({
          leadId: recent.id,
          userId: null,
          type: "note",
          content:
            `Webhook trùng lặp trong 5 phút (bỏ qua, không tạo lead mới)` +
            (Object.keys(patch).length > 0
              ? ` · bù tracking thiếu: ${Object.keys(patch).join(", ")}`
              : ""),
        });
        return { deduped: true, leadId: recent.id, returning: false, noi: null as KetQuaNoi | null };
      }

      // Khách cũ: đã có hồ sơ cùng 9 số cuối trong project (ngoài cửa sổ 5 phút).
      // 08/11/2026 — MỘT SĐT MỘT HỒ SƠ (lib/mot-sdt.ts): lead landing vẫn ghi (báo cáo quảng cáo, CAPI)
      // nhưng là dòng PHỤ trỏ về hồ sơ chính — không vào hàng chờ chia cho người thứ hai.
      const prior = await timHoSoChinh(tx, project.id, phone);
      if (prior) sourceMeta.returning = true;
      const laKhachSi = await isWholesalePhone(phone);

      const [created] = await tx
        .insert(leads)
        .values({
          projectId: project.id,
          name,
          phone,
          address,
          product,
          qty,
          value,
          sourceMeta,
          // Khách sỉ đăng ký lại qua landing → lead mới vẫn phải khuất mắt telesale.
          wholesale: laKhachSi,
          gopVao: prior?.id ?? null,
          // status mặc định 'cho_chia' — nằm hàng chờ QL chia tay
        })
        .returning({ id: leads.id });

      await tx.insert(leadActivities).values({
        leadId: created.id,
        userId: null,
        type: "tao",
        content: "Tạo từ webhook",
      });
      if (prior) {
        await tx.insert(leadActivities).values({
          leadId: created.id,
          userId: null,
          type: "note",
          content: `Khách cũ — gộp vào hồ sơ #${prior.id} (trạng thái: ${prior.status})`,
        });
      }
      const noi = prior
        ? await noiVaoHoSo(tx, prior.id, {
            nguon: "landing",
            ghiChu: `để lại số trên landing${product ? ` — ${product}` : ""}`,
            the: "Landing lại",
            tieuDe: "🔁 Khách của bạn vừa để lại số trên landing",
          })
        : null;
      return { deduped: false, leadId: created.id, returning: Boolean(prior), noi };
    });

    // Landing không cần biết lỗi trùng — luôn trả 200. duplicate: true để
    // landing (đang gọi webhook ĐỒNG BỘ trước khi trả lời khách) biết đây là
    // re-submit trong 5 phút mà KHÔNG bắn pixel/CAPI Lead lần 2. Nhánh tạo
    // lead mới KHÔNG có field này — và retry mạng của chính submit đó (cùng
    // event_id, xem trong transaction) cũng đi nhánh thường bên dưới.
    if (result.deduped) {
      return NextResponse.json({
        ok: true,
        deduped: true,
        duplicate: true,
        leadId: result.leadId,
      });
    }
    if (result.noi) {
      const noi = result.noi;
      after(() => baoSauNoi(project.id, noi));
    }
    return NextResponse.json({
      ok: true,
      leadId: result.leadId,
      returning: result.returning,
    });
  } catch (e) {
    console.error("webhook lead error:", e);
    return jsonError(500, "internal_error");
  }
}
