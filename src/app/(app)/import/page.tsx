import { FileSpreadsheet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { ImportClient } from "./import-client";

export const metadata = { title: "Import CSV · Hương Chất Kids - CRM" };

export default async function ImportPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const projects = await getProjectsForUser(user);

  return (
    <div className="mx-auto max-w-4xl xl:max-w-none">
      <PageHeader
        icon={FileSpreadsheet}
        title="Import lead từ CSV"
        description="Tải file CSV export từ Google Sheet → kiểm tra mapping cột → xem trước → import. Trùng SĐT trong cùng job sẽ được bỏ qua."
        className="mb-4"
      />
      <ImportClient
        projects={projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug }))}
      />
    </div>
  );
}
