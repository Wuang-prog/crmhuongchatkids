import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { conversationMessages, conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole, getSelectedProject } from "@/lib/scope";

// ════════════════════════════════════════════════════════════════════════════
// "CÓ GÌ MỚI KHÔNG?" — câu hỏi RẺ cho hộp thư tự làm mới (21/09/2026).
//
// Vì sao cần: dữ liệu về CRM rất nhanh (đo 21/09: tin khách gửi tới lúc CRM lưu chỉ
// 5–7 giây, nhờ webhook Pancake), NHƯNG trang hộp thư là server component nên trình
// duyệt không vẽ lại — người dùng phải F5 mới thấy tin mới. Đó là toàn bộ vấn đề.
//
// Không cho client gọi thẳng `router.refresh()` theo nhịp: mỗi lần refresh là dựng lại
// cả trang (danh sách 100 hội thoại + tin + danh mục SP). Thay vào đó hỏi câu này —
// hai truy vấn đánh chỉ mục, trả về hai mốc thời gian — rồi CHỈ refresh khi mốc đổi.
// ════════════════════════════════════════════════════════════════════════════

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page (28/09/2026).
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");

  const { project } = await getSelectedProject(user);
  if (!project) return NextResponse.json({ moc: null, tin: null });
  // Người ngoài job không được dò nhịp hộp thư của job đó.
  const vaiTro = await getProjectRole(user, project.id);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  const idHoiThoai = Number(req.nextUrl.searchParams.get("c"));

  const [mocR, tinR] = await Promise.all([
    // Mốc hoạt động mới nhất của cả job — đổi nghĩa là danh sách cần vẽ lại.
    // Dùng chỉ mục conversations_project_idx (project_id, tin_cuoi_at desc).
    db
      .select({ moc: sql<string | null>`max(${conversations.tinCuoiAt})` })
      .from(conversations)
      .where(eq(conversations.projectId, project.id)),
    // Tin mới nhất của ĐÚNG hội thoại đang mở — đổi nghĩa là khung chat cần vẽ lại.
    Number.isInteger(idHoiThoai) && idHoiThoai > 0
      ? db
          .select({ moc: sql<string | null>`max(${conversationMessages.guiLuc})` })
          .from(conversationMessages)
          .innerJoin(
            conversations,
            eq(conversations.id, conversationMessages.conversationId),
          )
          .where(
            and(
              eq(conversationMessages.conversationId, idHoiThoai),
              eq(conversations.projectId, project.id),
            ),
          )
      : Promise.resolve([{ moc: null }]),
  ]);

  return NextResponse.json(
    {
      moc: mocR[0]?.moc ?? null,
      tin: tinR[0]?.moc ?? null,
    },
    // Không để trình duyệt/Caddy nhớ đệm — hỏi là phải ra số thật.
    { headers: { "Cache-Control": "no-store" } },
  );
}
