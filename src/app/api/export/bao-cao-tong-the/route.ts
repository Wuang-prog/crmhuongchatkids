// XUẤT BÁO CÁO TỔNG THỂ ra Excel (02/10/2026 — chủ: "xuất bảng báo cáo chi tiết theo excel
// (có lọc theo ngày, tháng, năm)"). Một file nhiều sheet, số CÙNG nguồn với trang
// /bao-cao-tong-the (lib/bao-cao-tong-the.ts). Admin / QL / Kế toán, trong job mình.
import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { laChiPhiPr } from "@/lib/tai-chinh";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import { docKy } from "@/lib/ky-loc";
import { baoCaoTongThe, TRANG_THAI_DON } from "@/lib/bao-cao-tong-the";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { nhanLoaiChiPhi } from "@/lib/tai-chinh";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";
import { taoExcelNhieuSheet, type SheetExcel } from "@/lib/xuat-excel";
import { chuoiTiLeCuMoi, donMoiKhach } from "@/lib/khach-moi-cu-thuan";

/** Giới hạn sheet "Đơn hàng" — một năm HCMAB ~ vài nghìn đơn, dư sức. */
const TOI_DA_DON = 30_000;

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "ke_toan");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) return jsonError(403, "not_member_of_project");
    }
    const ky = docKy(sp.get("ky") ?? undefined, sp.get("v") ?? undefined);
    const bc = await baoCaoTongThe(projectId, ky, user);
    // QL (30/10/2026): file xuất cũng chỉ doanh thu + chi phí PR — không giá vốn / vận hành / lợi nhuận.
    const day = xemGiaVon(user.role);

    const donR = await db.execute<{
      ngay: string;
      ma: string | null;
      khach: string | null;
      sdt: string | null;
      nv: string | null;
      status: string;
      tien: string | null;
      cod: string | null;
    }>(sql`
      select to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') as ngay,
             s.nhanh_order_id::text as ma,
             l.name as khach, l.phone as sdt,
             coalesce(u.display_name, nullif(s.raw_response->'info'->>'saleName', '')) as nv,
             s.status::text as status,
             (${tienHangDonSql("s")})::bigint::text as tien,
             s.cod_amount::text as cod
      from shipping_orders s
      left join leads l on l.id = s.lead_id
      left join users u on u.id = s.created_by
      where s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
        and s.created_at >= ${ky.from} and s.created_at <= ${ky.to}
        ${canSeeWholesale(user) ? sql`` : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`}
      order by s.created_at
      limit ${TOI_DA_DON}`);

    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dau = (ten: string) => [`${ten} — ${project.name}`, `Kỳ: ${ky.nhan} · so với ${bc.kyTruoc.nhan} · xuất lúc ${xuatLuc}`];
    const t = bc.taiChinh;
    const tT = bc.taiChinhTruoc;
    const dong = (ten: string, nay: number | null, truoc: number | null, laTien = true) => [
      ten,
      nay,
      truoc,
      nay != null && truoc != null ? thayDoi(nay, truoc) : null,
      laTien ? "₫" : "",
    ];

    const sheets: SheetExcel[] = [
      {
        ten: "Tổng quan",
        tieuDe: dau("BÁO CÁO TỔNG THỂ"),
        header: ["Chỉ số", "Kỳ này", "Kỳ trước", "Thay đổi (%)", "Đơn vị"],
        kieuCot: ["chu", "so", "so", "pt", "chu"],
        rows: [
          dong("Doanh thu (đơn thành công)", bc.doanhThu.doanhThu, bc.doanhThuTruoc.doanhThu),
          dong("Số đơn thành công", bc.doanhThu.soDon, bc.doanhThuTruoc.soDon, false),
          dong("Giá trị trung bình / đơn", bc.doanhThu.giaTriTb, bc.doanhThuTruoc.giaTriTb),
          dong("Tổng đơn lên (gồm huỷ/hoàn)", bc.tongDonLen, null, false),
          dong("Đơn huỷ / hoàn", bc.soDonHuyHoan, null, false),
          ["Tỷ lệ huỷ / hoàn (%)", tiLe(bc.soDonHuyHoan, bc.tongDonLen), null, null, "%"],
          dong("Tiền hàng đơn huỷ / hoàn", bc.tienHuyHoan, null),
          dong("Khách mua — khách mới", bc.khach.moi, null, false),
          dong("Khách mua — khách quay lại", bc.khach.cu, null, false),
          dong("Lead landing mới", bc.lead.landing, bc.leadTruoc.landing, false),
          dong("Lead landing đã mua", bc.lead.daMua, bc.leadTruoc.daMua, false),
          ["Tỷ lệ chốt lead landing (%)", bc.lead.tiLeChot, bc.leadTruoc.tiLeChot, null, "%"],
          dong("Số mới từ hộp thư page", bc.lead.hopThu, bc.leadTruoc.hopThu, false),
          dong("Chi phí PR / quảng cáo", t.chiPhiPr, tT.chiPhiPr),
          ...(day
            ? [
                dong("Chi phí vận hành", t.chiPhiVanHanh, tT.chiPhiVanHanh),
                dong("Tổng chi phí", t.tongChiPhi, tT.tongChiPhi),
                dong(`Giá vốn ước (${bc.giaVonPhanTram ?? "chưa khai"}% doanh thu)`, t.giaVon, tT.giaVon),
                dong(bc.giaVonPhanTram == null ? "Lợi nhuận tạm tính (CHƯA trừ giá vốn)" : "Lợi nhuận tạm tính", t.loiNhuan, tT.loiNhuan),
                ["Biên lợi nhuận (%)", t.bienLoiNhuan, tT.bienLoiNhuan, null, "%"],
              ]
            : []),
          ["Chi phí PR / doanh thu (%)", t.tiLePr, tT.tiLePr, null, "%"],
          [],
          ["NHẬN XÉT"],
          ...bc.nhanXet.map((n) => [n.noiDung]),
          ...t.canhBao.filter((c) => day || !/giá vốn|lợi nhuận/i.test(c)).map((c) => [`⚠ ${c}`]),
        ],
      },
      {
        ten: bc.ky.kieu === "nam" ? "Doanh thu theo tháng" : "Doanh thu theo ngày",
        tieuDe: dau(bc.ky.kieu === "nam" ? "DOANH THU THEO THÁNG" : "DOANH THU THEO NGÀY"),
        header: [bc.ky.kieu === "nam" ? "Tháng" : "Ngày", "Số đơn", "Doanh thu", "Giá trị TB/đơn"],
        kieuCot: ["chu", "so", "tien", "tien"],
        rows: [
          ...bc.theoMoc.map((m) => [m.nhan, m.soDon, m.doanhThu, m.soDon ? Math.round(m.doanhThu / m.soDon) : null]),
          ["TỔNG", bc.doanhThu.soDon, bc.doanhThu.doanhThu, bc.doanhThu.giaTriTb],
        ],
      },
      {
        // 03/12/2026 — doanh thu khách mới / tái mua, tần suất tái mua, tỉ lệ DT cũ / mới.
        ten: "Khách mới - tái mua",
        tieuDe: dau("KHÁCH MỚI / KHÁCH TÁI MUA"),
        header: ["Chỉ số", "Kỳ này", "Kỳ trước", "Thay đổi (%)", "Đơn vị"],
        kieuCot: ["chu", "so", "so", "pt", "chu"],
        rows: (() => {
          const k = bc.khachChiTiet;
          const kT = bc.khachChiTietTruoc;
          const tl = (a: number, b: number) => tiLe(a, b);
          return [
            dong("Khách mới — số khách", k.moi.soKhach, kT.moi.soKhach, false),
            dong("Khách mới — số đơn", k.moi.soDon, kT.moi.soDon, false),
            dong("Khách mới — doanh thu", k.moi.doanhThu, kT.moi.doanhThu),
            dong("Khách tái mua — số khách", k.cu.soKhach, kT.cu.soKhach, false),
            dong("Khách tái mua — số đơn", k.cu.soDon, kT.cu.soDon, false),
            dong("Khách tái mua — doanh thu", k.cu.doanhThu, kT.cu.doanhThu),
            dong("Đơn không rõ SĐT — doanh thu", k.khongRo.doanhThu, kT.khongRo.doanhThu),
            ["Tỷ trọng doanh thu khách tái mua (%)", tl(k.cu.doanhThu, k.cu.doanhThu + k.moi.doanhThu), tl(kT.cu.doanhThu, kT.cu.doanhThu + kT.moi.doanhThu), null, "%"],
            ["Tỉ lệ doanh thu cũ : mới", chuoiTiLeCuMoi(k), chuoiTiLeCuMoi(kT), null, ""],
            ["Tỷ lệ khách tái mua (%)", tl(k.cu.soKhach, k.cu.soKhach + k.moi.soKhach), tl(kT.cu.soKhach, kT.cu.soKhach + kT.moi.soKhach), null, "%"],
            ["Đơn / khách tái mua", donMoiKhach(k.cu)?.toLocaleString("vi-VN") ?? "—", donMoiKhach(kT.cu)?.toLocaleString("vi-VN") ?? "—", null, "đơn"],
            ["Chu kỳ mua lại — trung vị", k.chuKyTrungVi, kT.chuKyTrungVi, null, "ngày"],
            ["Chu kỳ mua lại — trung bình", k.chuKyTrungBinh, kT.chuKyTrungBinh, null, "ngày"],
            dong("Khách mới mua ≥2 đơn trong kỳ", k.moiMuaLaiTrongKy, kT.moiMuaLaiTrongKy, false),
            dong("Khách tái mua lần 2", k.phanBoLanMua.lan2, kT.phanBoLanMua.lan2, false),
            dong("Khách tái mua lần 3", k.phanBoLanMua.lan3, kT.phanBoLanMua.lan3, false),
            dong("Khách tái mua lần 4–5", k.phanBoLanMua.lan4_5, kT.phanBoLanMua.lan4_5, false),
            dong("Khách tái mua từ lần 6", k.phanBoLanMua.lan6, kT.phanBoLanMua.lan6, false),
          ];
        })(),
      },
      {
        ten: "Nhân viên",
        tieuDe: dau("HIỆU QUẢ NHÂN VIÊN"),
        header: [
          "Hạng",
          "Nhân viên",
          "Nhóm",
          "Doanh thu",
          "Tỷ trọng (%)",
          "Số đơn",
          "Giá trị TB/đơn",
          "Tin nhắn nhận / khách giao chăm",
          "Hiệu suất đơn/tin (%)",
          "Số lượng SP bán",
          "Cuộc gọi",
          "Mục tiêu",
          "Đạt mục tiêu (%)",
        ],
        kieuCot: ["so", "chu", "chu", "tien", "pt", "so", "tien", "so", "pt", "so", "so", "tien", "pt"],
        rows: bc.nhanVien.map((n, i) => [
          i + 1,
          n.ten + (n.dangLam ? "" : " (đã nghỉ)"),
          n.nhom === "sale" ? "Sale" : "CSKH",
          n.doanhThu,
          n.tyTrong,
          n.soDon,
          n.giaTriTb,
          n.tinNhan,
          n.hieuSuat,
          n.soLuongSp,
          n.cuocGoi,
          n.mucTieu,
          n.dat,
        ]),
      },
      {
        ten: "Sản phẩm bán chạy",
        tieuDe: dau("SẢN PHẨM — XẾP THEO DOANH THU"),
        header: [
          "Hạng",
          "Mã SP Nhanh",
          "Sản phẩm",
          "SL bán",
          "SL tặng",
          "Doanh thu",
          "Tỷ trọng (%)",
          "Doanh thu kỳ trước",
          "Tăng/giảm (%)",
          "Số đơn",
          "Số khách",
          "Khách quay lại",
          "Đơn huỷ/hoàn",
          "Tồn kho Nhanh (âm = Nhanh đang âm kho)",
        ],
        kieuCot: ["so", "chu", "chu", "so", "so", "tien", "pt", "tien", "pt", "so", "so", "so", "so", "so"],
        rows: bc.sanPham.map((s, i) => [
          i + 1,
          s.nhanhId != null ? String(s.nhanhId) : "",
          s.ten,
          s.soLuong,
          s.soLuongTang,
          s.doanhThu,
          s.tyTrong,
          s.doanhThuKyTruoc,
          thayDoi(s.doanhThu, s.doanhThuKyTruoc),
          s.soDon,
          s.soKhach,
          s.khachCu,
          s.soDonHuy,
          s.ton,
        ]),
      },
      {
        ten: "Hàng bán chậm",
        tieuDe: [...dau("HÀNG CÒN TỒN BÁN CHẬM"), "Sản phẩm đang bán, còn tồn kho, xếp theo số bán trong kỳ ít nhất rồi giá trị tồn lớn nhất."],
        header: ["Mã SP Nhanh", "Mã hàng", "Sản phẩm", "Tồn kho", "Giá bán lẻ", "Giá trị tồn (giá bán)", "SL bán kỳ này", "SL bán kỳ trước"],
        kieuCot: ["chu", "chu", "chu", "so", "tien", "tien", "so", "so"],
        rows: bc.banCham.map((s) => [String(s.nhanhId), s.ma, s.ten, s.ton, s.giaBan, s.giaTriTon, s.slKy, s.slKyTruoc]),
      },
      {
        ten: "Chi phí",
        tieuDe: dau("CHI PHÍ"),
        header: ["Ngày", "Loại", "Nhóm", "Số tiền", "Ghi chú", "Người nhập"],
        kieuCot: ["chu", "chu", "chu", "tien", "chu", "chu"],
        rows: [
          ...bc.chiPhiTheoLoai.filter((c) => day || c.nhom === "pr" || c.nhom === "PR").map((c) => ["TỔNG LOẠI", c.nhan, c.nhom, c.soTien, "", ""]),
          ["TỔNG", "", "", day ? t.tongChiPhi : t.chiPhiPr, "", ""],
          [],
          ...bc.soChiPhi.filter((c) => day || laChiPhiPr(c.loai)).map((c) => [c.ngay, nhanLoaiChiPhi(c.loai), "", c.soTien, c.ghiChu, c.nguoiNhap]),
        ],
      },
      {
        ten: "Trạng thái đơn",
        tieuDe: dau("ĐƠN LÊN TRONG KỲ THEO TRẠNG THÁI"),
        header: ["Trạng thái", "Số đơn", "Tỷ lệ (%)", "Tiền hàng"],
        kieuCot: ["chu", "so", "pt", "tien"],
        rows: bc.trangThai.map((x) => [x.nhan, x.soDon, tiLe(x.soDon, bc.tongDonLen), x.tien]),
      },
      {
        ten: "Đơn hàng",
        tieuDe: [...dau("DANH SÁCH ĐƠN NHANH LÊN TRONG KỲ"), "Cột Tính doanh thu = Có: đơn được cộng vào doanh thu (trừ huỷ / hoàn)."],
        header: ["Ngày lên đơn", "Mã đơn Nhanh", "Khách", "SĐT", "Nhân viên", "Trạng thái", "Tiền hàng", "COD", "Tính doanh thu"],
        kieuCot: ["chu", "chu", "chu", "chu", "chu", "chu", "tien", "tien", "chu"],
        rows: donR.rows.map((d) => [
          d.ngay,
          d.ma,
          d.khach,
          d.sdt,
          d.nv,
          TRANG_THAI_DON[d.status] ?? d.status,
          Number(d.tien ?? 0),
          Number(d.cod ?? 0),
          d.status === "huy" || d.status === "tra_hang" ? "Không" : "Có",
        ]),
      },
    ];

    const buf = await taoExcelNhieuSheet(sheets);
    const ten = `bao-cao-tong-the-${project.slug}-${ky.giaTri}`;
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${ten}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[export bao-cao-tong-the]", e);
    return jsonError(500, "export_failed", "Không tạo được file báo cáo — thử lại sau ít phút.");
  }
}
