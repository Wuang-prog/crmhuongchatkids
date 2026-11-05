import { sql } from "drizzle-orm";
import { MessageSquareQuote, TriangleAlert } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { GIOI_HAN_USD } from "@/lib/ai/kich-ban-sale-thuan";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { formatDateTime } from "@/lib/format";
import { DanhSachKb, NutChay, type MucKb } from "./kich-ban-client";

export const metadata = { title: "Kịch bản sale AI · Hương Chất Kids - CRM" };

const TT: Record<string, string> = {
  cho: "Đang xếp hàng",
  dang_chon: "Đang tìm hội thoại có SĐT và địa chỉ",
  dang_doc: "AI đang đọc hội thoại",
  gom: "AI đang viết kịch bản",
  xong: "Đã xong",
  dung: "Đã dừng vì hạn mức",
  loi: "Lỗi",
};

/**
 * KỊCH BẢN SALE AI (05/11/2026, lib/ai/kich-ban-sale.ts). AI đọc hội thoại khách để lại SĐT + địa chỉ, viết kịch bản theo tình huống,
 * sản phẩm, độ tuổi. Số hội thoại và số có đơn do máy đếm. Tất cả là NHÁP, duyệt rồi SIMI AI mới dùng. Không có duyệt hàng loạt.
 */
export default async function KichBanSalePage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const [dot, ds, tong] = await Promise.all([
    db.execute<{ pham_vi: string; trang_thai: string; so_id: number; con_tro: number; so_doc: number; chi_phi_usd: string; loi: string | null; tao_luc: string; xong_luc: string | null }>(sql`
      select pham_vi, trang_thai, cardinality(ids) as so_id, con_tro, so_doc, chi_phi_usd, loi, tao_luc, xong_luc from kich_ban_dot where project_id = ${project.id} order by id desc limit 1`),
    db.execute<{ id: number; loai: string; tieu_de: string; noi_dung: string; so_ht: number; so_co_don: number; trang_thai: string; ten: string | null }>(sql`
      select k.id, k.loai, k.tieu_de, k.noi_dung, k.so_ht, k.so_co_don, k.trang_thai, u.display_name as ten
      from kich_ban_sale k left join users u on u.id = k.duyet_boi where k.project_id = ${project.id} and k.trang_thai <> 'an'`),
    db.execute<{ usd: string | null; da_doc: number }>(sql`
      select (select sum(chi_phi_usd) from kich_ban_dot where project_id = ${project.id}) as usd,
             (select count(*)::int from kich_ban_doc where project_id = ${project.id}) as da_doc`),
  ]);
  const d = dot.rows[0];
  const dangChay = Boolean(d && ["cho", "dang_chon", "dang_doc", "gom"].includes(d.trang_thai));
  const muc: MucKb[] = ds.rows.map((x) => ({ id: Number(x.id), loai: x.loai, tieuDe: x.tieu_de, noiDung: x.noi_dung, soHt: Number(x.so_ht), soCoDon: Number(x.so_co_don), trangThai: x.trang_thai, nguoiDuyet: x.ten }));
  const daDuyet = muc.filter((m) => m.trangThai === "da_duyet").length;
  const usd = Number(tong.rows[0]?.usd ?? 0);
  return (
    <div className="space-y-4">
      <PageHeader icon={MessageSquareQuote} title="Kịch bản sale AI" description={`${project.name} · học từ hội thoại khách để lại SĐT và địa chỉ, duyệt rồi SIMI AI mới dùng`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile icon={MessageSquareQuote} tone="primary" label="Hội thoại đã đọc" count={Number(tong.rows[0]?.da_doc ?? 0)} sub={d ? `Đợt gần nhất: ${d.so_doc.toLocaleString("vi-VN")} / ${Number(d.so_id).toLocaleString("vi-VN")}` : "Chưa chạy"} />
        <StatTile icon={MessageSquareQuote} tone="green" label="Kịch bản đã duyệt" count={daDuyet} sub={`trên ${muc.length} kịch bản`} />
        <StatTile icon={MessageSquareQuote} tone="amber" label="Đã chi" value={`${usd.toFixed(2)} USD`} sub={`hạn mức ${GIOI_HAN_USD} USD, tự dừng`} />
      </div>
      <section className="hc-panel flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
        <div className="min-w-0 space-y-0.5">
          <p>
            <b>Trạng thái:</b> {d ? TT[d.trang_thai] ?? d.trang_thai : "Chưa chạy lần nào"}
            {d && <span className="text-muted-foreground"> · bắt đầu {formatDateTime(d.tao_luc)}{d.xong_luc ? `, xong ${formatDateTime(d.xong_luc)}` : ""}</span>}
          </p>
          {d?.loi && (
            <p className="flex items-start gap-1.5 text-xs text-amber-700">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {d.loi}
            </p>
          )}
          <p className="text-muted-foreground text-xs">SĐT, email, địa chỉ, link, tên nhân viên được che trước khi gửi AI. Đọc kỹ từng mục trước khi duyệt: công dụng và độ tuổi trong kịch bản lấy từ lời nhân viên từng nói, có thể chưa đúng công bố.</p>
        </div>
        <NutChay projectId={project.id} dangChay={dangChay} laAdmin={user.role === "admin"} />
      </section>
      <DanhSachKb projectId={project.id} ds={muc} />
    </div>
  );
}
