import { BarChart3, Boxes, CalendarRange, Gift } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { sanLuongTheoThang, type NguonSanLuong } from "@/lib/san-luong-thang";
import { docSapXep } from "@/lib/san-luong-sap-xep";
import { vnDateString } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { BangSanLuong } from "./bang-san-luong";

export const metadata = { title: "Sản lượng theo tháng · Hương Chất Kids - CRM" };

const NGUON: NguonSanLuong[] = ["tat_ca", "doi_ban", "shopee"];
const so = (n: number) => (n ? Math.round(n).toLocaleString("vi-VN") : "");
const gon = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ` : n >= 1e6 ? `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}tr` : so(n);

/**
 * BÁO CÁO SẢN LƯỢNG THEO THÁNG (17/11/2026 — chủ: "thêm cho tôi phần báo cáo sản lượng theo tháng"). Mỗi sản phẩm × 12 tháng của năm,
 * lọc nguồn (đội bán / Shopee), Excel. Số ở lib/san-luong-thang.ts.
 * Bảng + sắp xếp / tìm / số lượng–doanh thu chạy TRÊN TRÌNH DUYỆT (bang-san-luong.tsx) — chủ: "bấm được nhưng hay bị load lại trang".
 * Server chỉ gửi dữ liệu số gọn; tiền (tien) chỉ gửi cho vai trò xem được tiền (kho không nhận).
 */
export default async function BaoCaoSanLuongPage({ searchParams }: { searchParams: Promise<{ nam?: string; nguon?: string; xem?: string; q?: string; sx?: string; chieu?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan", "kho"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const homNay = vnDateString();
  const namNay = Number(homNay.slice(0, 4));
  const thangNay = Number(homNay.slice(5, 7));
  const nam = /^\d{4}$/.test(sp.nam ?? "") && Number(sp.nam) >= 2024 && Number(sp.nam) <= namNay ? Number(sp.nam) : namNay;
  const nguon: NguonSanLuong = NGUON.includes(sp.nguon as NguonSanLuong) ? (sp.nguon as NguonSanLuong) : "tat_ca";
  const coTien = user.role !== "kho";

  const bc = await sanLuongTheoThang(project.id, nam, nguon, user);
  const tongSlNam = bc.tongSl.reduce((a, b) => a + b, 0);
  const soThangCo = nam === namNay ? thangNay : 12;
  const iMax = bc.tongSl.slice(0, soThangCo).reduce((m, v, i, a) => (v > a[m] ? i : m), 0);
  const khong = Array<number>(12).fill(0);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={BarChart3}
        title="Sản lượng theo tháng"
        description={`${project.name} · số sản phẩm bán ra từng tháng năm ${nam} (đơn tính doanh thu, trừ huỷ / hoàn; quà tặng 0đ đếm riêng)`}
      />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden">
        <StatTile icon={Boxes} tone="primary" accent label={`Sản lượng năm ${nam}`} count={tongSlNam} sub={coTien ? `doanh thu ${gon(bc.tongTien.reduce((a, b) => a + b, 0))}` : "sản phẩm bán ra"} />
        <StatTile icon={BarChart3} label="Tháng cao nhất" value={tongSlNam ? `Tháng ${iMax + 1}` : "—"} sub={tongSlNam ? `${so(bc.tongSl[iMax])} sản phẩm` : ""} />
        <StatTile
          icon={CalendarRange}
          label={nam === namNay ? `Tháng ${thangNay} (đang chạy)` : "TB / tháng"}
          value={nam === namNay ? so(bc.tongSl[thangNay - 1]) || "0" : so(tongSlNam / 12) || "0"}
          sub={nam === namNay && thangNay > 1 ? `tháng ${thangNay - 1}: ${so(bc.tongSl[thangNay - 2]) || "0"}` : ""}
        />
        <StatTile icon={Gift} label="Quà tặng (0đ)" count={bc.tongTang} sub={`${bc.dong.length} mã có bán trong năm`} />
      </div>

      <BangSanLuong
        projectId={project.id}
        tenJob={project.name}
        nam={nam}
        namNay={namNay}
        thangNay={thangNay}
        nguon={nguon}
        coTien={coTien}
        coShopee={bc.coShopee}
        dong={bc.dong.map((d) => ({ ...d, tien: coTien ? d.tien : khong, tongTien: coTien ? d.tongTien : 0 }))}
        dau={{ sx: docSapXep(sp.sx, sp.chieu), xemTien: coTien && sp.xem === "tien", q: (sp.q ?? "").trim() }}
      />
    </div>
  );
}
