import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { wholesalePhoneSet } from "@/lib/wholesale";
import { normPhone } from "@/lib/nhanh-sync-utils";
import {
  isStatusKnown,
  transformRow,
  type CrmField,
  type MappedLead,
} from "@/lib/import-map";

const MAX_ROWS = 20000;

/**
 * Import lead từ CSV (Google Sheet cũ). Chỉ admin.
 * Body: { csvText, mapping, projectId, dryRun }
 * - dryRun=true: chỉ đếm sẽ import / skip (trùng), KHÔNG ghi DB.
 * - dryRun=false: ghi thật, mỗi lead 1 activity 'tao' "Import từ Sheet".
 * Dedupe theo phone + project (trùng trong DB hoặc trùng trong file -> skip).
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const csvText: unknown = body?.csvText;
    const mapping: unknown = body?.mapping;
    const projectId: unknown = body?.projectId;
    const dryRun: boolean = body?.dryRun !== false;

    if (typeof csvText !== "string" || !csvText.trim()) {
      return jsonError(400, "csv_empty");
    }
    if (!mapping || typeof mapping !== "object") {
      return jsonError(400, "mapping_required");
    }
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId as number),
    });
    if (!project) return jsonError(404, "project_not_found");
    // Admin toàn quyền; giữ membership-check phòng khi mở cho ql sau này
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(project.id)) return jsonError(403, "forbidden");
    }

    const parsed = Papa.parse<Record<string, string>>(csvText, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim(),
    });
    const rows = parsed.data;
    if (rows.length === 0) return jsonError(400, "no_rows");
    if (rows.length > MAX_ROWS) {
      return jsonError(400, `too_many_rows_max_${MAX_ROWS}`);
    }

    const map = mapping as Record<CrmField, string>;

    // Chuẩn hóa từng dòng + bắt cảnh báo (ngày không đọc được → sẽ dùng giờ import;
    // status không map → bị hạ về cho_chia, có thể là đơn đã chốt).
    let invalid = 0;
    let dateParseFail = 0;
    const unmappedStatuses = new Set<string>();
    const valid: MappedLead[] = [];
    for (const row of rows) {
      const r = transformRow(row, map);
      if (!r.ok) {
        invalid++;
        continue;
      }
      valid.push(r.lead);
      const rawTs = map.timestamp
        ? String(row[map.timestamp] ?? "").trim()
        : "";
      if (rawTs && !r.lead.createdAt) dateParseFail++;
      const rawStatus = map.status ? String(row[map.status] ?? "").trim() : "";
      if (rawStatus && !isStatusKnown(rawStatus))
        unmappedStatuses.add(rawStatus);
    }

    // Dedupe trong FILE theo phone (giữ dòng đầu)
    const seenInFile = new Set<string>();
    let dupInFile = 0;
    const afterFileDedupe = valid.filter((l) => {
      if (seenInFile.has(l.phone)) {
        dupInFile++;
        return false;
      }
      seenInFile.add(l.phone);
      return true;
    });

    // Dedupe với DB: phone đã tồn tại trong project này
    const phones = afterFileDedupe.map((l) => l.phone);
    const existing =
      phones.length > 0
        ? await db
            .select({ phone: leads.phone })
            .from(leads)
            .where(
              and(
                eq(leads.projectId, project.id),
                inArray(leads.phone, phones),
              ),
            )
        : [];
    const existingSet = new Set(existing.map((e) => e.phone));
    const toImport = afterFileDedupe.filter((l) => !existingSet.has(l.phone));
    const dupInDb = afterFileDedupe.length - toImport.length;

    // CẢNH BÁO doanh thu: lead ĐÃ CHỐT nhưng THIẾU/ SAI ngày → closed_at = giờ import →
    // doanh thu rơi nhầm vào THÁNG IMPORT (không phải tháng chốt thật). Đếm trên tập
    // THỰC SỰ import (sau dedupe) + mẫu để admin dò và sửa ngày trong Sheet trước.
    const closedNoDateRows = toImport.filter(
      (l) => (l.status === "chot" || l.status === "len_don") && !l.createdAt,
    );
    const closedNoDate = closedNoDateRows.length;
    const closedNoDateSample = closedNoDateRows
      .slice(0, 10)
      .map((l) => ({ name: l.name, phone: l.phone }));

    const summary = {
      totalRows: rows.length,
      invalid,
      dupInFile,
      dupInDb,
      willImport: toImport.length,
      // Cảnh báo cho admin duyệt TRƯỚC khi ghi thật
      dateParseFail,
      closedNoDate,
      closedNoDateSample,
      unmappedStatuses: [...unmappedStatuses].slice(0, 20),
      sample: toImport.slice(0, 10).map((l) => ({
        name: l.name,
        phone: l.phone,
        product: l.product,
        value: l.value,
        status: l.status,
      })),
    };

    if (dryRun) {
      return NextResponse.json({ ok: true, dryRun: true, ...summary });
    }

    // Khách sỉ / khách riêng trong file → vẫn nhập nhưng mang cờ ẩn (22/09/2026).
    const soKhachSi = await wholesalePhoneSet(toImport.map((l) => l.phone));

    // Ghi thật theo lô (transaction)
    let imported = 0;
    const CHUNK = 500;
    for (let i = 0; i < toImport.length; i += CHUNK) {
      const chunk = toImport.slice(i, i + CHUNK);
      await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(leads)
          .values(
            chunk.map((l) => {
              const createdAt = l.createdAt
                ? new Date(l.createdAt)
                : new Date();
              const isClosed = l.status === "chot" || l.status === "len_don";
              return {
                projectId: project.id,
                name: l.name,
                phone: l.phone,
                address: l.address,
                product: l.product,
                qty: l.qty,
                value: l.value,
                status: l.status,
                realValue: l.realValue,
                wholesale: soKhachSi.has(normPhone(l.phone)),
                note: l.note,
                sourceMeta: l.sourceMeta,
                closedAt: isClosed ? createdAt : null,
                createdAt,
                updatedAt: createdAt,
              };
            }),
          )
          .returning({ id: leads.id });

        await tx.insert(leadActivities).values(
          inserted.map((row) => ({
            leadId: row.id,
            userId: user.id,
            type: "tao" as const,
            content: "Import từ Sheet",
          })),
        );
        imported += inserted.length;
      });
    }

    return NextResponse.json({ ok: true, dryRun: false, ...summary, imported });
  } catch (e) {
    console.error("import error:", e);
    return jsonError(500, "internal_error");
  }
}
