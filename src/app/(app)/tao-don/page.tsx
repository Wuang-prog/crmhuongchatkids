import { FilePlus2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { TaoDonClient } from "./tao-don-client";
import { VAI_TRO_TAO_DON } from "./vai-tro";

export const metadata = { title: "Tạo đơn hàng · Hương Chất Kids - CRM" };

/** TẠO ĐƠN CHO KHÁCH MỚI CHƯA TỪNG MUA (06/10/2026) — xem actions.ts. */
export default async function TaoDonPage() {
  const user = await requireUser();
  requireRolePage(user, [...VAI_TRO_TAO_DON]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  return (
    <div className="space-y-3">
      <PageHeader
        icon={FilePlus2}
        title="Tạo đơn hàng"
        description={`${project.name} · khách mới chưa từng mua — kiểm SĐT trước, rồi lên đơn Nhanh`}
      />
      <TaoDonClient projectId={project.id} tenJob={project.name} />
    </div>
  );
}
