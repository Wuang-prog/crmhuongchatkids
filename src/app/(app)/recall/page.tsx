import { and, count, eq, inArray } from "drizzle-orm";
import { Undo2 } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { RecallClient } from "./recall-client";
import { NoProject } from "@/components/no-project";
import { locKhachLamViec } from "@/lib/khach-an";

export const metadata = { title: "Thu hồi & chia lại · Hương Chất Kids - CRM" };

export default async function RecallPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const telesales = await getProjectStaff(project.id);
  const pendingCounts = await db
    .select({ assignedTo: leads.assignedTo, total: count() })
    .from(leads)
    .where(
      and(
        eq(leads.projectId, project.id),
        inArray(leads.status, ["moi", "dang_goi", "hen_lai"]),
        locKhachLamViec(user),
      ),
    )
    .groupBy(leads.assignedTo);

  const withCounts = telesales.map((t) => ({
    ...t,
    pending: pendingCounts.find((c) => c.assignedTo === t.id)?.total ?? 0,
  }));

  return (
    <div className="mx-auto max-w-4xl xl:max-w-none">
      <PageHeader
        className="mb-4"
        icon={Undo2}
        title="Thu hồi & chia lại"
        description={`${project.name} · gom lead treo (Mới / Đang gọi / Hẹn lại) của một sale rồi chuyển cho người khác hoặc trả về hàng chờ.`}
      />
      <RecallClient projectId={project.id} telesales={withCounts} />
    </div>
  );
}
