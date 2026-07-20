import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { RecallClient } from "./recall-client";

export const metadata = { title: "Thu hồi & chia lại · HC CRM" };

export default async function RecallPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const telesales = await getProjectStaff(project.id, "telesale");
  const pendingCounts = await db
    .select({ assignedTo: leads.assignedTo, total: count() })
    .from(leads)
    .where(
      and(
        eq(leads.projectId, project.id),
        inArray(leads.status, ["moi", "dang_goi", "hen_lai"]),
      ),
    )
    .groupBy(leads.assignedTo);

  const withCounts = telesales.map((t) => ({
    ...t,
    pending: pendingCounts.find((c) => c.assignedTo === t.id)?.total ?? 0,
  }));

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4">
        <h1 className="font-heading text-xl font-semibold">
          Thu hồi &amp; chia lại
        </h1>
        <p className="text-muted-foreground mt-0.5 text-sm">
          {project.name} · gom lead treo (Mới / Đang gọi / Hẹn lại) của một
          telesale rồi chuyển cho người khác hoặc trả về hàng chờ.
        </p>
      </div>
      <RecallClient projectId={project.id} telesales={withCounts} />
    </div>
  );
}
