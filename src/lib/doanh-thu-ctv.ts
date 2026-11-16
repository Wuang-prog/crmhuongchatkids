import "server-only";
import { dsDonWeb } from "@/lib/don-web";
import { ghepDonNhanh, phanTienWeb, thongKeDoiTac, type ThongKeDoiTac } from "@/lib/don-web-thuan";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { TRANG_THAI_DON } from "@/lib/bao-cao-tong-the";

// ════════════════════════════════════════════════════════════════════════════
// DOANH THU CTV (10/11/2026 — chủ: "tổng hợp doanh thu đơn về của từng CTV để tính lương… giờ phải vào CRM, giờ web để tìm thông
// tin từng đơn, rất lâu"). Một nguồn cho trang /doanh-thu-ctv và file Excel. Kỳ = ngày khách ĐẶT trên web. Mỗi đơn web CTV tính
// MỘT đơn Nhanh — đơn đầu (ghepDonCtv); doanh thu tính lương = tiền hàng đơn GIAO THÀNH CÔNG (chủ chốt 10/11/2026).
// ════════════════════════════════════════════════════════════════════════════

export type DongCtv = {
  ctv: string;
  luc: string;
  maWeb: string;
  leadId: number;
  hoSoId: number;
  khach: string;
  sdt: string;
  giaTriWeb: number;
  /** Đơn Nhanh được tính (null = chưa lên đơn). */
  /** `tien` = phần hàng web (tính lương CTV); `upsale` = phần sale bán thêm, không tính cho CTV (16/11/2026). */
  don: { id: number; ma: string; trangThai: string; tenTrangThai: string; tien: number; upsale: number; luc: string; ghiTuCrm: boolean } | null;
  tinhLuong: boolean;
};

export async function baoCaoCtv(projectId: number, tu: Date, den: Date): Promise<{ tong: ThongKeDoiTac[]; dong: DongCtv[] }> {
  const ds = await dsDonWeb(projectId, { tu, den });
  // Cùng luật thongKeDoiTac (16/11/2026): ghép mọi đơn web (đơn gộp nhiều đơn web), phần web chia theo tỷ lệ.
  const ghep = ghepDonNhanh(ds);
  const phan = phanTienWeb(ds, ghep);
  const dong: DongCtv[] = [];
  ds.forEach((d, i) => {
    if (!d.maDoiTac || d.loai === "callback" || d.huy) return;
    const n = ghep.get(i);
    dong.push({
      ctv: d.maDoiTac,
      luc: d.luc,
      maWeb: d.ma,
      leadId: d.leadId,
      hoSoId: d.hoSoId,
      khach: d.ten,
      sdt: d.sdt,
      giaTriWeb: d.tong,
      don: n
        ? {
            id: n.id,
            ma: n.ma,
            trangThai: n.trangThai,
            tenTrangThai: tenTrangThaiNhanh(n.maTt) ?? TRANG_THAI_DON[n.trangThai] ?? n.trangThai,
            tien: phan.get(i) ?? 0,
            upsale: n.upsale,
            luc: n.luc,
            ghiTuCrm: n.webLeadId === d.leadId,
          }
        : null,
      tinhLuong: n?.trangThai === "da_giao",
    });
  });
  dong.sort((a, b) => a.ctv.localeCompare(b.ctv) || a.luc.localeCompare(b.luc));
  return { tong: thongKeDoiTac(ds), dong };
}
