import { redirect } from "next/navigation";
import { Megaphone } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getProjectTeam, getSelectedProject, requireRolePage } from "@/lib/scope";
import { laQuanLyJob } from "@/lib/chien-dich-resale";
import { MAU_TIN_MAC_DINH } from "@/lib/chien-dich-resale-thuan";
import { ROLE_LABEL } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { TaoChienDichClient } from "./tao-client";

export const metadata = { title: "Tạo chiến dịch Resale · Hương Chất Kids - CRM" };

export default async function TaoChienDichPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  if (!(await laQuanLyJob(user, project.id))) redirect("/chien-dich");
  const doi = await getProjectTeam(project.id);
  return (
    <div className="space-y-3">
      <PageHeader icon={Megaphone} title="Tạo chiến dịch Resale" description={`${project.name} · chọn khách cũ → soạn tin → chia cho sale`} />
      <TaoChienDichClient
        projectId={project.id}
        mauMacDinh={MAU_TIN_MAC_DINH}
        nguoiGui={user.displayName}
        doi={doi.map((u) => ({ id: u.id, ten: u.displayName, vaiTro: ROLE_LABEL[u.role] ?? u.role }))}
      />
    </div>
  );
}
