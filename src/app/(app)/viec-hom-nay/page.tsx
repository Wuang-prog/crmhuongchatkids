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
import { docD0 } from "@/lib/viec-d0";
import { KhoiD0 } from "./d0-client";
import { docLocKhongPhanHoi } from "@/lib/khong-phan-hoi";

export const metadata = { title: "Việc cần làm hôm nay · Hương Chất Kids - CRM" };

/**
 * VIỆC CẦN LÀM HÔM NAY (28/09/2026 — chủ đặc tả; 29/09 đổi mốc D3/D7/D15/D30/D45/D60): chăm sóc sau giao theo
 * từng đơn. Nhân viên thấy việc của khách mình phụ trách; QL/admin thấy cả đội + "Chờ
 * phân công". Dữ liệu + quyền: lib/viec-hom-nay.ts.
 */
export default async function ViecHomNayPage({
  searchParams,
}: {
  searchParams: Promise<{ moc?: string; kph?: string }>;
}) {
  const user = await requireUser();
  // + CSKH (05/10/2026): job chăm chung (HC COS) giao việc D cho CSKH — lib/cham-chung.ts.
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const vaiTro = await getProjectRole(user, project.id);
  if (!vaiTro) return <NoProject />;

  const sp = await searchParams;
  const moc = (MOC_CHAM as readonly number[]).includes(Number(sp.moc)) ? Number(sp.moc) : null;
  const kph = docLocKhongPhanHoi(sp.kph);
  const [vh, staff, d0] = await Promise.all([
    docViecHomNay({ user, vaiTro, projectId: project.id, mocQuaHan: moc ?? undefined, kph }),
    getProjectResaleStaff(project.id),
    // D0 — data page đẩy về hôm nay, đã có lịch sử mua (05/10/2026, clone từ Phạm Mộc Trang).
    docD0({ user, vaiTro, projectId: project.id }),
  ]);

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        className="mb-3"
        icon={ListChecks}
        title="Việc cần làm hôm nay"
        description={`${project.name} · data page đẩy về hôm nay D0 · chăm sóc sau giao hàng D3 · D7 · D15 · D30 · D45 · D60${vh.laQuanLy ? " · cả đội" : " · khách bạn phụ trách"}`}
        actions={
          vh.laQuanLy ? (
            <Link href="/kich-ban-cham" className="text-primary text-xs font-semibold hover:underline">
              Kịch bản câu hỏi theo sản phẩm →
            </Link>
          ) : null
        }
      />
      <div className="mb-5">
        <KhoiD0 d0={d0} laQuanLy={vh.laQuanLy} />
      </div>
      <ViecHomNayClient
        denHan={vh.denHan}
        quaHan={vh.quaHan}
        quaHanTong={vh.quaHanTong}
        choPhanCong={vh.choPhanCong}
        laQuanLy={vh.laQuanLy}
        nhanVien={staff.map((s) => ({ id: s.id, ten: s.displayName }))}
        mocQuaHan={moc}
        kph={kph}
      />
    </div>
  );
}
