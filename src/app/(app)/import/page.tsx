import { requireUser } from "@/lib/auth";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import { ImportClient } from "./import-client";

export const metadata = { title: "Import CSV · HC CRM" };

export default async function ImportPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const projects = await getProjectsForUser(user);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4">
        <h1 className="font-heading text-xl font-semibold">Import lead từ CSV</h1>
        <p className="text-muted-foreground mt-0.5 text-sm">
          Tải file CSV export từ Google Sheet → kiểm tra mapping cột → xem trước →
          import. Trùng SĐT trong cùng job sẽ được bỏ qua.
        </p>
      </div>
      <ImportClient
        projects={projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug }))}
      />
    </div>
  );
}
