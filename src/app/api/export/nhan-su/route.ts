import { NextRequest } from "next/server";
import { phanHoiBang } from "@/lib/xuat-excel";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { ROLE_LABEL, resolvePeriod } from "@/lib/format";
import { doanhSoNhanSu } from "@/lib/doanh-so-nhan-su";


/** Xuất CSV doanh số từng nhân sự trong kỳ — cho màn Doanh số nhân sự. */
export async function GET(req: NextRequest) {
  try {
    // Đơn / doanh thu TOÀN JOB → chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const { from, to } = resolvePeriod(
      sp.get("period") ?? undefined,
      sp.get("from") ?? undefined,
      sp.get("to") ?? undefined,
    );
    const rows = await doanhSoNhanSu(projectId, from, to, user);

    const header = [
      "Nhân sự",
      "Vai trò",
      "Đang cầm",
      "Nhận (kỳ)",
      "Đơn chốt",
      "Doanh thu",
      "Đơn trung bình",
    ];
    const lines = rows.map((r) =>
      [
        r.name,
        ROLE_LABEL[r.role] ?? r.role,
        r.dangCam,
        r.nhan,
        r.chot,
        r.revenue,
        r.aov,
      ],
    );
    // Excel .xlsx (29/09/2026, lib/xuat-excel.ts) — `?csv=1` vẫn ra CSV.
    return phanHoiBang({
      req,
      tenFile: `doanh-so-nhan-su-${project.slug}-${new Date().toISOString().slice(0, 10)}`,
      tenSheet: "Doanh so nhan su",
      header,
      rows: lines,
    });
  } catch (e) {
    console.error("export nhan-su error:", e);
    return jsonError(500, "internal_error");
  }
}
