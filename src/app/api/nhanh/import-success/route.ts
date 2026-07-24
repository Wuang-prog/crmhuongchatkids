// Import toàn bộ đơn Nhanh trạng thái Success vào CRM (tạo lead nếu chưa có SĐT).
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { isNhanhMock } from "@/lib/nhanh";
import {
  importNhanhSuccessOrders,
  NHANH_IMPORT_DEFAULT_FROM,
  NHANH_IMPORT_PROJECT_SLUG,
} from "@/lib/nhanh-import-success";
import { vnDateStr } from "@/lib/nhanh-sync-utils";
import { getSelectedProject } from "@/lib/scope";

export const maxDuration = 60;

function parseYmd(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return undefined;
  return raw.trim();
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "ql") {
    return jsonError(403, "forbidden");
  }
  if (isNhanhMock()) {
    return jsonError(503, "nhanh_not_configured");
  }

  const { project } = await getSelectedProject(user);
  if (!project) return jsonError(400, "no_project");
  // Gian hàng Nhanh dùng chung 1 business → chỉ đổ vào đúng job đã chốt, tránh đơn lạc
  // sang job khác rồi không kéo về được nữa (nhanh_order_id UNIQUE toàn hệ thống).
  if (project.slug !== NHANH_IMPORT_PROJECT_SLUG) {
    return jsonError(400, "wrong_project");
  }

  const body = await req.json().catch(() => ({}));
  const fromDate = parseYmd(body?.from) ?? NHANH_IMPORT_DEFAULT_FROM;
  const toDate = parseYmd(body?.to) ?? vnDateStr(new Date());
  // Trần 6 cửa sổ (60 ngày) cho 1 lượt — xem ghi chú maxWindows trong nhanh-import-success.
  const maxWindows =
    typeof body?.maxWindows === "number" && body.maxWindows > 0 && body.maxWindows <= 6
      ? body.maxWindows
      : 3;

  if (fromDate > toDate) return jsonError(400, "invalid_date_range");

  try {
    const result = await importNhanhSuccessOrders(project.id, {
      fromDate,
      toDate,
      maxWindows,
    });
    return NextResponse.json(result);
  } catch (e) {
    console.error("[nhanh import-success] error:", e);
    return jsonError(500, "import_failed");
  }
}
