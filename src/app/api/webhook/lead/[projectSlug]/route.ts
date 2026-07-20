import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, projects } from "@/db/schema";
import { jsonError, parseOptionalInt } from "@/lib/api";
import { isValidPhone, normalizePhone } from "@/lib/phone";

const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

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
    const sourceMeta =
      body.source_meta &&
      typeof body.source_meta === "object" &&
      !Array.isArray(body.source_meta)
        ? (body.source_meta as Record<string, unknown>)
        : {};
    // Cờ returning do server quyết định — không tin landing gửi lên
    delete sourceMeta.returning;

    // Chống trùng: cùng project + phone trong 5 phút → không tạo mới
    const dedupeSince = new Date(Date.now() - DEDUPE_WINDOW_MS);
    const recent = await db.query.leads.findFirst({
      where: and(
        eq(leads.projectId, project.id),
        eq(leads.phone, phone),
        gte(leads.createdAt, dedupeSince),
      ),
      orderBy: desc(leads.createdAt),
    });
    if (recent) {
      await db.insert(leadActivities).values({
        leadId: recent.id,
        userId: null,
        type: "note",
        content: `Webhook trùng lặp trong 5 phút (bỏ qua, không tạo lead mới)`,
      });
      // Landing không cần biết lỗi — trả 200
      return NextResponse.json({ ok: true, deduped: true, leadId: recent.id });
    }

    // Khách cũ: từng có lead cùng phone trong project (ngoài cửa sổ 5 phút)
    const prior = await db.query.leads.findFirst({
      where: and(eq(leads.projectId, project.id), eq(leads.phone, phone)),
      orderBy: desc(leads.createdAt),
    });
    if (prior) sourceMeta.returning = true;

    const leadId = await db.transaction(async (tx) => {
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
          content: `Khách cũ — từng có lead #${prior.id} (trạng thái: ${prior.status})`,
        });
      }
      return created.id;
    });

    return NextResponse.json({
      ok: true,
      leadId,
      returning: Boolean(prior),
    });
  } catch (e) {
    console.error("webhook lead error:", e);
    return jsonError(500, "internal_error");
  }
}
