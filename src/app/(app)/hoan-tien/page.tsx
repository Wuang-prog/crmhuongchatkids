import { Banknote } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsHoanTien } from "@/lib/hoan-tien";
import { VAI_TRO_GUI_HT } from "@/lib/hoan-tien-thuan";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { HoanTienClient } from "./hoan-tien-client";

export const metadata = { title: "Hoàn tiền · Hương Chất Kids - CRM" };

/**
 * HOÀN TIỀN (10/10/2026) — Sale gửi → Kho nhận hàng hoàn (bỏ qua khi chỉ hoàn tiền) → Kế toán
 * xác nhận → Admin chi trả. Xem lib/hoan-tien.ts. Kho / Kế toán vào qua TRANG_VAN_PHONG.
 */
export default async function HoanTienPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page", "kho", "ke_toan"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const ds = await dsHoanTien(project.id, user);
  return (
    <div className="space-y-3">
      <PageHeader
        icon={Banknote}
        title="Hoàn tiền"
        description={`${project.name} · Sale gửi → Kho nhận hàng hoàn → Kế toán xác nhận → Admin chi trả`}
      />
      <HoanTienClient
        projectId={project.id}
        ds={ds}
        role={user.role}
        userId={user.id}
        duocGui={(VAI_TRO_GUI_HT as readonly string[]).includes(user.role)}
      />
    </div>
  );
}
