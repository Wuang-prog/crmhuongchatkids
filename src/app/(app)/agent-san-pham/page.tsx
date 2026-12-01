import { Bot } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { daChiAgent, dsAgent, ungVienAgent } from "@/lib/ai/agent-san-pham";
import { HAN_MUC_AGENT_USD, UOC_MOT_SP_USD } from "@/lib/ai/agent-san-pham-thuan";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { AutoRefresh } from "@/components/auto-refresh";
import { ChonChay, DanhSachAgent } from "./agent-client";

export const metadata = { title: "Agent sản phẩm · Hương Chất Kids - CRM" };

/**
 * AGENT SẢN PHẨM (01/12/2026, lib/ai/agent-san-pham.ts). Mỗi sản phẩm: agent Nghiên cứu sản phẩm + agent Kiến thức tư vấn,
 * SIMI ghép thành kịch bản sale. Admin chọn sản phẩm để chạy (tốn tiền API); admin / QL đọc, sửa, duyệt; đội bán xem
 * kịch bản đã duyệt. Duyệt xong SIMI dùng khi tư vấn (công cụ tu_van_theo_nhu_cau, tim_kich_ban).
 */
export default async function AgentSanPhamPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const quanLy = user.role === "admin" || user.role === "ql";
  const [ds, uv, daChi] = await Promise.all([
    dsAgent(project.id, !quanLy),
    quanLy ? ungVienAgent(project.id) : Promise.resolve([]),
    quanLy ? daChiAgent(project.id) : Promise.resolve(0),
  ]);
  const dangChay = ds.some((a) => a.trangThai === "cho" || a.trangThai === "dang_chay");
  return (
    <div className="space-y-4">
      {dangChay && <AutoRefresh seconds={30} />}
      <PageHeader
        icon={Bot}
        title="Agent sản phẩm"
        description={
          quanLy
            ? `${project.name} · mỗi sản phẩm hai agent: nghiên cứu sản phẩm + kiến thức tư vấn, SIMI ghép thành kịch bản sale. Duyệt rồi SIMI mới dùng.`
            : `${project.name} · kịch bản sale từng sản phẩm đã được duyệt`
        }
      />
      {quanLy && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={Bot} tone="primary" label="Sản phẩm có agent" count={ds.filter((a) => a.trangThai !== "an").length} sub={`${uv.length} sản phẩm đủ dữ liệu`} />
            <StatTile icon={Bot} tone="green" label="Kịch bản đã duyệt" count={ds.filter((a) => a.trangThai === "da_duyet").length} sub="SIMI đang dùng" />
            <StatTile icon={Bot} tone="amber" label="Chờ duyệt" count={ds.filter((a) => a.trangThai === "nhap").length} sub={dangChay ? "agent đang chạy…" : "đọc kỹ trước khi duyệt"} />
            <StatTile icon={Bot} tone="amber" label="Đã chi" value={`${daChi.toFixed(2)} USD`} sub={`hạn mức ${HAN_MUC_AGENT_USD} USD · ~${UOC_MOT_SP_USD} USD/sản phẩm`} />
          </div>
          <ChonChay
            projectId={project.id}
            ds={uv}
            laAdmin={user.role === "admin"}
            thieuBanKem={ds.filter((a) => ["nhap", "da_duyet"].includes(a.trangThai) && !Array.isArray(a.kienThuc.banKem)).map((a) => a.khoId)}
          />
        </>
      )}
      <DanhSachAgent projectId={project.id} ds={ds} quanLy={quanLy} laAdmin={user.role === "admin"} />
    </div>
  );
}
