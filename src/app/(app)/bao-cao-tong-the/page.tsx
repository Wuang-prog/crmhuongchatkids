import Link from "next/link";
import {
  BadgeDollarSign,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Download,
  Info,
  PackageX,
  Percent,
  PiggyBank,
  Receipt,
  Repeat,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { baoCaoTongThe } from "@/lib/bao-cao-tong-the";
import { thayDoi, tiLe, type NhanXet } from "@/lib/bao-cao-nhan-xet";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { KyLocForm } from "@/components/ky-loc-form";
import { MonthlyRevenueChart } from "@/components/charts-lazy";
import { pct, TheSo, ThanhDat } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";
import { BangNguonDon } from "@/components/bang-nguon-don";
import {
  chuoiTiLeCuMoi,
  doanhThuMoiKhach,
  donMoiKhach,
  tongNhom,
  type KhachMoiCuKy,
  type NhomKhach,
} from "@/lib/khach-moi-cu-thuan";

export const metadata = { title: "Báo cáo tổng thể · Hương Chất Kids - CRM" };

/**
 * BÁO CÁO TỔNG THỂ CHO CHỦ (02/10/2026 — chủ: "làm cho tôi 1 báo cáo tổng thể cho chủ
 * doanh nghiệp có thể đọc được tất cả các chỉ số: doanh thu, chi phí, hiệu quả công việc,
 * sản phẩm bán tốt / bán chậm, ai đang sale hiệu quả"). Lọc ngày / tháng / năm, so với kỳ
 * liền trước, tải Excel đầy đủ. Số liệu: lib/bao-cao-tong-the.ts.
 */
export default async function BaoCaoTongThePage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const bc = await baoCaoTongThe(project.id, ky, user);
  const t = bc.taiChinh;
  const tT = bc.taiChinhTruoc;
  const linkExcel = `/api/export/bao-cao-tong-the?project=${project.id}&ky=${ky.kieu}&v=${encodeURIComponent(ky.giaTri)}`;
  const huy = tiLe(bc.soDonHuyHoan, bc.tongDonLen);
  const tongKhach = bc.khach.moi + bc.khach.cu;
  const spGiam = bc.sanPham
    .filter((s) => s.doanhThuKyTruoc > 0 && (thayDoi(s.doanhThu, s.doanhThuKyTruoc) ?? 0) <= -20)
    .sort((a, b) => b.doanhThuKyTruoc - b.doanhThu - (a.doanhThuKyTruoc - a.doanhThu))
    .slice(0, 8);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={ClipboardList}
        title="Báo cáo tổng thể"
        description={`${project.name} · ${ky.nhan} · so với ${bc.kyTruoc.nhan}`}
        actions={
          <a
            href={linkExcel}
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium pointer-coarse:h-11"
          >
            <Download className="size-4" aria-hidden /> Tải Excel chi tiết
          </a>
        }
      />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      {/* NHẬN XÉT — đọc 30 giây là nắm tình hình. */}
      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Tóm tắt cho chủ</h2>
        <ul className="space-y-1.5 text-sm">
          {bc.nhanXet.map((n, i) => (
            <DongNhanXet key={i} n={n} />
          ))}
          {t.canhBao.filter((c) => xemGiaVon(user.role) || !/giá vốn|lợi nhuận/i.test(c)).map((c) => (
            <DongNhanXet key={c} n={{ muc: "chu_y", noiDung: c }} />
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TheSo
          Icon={BadgeDollarSign}
          nhan="Doanh thu"
          giaTri={formatMoneyCompact(bc.doanhThu.doanhThu)}
          phu={<SoSanh nay={bc.doanhThu.doanhThu} truoc={bc.doanhThuTruoc.doanhThu} />}
        />
        <TheSo
          Icon={ShoppingBag}
          nhan="Đơn thành công"
          giaTri={bc.doanhThu.soDon.toLocaleString("vi-VN")}
          phu={
            <>
              TB {formatMoneyCompact(bc.doanhThu.giaTriTb)}/đơn · <SoSanh nay={bc.doanhThu.soDon} truoc={bc.doanhThuTruoc.soDon} />
            </>
          }
        />
        {/* QL (30/10/2026): không xem lợi nhuận (suy ra giá vốn) → thẻ chi phí PR. */}
        {!xemGiaVon(user.role) ? (
          <TheSo Icon={PiggyBank} nhan="Chi phí PR / quảng cáo" giaTri={formatMoneyCompact(t.chiPhiPr)} phu={<SoSanh nay={t.chiPhiPr} truoc={tT.chiPhiPr} />} />
        ) : (
        <TheSo
          Icon={PiggyBank}
          nhan="Lợi nhuận tạm tính"
          giaTri={bc.giaVonPhanTram == null ? "—" : formatMoneyCompact(t.loiNhuan)}
          mau={bc.giaVonPhanTram == null ? undefined : t.loiNhuan < 0 ? "text-rose-600" : "text-emerald-600"}
          phu={
            bc.giaVonPhanTram == null ? (
              <Link href="/chi-phi" className="underline">
                Khai % giá vốn để tính
              </Link>
            ) : (
              `Biên ${pct(t.bienLoiNhuan)} · chi phí ${formatMoneyCompact(t.tongChiPhi)}`
            )
          }
        />
        )}
        <TheSo
          Icon={Percent}
          nhan="Huỷ / hoàn"
          giaTri={pct(huy)}
          mau={huy != null && huy >= 15 ? "text-rose-600" : undefined}
          phu={`${bc.soDonHuyHoan}/${bc.tongDonLen} đơn · ${formatMoneyCompact(bc.tienHuyHoan)}`}
        />
        <TheSo
          Icon={UserPlus}
          nhan="Khách mua"
          giaTri={tongKhach.toLocaleString("vi-VN")}
          phu={`${bc.khach.moi} mới · ${bc.khach.cu} quay lại (${pct(tiLe(bc.khach.cu, tongKhach))})`}
        />
        <TheSo
          Icon={UsersRound}
          nhan="Lead landing mới"
          giaTri={bc.lead.landing.toLocaleString("vi-VN")}
          phu={`Đã mua ${bc.lead.daMua} · chốt ${pct(bc.lead.tiLeChot)} · hộp thư +${bc.lead.hopThu}`}
        />
        <TheSo
          Icon={Receipt}
          nhan="Chi phí PR / quảng cáo"
          giaTri={formatMoneyCompact(t.chiPhiPr)}
          phu={`${pct(t.tiLePr)} doanh thu`}
        />
        <TheSo
          Icon={PackageX}
          nhan="Hàng tồn không bán được"
          giaTri={String(bc.banCham.filter((b) => b.slKy === 0).length)}
          phu={`giá trị tồn ${formatMoneyCompact(bc.banCham.filter((b) => b.slKy === 0).reduce((s, b) => s + b.giaTriTon, 0))}`}
        />
      </div>

      {/* TÁCH NGUỒN DOANH THU (05/10/2026): Shopee là nguồn riêng — số "Doanh thu" ở trên vẫn
          chỉ là đơn CRM/Nhanh. Chi tiết ở /doanh-thu-shopee. */}
      {bc.san && (
        <Bang
          tieuDe="Doanh thu theo nguồn"
          ghiChu="Shopee kéo từ Nhanh (đơn không có SĐT khách nên không tính vào doanh thu sale/CSKH). Cùng luật: tiền hàng đơn lên trong kỳ, trừ huỷ/hoàn."
          cot={["Nguồn", "Số đơn", "Kỳ này", "Kỳ trước", "±"]}
          canPhai={[1, 2, 3, 4]}
          dong={[
            ["Đơn CRM / Nhanh", bc.doanhThu.soDon.toLocaleString("vi-VN"), formatMoney(bc.doanhThu.doanhThu), formatMoney(bc.doanhThuTruoc.doanhThu), <SoSanh key="n1" nay={bc.doanhThu.doanhThu} truoc={bc.doanhThuTruoc.doanhThu} />],
            [
              <Link key="s0" href={`/doanh-thu-shopee?ky=${ky.kieu}&v=${encodeURIComponent(ky.giaTri)}`} className="font-medium text-orange-600 underline-offset-2 hover:underline dark:text-orange-400">
                Shopee
              </Link>,
              bc.san.nay.soDon.toLocaleString("vi-VN"),
              formatMoney(bc.san.nay.doanhThu),
              formatMoney(bc.san.truoc.doanhThu),
              <SoSanh key="n2" nay={bc.san.nay.doanhThu} truoc={bc.san.truoc.doanhThu} />,
            ],
            [
              <b key="t0">Tổng</b>,
              <b key="t1">{(bc.doanhThu.soDon + bc.san.nay.soDon).toLocaleString("vi-VN")}</b>,
              <b key="t2">{formatMoney(bc.doanhThu.doanhThu + bc.san.nay.doanhThu)}</b>,
              formatMoney(bc.doanhThuTruoc.doanhThu + bc.san.truoc.doanhThu),
              <SoSanh key="n3" nay={bc.doanhThu.doanhThu + bc.san.nay.doanhThu} truoc={bc.doanhThuTruoc.doanhThu + bc.san.truoc.doanhThu} />,
            ],
          ]}
        />
      )}

      {/* 14/10/2026 — chủ: "chia rõ tất cả nguồn đơn ra, chia doanh thu" (lib/doanh-thu-nguon.ts). */}
      <BangNguonDon projectId={project.id} ky={ky} kyTruoc={bc.kyTruoc} nhanKy={ky.nhan} nhanKyTruoc={bc.kyTruoc.nhan} user={user} san={bc.san} />

      {/* 03/12/2026 — chủ: doanh thu khách mới / khách tái mua, tần suất tái mua, tỉ lệ DT cũ / mới. */}
      <KhachMoiCu k={bc.khachChiTiet} kT={bc.khachChiTietTruoc} nhanKyTruoc={bc.kyTruoc.nhan} />

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Doanh thu theo {ky.kieu === "nam" ? "tháng" : "ngày"}</h2>
        <MonthlyRevenueChart
          data={bc.theoMoc.map((m) => ({ label: ky.kieu === "nam" ? `T${Number(m.khoa.slice(5))}` : m.nhan.slice(0, 5), revenue: m.doanhThu }))}
        />
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <Bang
          tieuDe="Tài chính"
          ghiChu={xemGiaVon(user.role) ? `Giá vốn ước theo ${bc.giaVonPhanTram ?? "—"}% doanh thu (khai ở Marketing · chi phí).` : "Doanh thu và chi phí PR."}
          cot={["Khoản", "Kỳ này", "Kỳ trước", "±"]}
          canPhai={[1, 2, 3]}
          dong={!xemGiaVon(user.role) ? [
            ["Doanh thu", formatMoney(t.doanhThu), formatMoney(tT.doanhThu), <SoSanh key="a" nay={t.doanhThu} truoc={tT.doanhThu} />],
            ["Chi phí PR / quảng cáo", formatMoney(t.chiPhiPr), formatMoney(tT.chiPhiPr), <SoSanh key="b" nay={t.chiPhiPr} truoc={tT.chiPhiPr} nguoc />],
          ] : [
            ["Doanh thu", formatMoney(t.doanhThu), formatMoney(tT.doanhThu), <SoSanh key="a" nay={t.doanhThu} truoc={tT.doanhThu} />],
            ["Giá vốn ước", formatMoney(t.giaVon), formatMoney(tT.giaVon), ""],
            ["Chi phí PR / quảng cáo", formatMoney(t.chiPhiPr), formatMoney(tT.chiPhiPr), <SoSanh key="b" nay={t.chiPhiPr} truoc={tT.chiPhiPr} nguoc />],
            ["Chi phí vận hành", formatMoney(t.chiPhiVanHanh), formatMoney(tT.chiPhiVanHanh), <SoSanh key="c" nay={t.chiPhiVanHanh} truoc={tT.chiPhiVanHanh} nguoc />],
            [<b key="d">Lợi nhuận tạm tính{bc.giaVonPhanTram == null ? " (chưa trừ giá vốn)" : ""}</b>, <b key="e">{formatMoney(t.loiNhuan)}</b>, formatMoney(tT.loiNhuan), <SoSanh key="f" nay={t.loiNhuan} truoc={tT.loiNhuan} />],
          ]}
        />
        <Bang
          tieuDe="Đơn lên theo trạng thái"
          cot={["Trạng thái", "Số đơn", "Tỷ lệ", "Tiền hàng"]}
          canPhai={[1, 2, 3]}
          dong={bc.trangThai.map((x) => [x.nhan, x.soDon.toLocaleString("vi-VN"), pct(tiLe(x.soDon, bc.tongDonLen)), formatMoney(x.tien)])}
          rong="Chưa có đơn trong kỳ."
        />
      </div>

      <Bang
        tieuDe="Hiệu quả nhân viên — ai đang bán tốt"
        ghiChu="Hiệu suất = số đơn / tin nhắn nhận (Sale) hoặc khách được giao chăm (CSKH). Cuộc gọi = lượt gọi ghi trên CRM."
        cot={["#", "Nhân viên", "Doanh thu", "Tỷ trọng", "Đơn", "TB/đơn", "Tin nhắn / khách", "Hiệu suất", "SL SP", "Cuộc gọi", "Mục tiêu"]}
        canPhai={[2, 3, 4, 5, 6, 7, 8, 9]}
        dong={bc.nhanVien.map((n, i) => [
          i + 1,
          <span key="t">
            {n.ten}
            <span className="text-muted-foreground ml-1 text-xs">{n.nhom === "sale" ? "Sale" : "CSKH"}{n.dangLam ? "" : " · nghỉ"}</span>
          </span>,
          formatMoney(n.doanhThu),
          pct(n.tyTrong),
          n.soDon,
          formatMoneyCompact(n.giaTriTb),
          n.tinNhan,
          pct(n.hieuSuat),
          n.soLuongSp,
          n.cuocGoi,
          n.dat == null ? (
            "—"
          ) : (
            <div key="m" className="flex min-w-24 items-center gap-1.5">
              <ThanhDat dat={n.dat} className="h-1.5" />
              <span className="text-xs tabular-nums">{pct(n.dat)}</span>
            </div>
          ),
        ])}
        rong="Chưa có nhân sự bán hàng — thêm ở tab Sale & CSKH."
      />

      <Bang
        tieuDe="Sản phẩm bán chạy"
        ghiChu={`Top 15 theo doanh thu — đủ ${bc.sanPham.length} sản phẩm trong file Excel.`}
        cot={["#", "Sản phẩm", "SL bán", "Doanh thu", "Tỷ trọng", "So kỳ trước", "Khách", "Quay lại", "Huỷ/hoàn", "Tồn Nhanh"]}
        canPhai={[2, 3, 4, 5, 6, 7, 8, 9]}
        dong={bc.sanPham.slice(0, 15).map((s, i) => [
          i + 1,
          s.ten,
          s.soLuong.toLocaleString("vi-VN"),
          formatMoney(s.doanhThu),
          pct(s.tyTrong),
          <SoSanh key="s" nay={s.doanhThu} truoc={s.doanhThuKyTruoc} />,
          s.soKhach,
          s.khachCu,
          s.soDonHuy,
          s.ton == null ? "—" : s.ton < 0 ? <span key="ton" className="text-rose-600" title="Nhanh đang âm kho — kiểm tra nhập kho">{s.ton}</span> : s.ton,
        ])}
        rong="Chưa có đơn trong kỳ."
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Bang
          tieuDe="Sản phẩm đang giảm mạnh"
          ghiChu={`Doanh thu giảm từ 20% so với ${bc.kyTruoc.nhan}.`}
          cot={["Sản phẩm", "Kỳ này", "Kỳ trước", "±"]}
          canPhai={[1, 2, 3]}
          dong={spGiam.map((s) => [s.ten, formatMoneyCompact(s.doanhThu), formatMoneyCompact(s.doanhThuKyTruoc), <SoSanh key="g" nay={s.doanhThu} truoc={s.doanhThuKyTruoc} />])}
          rong="Không có sản phẩm nào giảm mạnh."
        />
        <Bang
          tieuDe="Hàng còn tồn bán chậm"
          ghiChu="Đang bán, còn tồn, bán ít nhất trong kỳ — hàng nằm im nhiều tiền lên đầu."
          cot={["Sản phẩm", "Tồn", "Giá trị tồn", "Bán kỳ này", "Kỳ trước"]}
          canPhai={[1, 2, 3, 4]}
          dong={bc.banCham.slice(0, 15).map((s) => [s.ten, s.ton.toLocaleString("vi-VN"), formatMoneyCompact(s.giaTriTon), s.slKy, s.slKyTruoc])}
          rong="Chưa có dữ liệu tồn kho (danh mục Nhanh chưa đồng bộ cho job này)."
        />
      </div>

      <p className="text-muted-foreground text-xs">
        Doanh thu = tiền hàng đơn Nhanh lên trong kỳ, trừ huỷ / hoàn (cùng cách tính với Dashboard và Sale & CSKH). Chi phí lấy từ{" "}
        <Link href="/chi-phi" className="underline">
          Marketing · chi phí
        </Link>
        .
      </p>
    </div>
  );
}

function KhachMoiCu({ k, kT, nhanKyTruoc }: { k: KhachMoiCuKy; kT: KhachMoiCuKy; nhanKyTruoc: string }) {
  const tong = tongNhom(k.moi, k.cu, k.khongRo);
  const tongT = tongNhom(kT.moi, kT.cu, kT.khongRo);
  const dongNhom = (ten: React.ReactNode, n: NhomKhach, nT: NhomKhach, dam = false) => {
    const o = (x: React.ReactNode) => (dam ? <b>{x}</b> : x);
    return [
      o(ten),
      o(n.soKhach ? n.soKhach.toLocaleString("vi-VN") : "—"),
      o(n.soDon.toLocaleString("vi-VN")),
      donMoiKhach(n)?.toLocaleString("vi-VN") ?? "—",
      o(formatMoney(n.doanhThu)),
      pct(tiLe(n.doanhThu, tong.doanhThu)),
      formatMoneyCompact(doanhThuMoiKhach(n)),
      formatMoney(nT.doanhThu),
      <SoSanh key="ss" nay={n.doanhThu} truoc={nT.doanhThu} />,
    ];
  };
  const tongKhach = k.moi.soKhach + k.cu.soKhach;
  const tongKhachT = kT.moi.soKhach + kT.cu.soKhach;
  const tlQuayLai = tiLe(k.cu.soKhach, tongKhach);
  const tlQuayLaiT = tiLe(kT.cu.soKhach, tongKhachT);
  const phanCu = tiLe(k.cu.doanhThu, k.cu.doanhThu + k.moi.doanhThu);
  const pb = k.phanBoLanMua;
  return (
    <>
      <Bang
        tieuDe="Doanh thu khách mới / khách tái mua"
        ghiChu="Khách mới = SĐT chưa có đơn nào (trừ huỷ/hoàn) trước kỳ; khách tái mua = đã từng mua trước kỳ. Mới + tái mua + không rõ SĐT = doanh thu báo cáo."
        cot={["Nhóm", "Số khách", "Số đơn", "Đơn/khách", "Doanh thu", "Tỷ trọng", "DT/khách", "Kỳ trước", "±"]}
        canPhai={[1, 2, 3, 4, 5, 6, 7, 8]}
        dong={[
          dongNhom("Khách mới", k.moi, kT.moi),
          dongNhom("Khách tái mua (cũ)", k.cu, kT.cu),
          ...(k.khongRo.soDon > 0 || kT.khongRo.soDon > 0 ? [dongNhom("Đơn không rõ SĐT", k.khongRo, kT.khongRo)] : []),
          dongNhom("Tổng", { ...tong, soKhach: tongKhach }, { ...tongT, soKhach: tongKhachT }, true),
        ]}
      />
      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">Tần suất tái mua · tỉ lệ doanh thu khách cũ / khách mới</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <TheSo
            Icon={Repeat}
            nhan="Doanh thu cũ : mới"
            giaTri={chuoiTiLeCuMoi(k)}
            phu={
              <>
                Cũ {pct(phanCu)} · mới {pct(phanCu == null ? null : 100 - phanCu)} · {nhanKyTruoc}: {chuoiTiLeCuMoi(kT)}
              </>
            }
          />
          <TheSo
            Icon={UsersRound}
            nhan="Tỷ lệ khách tái mua"
            giaTri={pct(tlQuayLai)}
            phu={`${k.cu.soKhach.toLocaleString("vi-VN")}/${tongKhach.toLocaleString("vi-VN")} khách · kỳ trước ${pct(tlQuayLaiT)}`}
          />
          <TheSo
            Icon={CalendarClock}
            nhan="Chu kỳ mua lại"
            giaTri={k.chuKyTrungVi == null ? "—" : `${k.chuKyTrungVi} ngày`}
            phu={`Trung vị từ đơn trước tới đơn này · TB ${k.chuKyTrungBinh ?? "—"} ngày · kỳ trước ${kT.chuKyTrungVi ?? "—"} ngày`}
          />
          <TheSo
            Icon={ShoppingBag}
            nhan="Đơn / khách tái mua"
            giaTri={donMoiKhach(k.cu)?.toLocaleString("vi-VN") ?? "—"}
            phu={`Khách mới mua ≥2 đơn trong kỳ: ${k.moiMuaLaiTrongKy.toLocaleString("vi-VN")}`}
          />
        </div>
        {phanCu != null && (
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={`Doanh thu khách cũ ${pct(phanCu)}`}>
            <div className="bg-primary" style={{ width: `${phanCu}%` }} />
            <div className="bg-emerald-500" style={{ width: `${100 - phanCu}%` }} />
          </div>
        )}
        {k.cu.soKhach > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Khách tái mua theo số lần đã mua (tính tới hết kỳ)</th>
                  {["Lần 2", "Lần 3", "Lần 4–5", "Từ lần 6"].map((c) => (
                    <th key={c} className="px-3 py-1.5 text-right font-medium whitespace-nowrap">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr className="border-b">
                  <td className="py-1.5 pr-3">Số khách</td>
                  {[pb.lan2, pb.lan3, pb.lan4_5, pb.lan6].map((v, i) => (
                    <td key={i} className="px-3 py-1.5 text-right">
                      {v.toLocaleString("vi-VN")}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="text-muted-foreground py-1.5 pr-3">Tỷ lệ</td>
                  {[pb.lan2, pb.lan3, pb.lan4_5, pb.lan6].map((v, i) => (
                    <td key={i} className="text-muted-foreground px-3 py-1.5 text-right">
                      {pct(tiLe(v, k.cu.soKhach))}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function DongNhanXet({ n }: { n: NhanXet }) {
  const [Icon, mau] =
    n.muc === "tot"
      ? [CircleCheck, "text-emerald-600"]
      : n.muc === "xau"
        ? [TrendingDown, "text-rose-600"]
        : n.muc === "chu_y"
          ? [CircleAlert, "text-amber-600"]
          : [Info, "text-sky-600"];
  return (
    <li className="flex gap-2">
      <Icon className={cn("mt-0.5 size-4 shrink-0", mau)} aria-hidden />
      <span>{n.noiDung}</span>
    </li>
  );
}

/** "+12,5%" xanh / "−8%" đỏ so với kỳ trước. `nguoc` = tăng là xấu (chi phí). */
function SoSanh({ nay, truoc, nguoc = false }: { nay: number; truoc: number; nguoc?: boolean }) {
  const td = thayDoi(nay, truoc);
  if (td == null) return <span className="text-muted-foreground">—</span>;
  const tot = nguoc ? td <= 0 : td >= 0;
  const Icon = td >= 0 ? TrendingUp : TrendingDown;
  return (
    <span className={cn("inline-flex items-center gap-0.5 tabular-nums", tot ? "text-emerald-600" : "text-rose-600")}>
      <Icon className="size-3.5" aria-hidden />
      {td > 0 ? "+" : ""}
      {pct(td)}
    </span>
  );
}

function Bang({
  tieuDe,
  ghiChu,
  cot,
  dong,
  canPhai = [],
  rong = "Không có dữ liệu.",
}: {
  tieuDe: string;
  ghiChu?: string;
  cot: string[];
  dong: React.ReactNode[][];
  canPhai?: number[];
  rong?: string;
}) {
  return (
    <section className="hc-panel overflow-hidden">
      <div className="border-b px-3 py-2">
        <h2 className="font-heading text-sm">{tieuDe}</h2>
        {ghiChu && <p className="text-muted-foreground text-xs">{ghiChu}</p>}
      </div>
      {dong.length === 0 ? (
        <p className="text-muted-foreground px-3 py-4 text-sm">{rong}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                {cot.map((c, i) => (
                  <th key={c} className={cn("px-3 py-2 font-medium whitespace-nowrap", canPhai.includes(i) && "text-right")}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dong.map((d, j) => (
                <tr key={j} className="border-b last:border-0">
                  {d.map((o, i) => (
                    <td key={i} className={cn("px-3 py-1.5", canPhai.includes(i) ? "text-right whitespace-nowrap tabular-nums" : i === 1 ? "min-w-40" : "")}>
                      {o}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
