import { asc, eq } from "drizzle-orm";
import { NotebookPen } from "lucide-react";
import { db } from "@/db";
import { kichBanCham } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, getSelectedProject, vaiTroDat } from "@/lib/scope";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import type { NoiDungMoc } from "@/lib/kich-ban-cham";
import { KichBanClient } from "./kich-ban-client";

export const metadata = { title: "Kịch bản chăm sau giao · Hương Chất Kids - CRM" };

/** Kịch bản câu hỏi theo sản phẩm × mốc D3/D7/D15/D30/D45/D60 (28/09/2026) — QL/admin; admin duyệt. */
export default async function KichBanChamPage() {
  const user = await requireUser();
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const vaiTro = await getProjectRole(user, project.id);
  if (!vaiTroDat(vaiTro, ["project_admin", "ql"])) redirect("/");

  const ds = await db
    .select()
    .from(kichBanCham)
    .where(eq(kichBanCham.projectId, project.id))
    .orderBy(asc(kichBanCham.thuTu), asc(kichBanCham.id));

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        className="mb-3"
        icon={NotebookPen}
        title="Kịch bản chăm sau giao"
        description={`${project.name} · câu hỏi + tin nhắn gợi ý theo sản phẩm cho các mốc D3 · D7 · D15 · D30 · D45 · D60. Đơn khớp nhóm đầu tiên theo thứ tự; không khớp dùng kịch bản mặc định.`}
      />
      <KichBanClient
        projectId={project.id}
        laAdmin={user.role === "admin"}
        ds={ds.map((k) => ({
          id: k.id,
          ten: k.ten,
          tuKhoa: k.tuKhoa,
          macDinh: k.macDinh,
          thuTu: k.thuTu,
          daDuyet: k.daDuyet,
          theoMoc: (k.theoMoc ?? {}) as Record<string, NoiDungMoc>,
        }))}
      />
    </div>
  );
}
