import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { Monitor, SquareKanban, TableProperties } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject, requireRolePage } from "@/lib/scope";
import { getLeadInteractions } from "@/lib/lead-interactions";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { DesktopOnly } from "@/components/desktop-only";
import { BoardClient, type BoardLead } from "./board-client";
import { NoProject } from "@/components/no-project";
import { locKhachLamViec } from "@/lib/khach-an";

export const metadata = { title: "Kanban · Hương Chất Kids - CRM" };

const BOARD_LIMIT = 300;

export default async function BoardPage() {
  const user = await requireUser();
  // Kanban hiện giá trị từng khách + tổng tiền từng cột của cả job → chỉ admin (28/09/2026).
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const [rows, telesales] = await Promise.all([
    db.query.leads.findMany({
      where: and(eq(leads.projectId, project.id), locKhachLamViec(user)),
      orderBy: desc(leads.createdAt),
      limit: BOARD_LIMIT,
      with: { assignee: { columns: { id: true, displayName: true } } },
    }),
    getProjectStaff(project.id),
  ]);

  const interactions = await getLeadInteractions(rows.map((l) => l.id), user);
  const boardLeads: BoardLead[] = rows.map((l) => ({
    id: l.id,
    name: l.name,
    phone: l.phone,
    // Giá trị THẬT khi đã có — để tổng đầu cột kanban khớp doanh thu ở báo cáo.
    value: l.realValue ?? l.value,
    status: l.status,
    assigneeName: l.assignee?.displayName ?? null,
    createdAt: l.createdAt.toISOString(),
    returning: Boolean(
      (l.sourceMeta as Record<string, unknown> | null)?.returning,
    ),
    interaction: interactions.get(l.id),
  }));

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={SquareKanban}
        title="Kanban"
        description={
          <>
            {project.name} · kéo thẻ bằng nút ⠿ để đổi trạng thái
            {rows.length === BOARD_LIMIT &&
              ` · hiển thị ${BOARD_LIMIT} lead gần nhất`}
          </>
        }
        className="mb-3 lg:flex-none"
      />
      <div className="lg:min-h-0 lg:flex-1">
        {/* KANBAN LÀ MÀN CỦA MÁY TÍNH. Trên điện thoại: 7 cột ép trong 364px làm tên
            khách còn 2 ký tự, kéo-thả bằng ngón tay không hoạt động (dnd-kit bắt
            pointer, cuộn dọc chiếm trước), và 9.342 DOM node làm máy giật. Không dựng
            luôn thay vì ẩn bằng CSS — xem `DesktopOnly`. */}
        <DesktopOnly
          fallback={
            <div className="border-border bg-card mx-auto max-w-md rounded-xl border p-5 text-center">
              <span className="bg-primary/10 text-primary mx-auto mb-3 flex size-11 items-center justify-center rounded-xl">
                <Monitor className="size-5" aria-hidden />
              </span>
              <h2 className="font-heading text-base font-semibold">
                Kanban — xem trên máy tính
              </h2>
              <p className="text-muted-foreground mt-1.5 text-sm">
                Bảng 7 cột kéo-thả cần màn rộng và chuột. Trên điện thoại dùng
                &quot;Danh sách lead&quot; — cùng dữ liệu, có nút gọi ngay trên
                từng dòng.
              </p>
              <Button asChild className="mt-4 h-11 w-full">
                <Link href="/leads">
                  <TableProperties />
                  Mở danh sách lead
                </Link>
              </Button>
            </div>
          }
        >
          <BoardClient
            leads={boardLeads}
            telesales={telesales}
            canRecall={user.role === "admin" || user.role === "ql"}
          />
        </DesktopOnly>
      </div>
    </div>
  );
}
