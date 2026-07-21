// Đồng bộ đơn Nhanh (khớp SĐT lead CRM) về đối soát COD. Admin/QL bấm tay ở /reconcile.
// KHÔNG công khai — qua proxy cần session; check role ở đây (không tin client).
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { syncNhanhOrders } from "@/lib/nhanh-sync";
import { isNhanhMock } from "@/lib/nhanh";
import { getSelectedProject } from "@/lib/scope";

export const maxDuration = 60; // sync kéo nhiều cửa sổ ngày — cho tối đa 60s

export async function POST() {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "ql") {
    return jsonError(403, "forbidden");
  }
  if (isNhanhMock()) {
    return jsonError(503, "nhanh_not_configured");
  }
  // Chỉ đồng bộ đơn khớp lead của PROJECT ĐANG CHỌN (đúng phạm vi /reconcile hiển thị)
  // → không ghi shipping_orders cho project khác khi QL job này bấm đồng bộ.
  const { project } = await getSelectedProject(user);
  if (!project) return jsonError(400, "no_project");
  try {
    const result = await syncNhanhOrders(project.id);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[nhanh sync-orders] error:", e);
    return jsonError(500, "sync_failed");
  }
}
