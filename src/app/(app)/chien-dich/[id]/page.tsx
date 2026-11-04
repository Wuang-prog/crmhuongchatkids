import { notFound } from "next/navigation";
import { Megaphone } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getProjectTeam, requireRolePage } from "@/lib/scope";
import { chiTietChienDich } from "@/lib/chien-dich-resale";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { VAI_TRO_CD } from "../vai-tro";
import { KhachChienDichClient } from "./khach-client";

export const metadata = { title: "Chiến dịch Resale · Hương Chất Kids - CRM" };

export default async function ChiTietChienDichPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  requireRolePage(user, [...VAI_TRO_CD]);
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const cd = await chiTietChienDich(id, user);
  if (!cd) notFound();
  const doi = cd.laQuanLy ? await getProjectTeam(cd.projectId) : [];
  return (
    <div className="space-y-3">
      <PageHeader
        icon={Megaphone}
        title={cd.ten}
        description={`Chiến dịch Resale · bắt đầu ${formatDate(cd.batDau)} · ${cd.trangThai === "dang_chay" ? "đang chạy" : "đã đóng"}${
          cd.laQuanLy ? "" : " · khách được giao cho bạn"
        }`}
      />
      <KhachChienDichClient
        cd={{ id: cd.id, trangThai: cd.trangThai, laQuanLy: cd.laQuanLy }}
        khach={cd.khach}
        nguoiGui={user.displayName}
        toiId={user.id}
        doi={doi.map((u) => ({ id: u.id, ten: u.displayName }))}
      />
    </div>
  );
}
