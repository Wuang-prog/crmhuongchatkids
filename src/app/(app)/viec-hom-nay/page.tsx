import Link from "next/link";
import { ListChecks } from "lucide-react";
import { requireUser } from "@/lib/auth";
import {
  getProjectResaleStaff,
  getProjectRole,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { docViecHomNay } from "@/lib/viec-hom-nay";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { ViecHomNayClient } from "./viec-client";
import { MOC_CHAM } from "@/lib/viec-cham";

export const metadata = { title: "Việc cần làm hôm nay · HC CRM" };

/**
 * VIỆC CẦN LÀM HÔM NAY (28/09/2026 — chủ đặc tả; 29/09 đổi mốc D3/D7/D15/D30/D45/D60): chăm sóc sau giao theo
 * từng đơn. Nhân viên thấy việc của khách mình phụ trách; QL/admin thấy cả đội + "Chờ
 * phân công". Dữ liệu + quyền: lib/viec-hom-nay.ts.
 */
export default async function ViecHomNayPage({
  searchParams,
}: {
  searchParams: Promise<{ moc?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const vaiTro = await getProjectRole(user, project.id);
  if (!vaiTro) return <NoProject />;

  const sp = await searchParams;
  const moc = (MOC_CHAM as readonly number[]).includes(Number(sp.moc)) ? Number(sp.moc) : null;
  const [vh, staff] = await Promise.all([
    docViecHomNay({ user, vaiTro, projectId: project.id, mocQuaHan: moc ?? undefined }),
    getProjectResaleStaff(project.id),
  ]);

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        className="mb-3"
        icon={ListChecks}
        title="Việc cần làm hôm nay"
        description={`${project.name} · chăm sóc sau giao hàng D3 · D7 · D15 · D30 · D45 · D60${vh.laQuanLy ? " · cả đội" : " · khách bạn phụ trách"}`}
        actions={
          vh.laQuanLy ? (
            <Link href="/kich-ban-cham" className="text-primary text-xs font-semibold hover:underline">
              Kịch bản câu hỏi theo sản phẩm →
            </Link>
          ) : null
        }
      />
      <ViecHomNayClient
        denHan={vh.denHan}
        quaHan={vh.quaHan}
        quaHanTong={vh.quaHanTong}
        choPhanCong={vh.choPhanCong}
        laQuanLy={vh.laQuanLy}
        nhanVien={staff.map((s) => ({ id: s.id, ten: s.displayName }))}
        mocQuaHan={moc}
      />
    </div>
  );
}
