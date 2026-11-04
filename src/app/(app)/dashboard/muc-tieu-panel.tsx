import Link from "next/link";
import { CalendarRange, Crown, Target, TrendingUp, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserAvatar } from "@/components/user-avatar";
import { formatDateTime, formatMoney, formatMoneyCompact } from "@/lib/format";
import { nhanThang } from "@/lib/muc-tieu";
import { HIEU_QUA_MESS_TOI_THIEU, type TongKetThang } from "@/lib/muc-tieu-thang";
import { cn } from "@/lib/utils";
import { MucTieuDialog } from "./muc-tieu-dialog";
import { ThangPicker } from "./thang-picker";

/**
 * KHỐI "MỤC TIÊU THÁNG" trên dashboard (chủ yêu cầu 18/09/2026, 7 mục):
 *  1. doanh thu tháng (chọn được tháng)  2. mục tiêu  3. % đạt
 *  4. cần/ngày (mục tiêu ÷ số ngày) + còn lại/ngày để về đích
 *  5. sale doanh số cao nhất  6. sale hiệu quả nhất
 *  7. bảng từng sale: STT · tên · mess nhận · đơn · % · doanh số
 */
export function MucTieuPanel({
  projectId,
  thang,
  danhSachThang,
  tk,
  coQuyenDat,
}: {
  projectId: number;
  thang: string;
  danhSachThang: string[];
  tk: TongKetThang;
  coQuyenDat: boolean;
}) {
  const td = tk.tienDo;
  const pct = td.phanTram;
  const mauPct =
    pct === null
      ? "var(--muted-foreground)"
      : pct >= 100
        ? "var(--status-chot)"
        : pct >= 70
          ? "var(--primary)"
          : pct >= 40
            ? "var(--accent-warm)"
            : "var(--status-bo)";
  const tongMess = tk.sale.reduce((s, r) => s + r.messNhan, 0);
  const tongDon = tk.sale.reduce((s, r) => s + r.soDon, 0);
  const tongDoanhSo = tk.sale.reduce((s, r) => s + r.doanhSo, 0);

  return (
    // `shrink-0`: dashboard là cột flex có max-h + overflow-y-auto; Card gốc có
    // overflow-hidden nên min-height = 0 → flex ÉP khối này dẹp còn một dải mỏng khi trang
    // dài hơn màn hình (các khối khác thoát vì nằm trong div grid). Đã dính 18/09/2026.
    <Card className="hc-panel shrink-0">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="font-heading flex items-center gap-2 text-base">
          <Target className="text-primary size-5" aria-hidden />
          Mục tiêu tháng {nhanThang(thang)}
          {!td.laThangHienTai && (
            <span className="text-muted-foreground text-xs font-normal">· tra cứu</span>
          )}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-1.5">
          <ThangPicker thang={thang} danhSach={danhSachThang} />
          {coQuyenDat && (
            <MucTieuDialog
              projectId={projectId}
              thang={thang}
              nhanThang={nhanThang(thang)}
              hienTai={td.mucTieu}
            />
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* 4 số chính */}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <O
            nhan={tk.san.n > 0 ? "Doanh số tháng (gồm Shopee)" : "Doanh số tháng"}
            gia={formatMoneyCompact(td.daDat)}
            phu={`${formatMoney(td.daDat)} · ${tk.donNhanh.n} đơn Nhanh${tk.san.n > 0 ? ` + ${tk.san.n} Shopee` : ""}`}
            mau="var(--status-chot)"
          />
          <O
            nhan="Mục tiêu"
            gia={td.mucTieu ? formatMoneyCompact(td.mucTieu) : "Chưa đặt"}
            phu={
              td.mucTieu
                ? `${formatMoney(td.mucTieu)}${tk.mucTieuDatBoi ? ` · ${tk.mucTieuDatBoi.ten ?? "?"} đặt ${formatDateTime(tk.mucTieuDatBoi.luc)}` : ""}`
                : coQuyenDat
                  ? "Bấm 'Đặt mục tiêu' để theo dõi % đạt"
                  : "QL chưa đặt mục tiêu tháng này"
            }
            mau="var(--primary)"
          />
          <div
            className="rounded-xl px-3 py-2.5"
            style={{
              backgroundImage: `linear-gradient(180deg, color-mix(in oklab, ${mauPct} 6%, var(--card)), var(--card) 60%)`,
              boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${mauPct} 20%, transparent)`,
            }}
          >
            <p className="text-muted-foreground text-xs font-bold">Đạt so với mục tiêu</p>
            <p
              className="font-heading mt-1 text-[1.55rem] leading-none font-black tabular-nums"
              style={{ color: mauPct }}
            >
              {pct === null ? "—" : `${pct.toLocaleString("vi-VN")}%`}
            </p>
            {/* Thanh tiến độ: vạch mờ = mốc thời gian đã trôi (nhịp đều), để thấy đang
                nhanh hay chậm so với lịch. */}
            <div className="bg-muted relative mt-2 h-2 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full transition-[width]"
                style={{ width: `${Math.min(100, pct ?? 0)}%`, background: mauPct }}
              />
              {td.mucTieu && td.soNgayThang > 0 && (
                <span
                  aria-hidden
                  className="bg-foreground/50 absolute top-0 h-full w-px"
                  style={{ left: `${(td.ngayDaQua / td.soNgayThang) * 100}%` }}
                  title="Mốc thời gian đã trôi"
                />
              )}
            </div>
            <p className="text-muted-foreground mt-1 text-[11px] tabular-nums">
              {td.mucTieu
                ? td.laThangHienTai
                  ? `Ngày ${td.ngayDaQua}/${td.soNgayThang} · lịch ${Math.round((td.ngayDaQua / td.soNgayThang) * 100)}% · ${
                      pct !== null && pct >= (td.ngayDaQua / td.soNgayThang) * 100
                        ? "đang nhanh hơn lịch"
                        : "đang chậm hơn lịch"
                    }`
                  : `Cả tháng ${td.soNgayThang} ngày`
                : "Cần mục tiêu để tính %"}
            </p>
          </div>
          <O
            nhan={td.laThangHienTai ? "Cần đạt mỗi ngày" : "Nhịp mỗi ngày"}
            gia={
              td.mucTieu
                ? formatMoneyCompact(td.laThangHienTai ? (td.conLaiMoiNgay ?? 0) : (td.canMoiNgay ?? 0))
                : "—"
            }
            phu={
              td.mucTieu
                ? td.laThangHienTai
                  ? td.conLaiMoiNgay === 0
                    ? `Đã đủ mục tiêu · nhịp kế hoạch ${formatMoneyCompact(td.canMoiNgay ?? 0)}/ngày`
                    : `còn ${td.ngayConLai} ngày · kế hoạch ${formatMoneyCompact(td.canMoiNgay ?? 0)}/ngày · thực tế ${formatMoneyCompact(td.thucTeMoiNgay)}/ngày`
                  : `kế hoạch ${formatMoneyCompact(td.canMoiNgay ?? 0)}/ngày · thực tế ${formatMoneyCompact(td.thucTeMoiNgay)}/ngày`
                : "Mục tiêu ÷ số ngày trong tháng"
            }
            mau="var(--accent-warm)"
            Icon={CalendarRange}
          />
        </div>

        {/* Hai sale nổi bật */}
        <div className="grid gap-2 md:grid-cols-2">
          <NoiBat
            Icon={Crown}
            mau="var(--accent-warm)"
            nhan="Sale doanh số cao nhất"
            s={tk.saleDoanhSoCaoNhat}
            gia={(s) => formatMoney(s.doanhSo)}
            phu={(s) => `${s.soDon} đơn · ${s.messNhan} mess nhận`}
          />
          <NoiBat
            Icon={Zap}
            mau="var(--status-chot)"
            nhan="Sale hiệu quả nhất"
            s={tk.saleHieuQuaNhat}
            gia={(s) => `${(s.hieuSuat ?? 0).toLocaleString("vi-VN")}% đơn/mess`}
            phu={(s) => `${s.soDon} đơn / ${s.messNhan} mess · ${formatMoneyCompact(s.doanhSo)}`}
            trong={`cần ≥${HIEU_QUA_MESS_TOI_THIEU} mess nhận trong tháng`}
          />
        </div>

        {/* Bảng từng sale */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="text-left">
                <th className="py-1.5 pr-2 font-medium">#</th>
                <th className="py-1.5 pr-2 font-medium">Sale</th>
                <th
                  className="py-1.5 pr-2 text-right font-medium"
                  title="Sale: hội thoại mang thẻ tên có tin khách trong tháng · CSKH: khách được giao chăm trong tháng"
                >
                  Mess nhận
                </th>
                <th className="py-1.5 pr-2 text-right font-medium" title="Đơn Nhanh lên trong tháng, trừ huỷ/hoàn">
                  Đơn
                </th>
                <th className="py-1.5 pr-2 text-right font-medium">% đơn/mess</th>
                <th className="py-1.5 text-right font-medium">Doanh số</th>
              </tr>
            </thead>
            <tbody className="divide-border/60 divide-y">
              {tk.sale.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-muted-foreground py-4 text-center text-xs">
                    Chưa ai nhận khách hay chốt đơn trong tháng này.
                  </td>
                </tr>
              )}
              {tk.sale.map((s, i) => (
                <tr key={s.id} className="align-middle">
                  <td className="text-muted-foreground py-1.5 pr-2 tabular-nums">{i + 1}</td>
                  <td className="py-1.5 pr-2">
                    <span className="flex items-center gap-2">
                      <UserAvatar name={s.name} className="size-7 text-[10px]" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{s.name}</span>
                        <span className="text-muted-foreground block text-[10px] uppercase">
                          {s.nhom === "sale" ? "Sale" : "CSKH"}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{s.messNhan}</td>
                  <td className="py-1.5 pr-2 text-right font-medium tabular-nums">{s.soDon}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {s.hieuSuat === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-xs font-semibold",
                          s.hieuSuat >= 20
                            ? "bg-status-chot/12 text-status-chot"
                            : s.hieuSuat >= 10
                              ? "bg-primary/12 text-primary"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {s.hieuSuat.toLocaleString("vi-VN")}%
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">
                    {formatMoney(s.doanhSo)}
                  </td>
                </tr>
              ))}
            </tbody>
            {tk.sale.length > 0 && (
              <tfoot className="border-border border-t text-xs font-semibold">
                <tr>
                  <td className="py-1.5 pr-2" colSpan={2}>
                    Tổng {tk.sale.length} người
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tongMess}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tongDon}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {tongMess > 0 ? `${(Math.round((tongDon / tongMess) * 1000) / 10).toLocaleString("vi-VN")}%` : "—"}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{formatMoney(tongDoanhSo)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="text-muted-foreground text-[11px]">
          Doanh số tháng = tiền hàng mọi đơn Nhanh lên trong tháng (sau chiết khấu, không gồm
          phí ship), trừ đơn huỷ/hoàn — cùng cách tính với{" "}
          <Link href="/sale" className="text-primary hover:underline">
            Sale &amp; CSKH
          </Link>
          .
          {tk.san.n > 0 && (
            <>
              {" "}
              Cộng thêm {tk.san.n} đơn Shopee ({formatMoney(tk.san.rev)}) — đơn sàn không gắn cho sale nên không có trong bảng trên.
            </>
          )}
          {tk.chuaGan.n > 0 && (
            <>
              {" "}
              {tk.chuaGan.n} đơn ({formatMoney(tk.chuaGan.rev)}) chưa gán cho ai vẫn tính vào tổng
              — gán ở mục &quot;Chưa nối&quot; trang Sale &amp; CSKH.
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}

function O({
  nhan,
  gia,
  phu,
  mau,
  Icon = TrendingUp,
}: {
  nhan: string;
  gia: string;
  phu: string;
  mau: string;
  Icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div
      className="rounded-xl px-3 py-2.5"
      style={{
        backgroundImage: `linear-gradient(180deg, color-mix(in oklab, ${mau} 6%, var(--card)), var(--card) 60%)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${mau} 20%, transparent)`,
      }}
    >
      <p className="text-muted-foreground flex items-center justify-between gap-2 text-xs font-bold">
        {nhan}
        <Icon className="size-3.5 opacity-70" />
      </p>
      <p
        className="font-heading mt-1 text-[1.55rem] leading-none font-black tabular-nums [overflow-wrap:anywhere]"
        style={{ color: mau }}
      >
        {gia}
      </p>
      <p className="text-muted-foreground mt-1 line-clamp-2 text-[11px] leading-snug tabular-nums">
        {phu}
      </p>
    </div>
  );
}

function NoiBat({
  Icon,
  mau,
  nhan,
  s,
  gia,
  phu,
  trong,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  mau: string;
  nhan: string;
  s: TongKetThang["sale"][number] | null;
  gia: (s: TongKetThang["sale"][number]) => string;
  phu: (s: TongKetThang["sale"][number]) => string;
  trong?: string;
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-xl px-3 py-2.5"
      style={{
        backgroundImage: `linear-gradient(180deg, color-mix(in oklab, ${mau} 7%, var(--card)), var(--card) 60%)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${mau} 22%, transparent)`,
      }}
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: `color-mix(in oklab, ${mau} 14%, transparent)`, color: mau }}
      >
        <Icon className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground text-[11px] font-bold uppercase">{nhan}</p>
        {s ? (
          <>
            <p className="flex items-center gap-2 font-semibold">
              <UserAvatar name={s.name} className="size-6 text-[10px]" />
              <span className="truncate">{s.name}</span>
              <span className="ml-auto shrink-0 tabular-nums" style={{ color: mau }}>
                {gia(s)}
              </span>
            </p>
            <p className="text-muted-foreground text-xs tabular-nums">{phu(s)}</p>
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            Chưa có{trong ? ` · ${trong}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}
