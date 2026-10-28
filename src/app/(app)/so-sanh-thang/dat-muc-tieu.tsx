"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { docSoTien } from "@/lib/doc-so-tien";
import { canNhap, chiaTuan, HE_SO, mucTieuNguoi, mucTieuNguon, NHAN_MUC, tinhKeHoach, type Muc } from "@/lib/ke-hoach-thang-thuan";
import type { DuLieuKeHoach, GoiYKeHoach } from "@/lib/ke-hoach-thang";
import { apDungKeHoach } from "./actions";

const ten = (t: string) => `tháng ${Number(t.slice(5))}/${t.slice(0, 4)}`;

/** Ô tiền gõ "1,5 tỷ" / "350tr" / số; rỗng = theo gợi ý. */
function OTien({ value, goiY, onChange, className }: { value: number | null; goiY: number; onChange: (v: number | null) => void; className?: string }) {
  const [chu, setChu] = useState(value != null ? formatMoneyCompact(value) : "");
  return (
    <input
      value={chu}
      placeholder={formatMoneyCompact(goiY)}
      onChange={(e) => {
        setChu(e.target.value);
        const v = e.target.value.trim() ? docSoTien(e.target.value) : null;
        onChange(v != null && v > 0 ? v : null);
      }}
      inputMode="decimal"
      className={cn("border-input bg-card h-8 w-32 rounded-md border px-2 text-right text-sm tabular-nums pointer-coarse:h-10", className)}
    />
  );
}

/**
 * ĐẶT MỤC TIÊU THÁNG TỚI (28/10/2026 — chủ: "Hãy làm theo phương án trên"). CRM gợi ý 3 mức từ số thật; quản lý
 * chỉnh từng ô (để trống = theo gợi ý) rồi "Áp dụng" → Dashboard, Sale & CSKH, Thưởng tự dùng mục tiêu mới.
 */
export function DatMucTieu({ g, projectId, laAdmin }: { g: GoiYKeHoach; projectId: number; laAdmin: boolean }) {
  const router = useRouter();
  const [muc, setMuc] = useState<Muc>(g.daLuu?.muc ?? "phan_dau");
  const [crm, setCrm] = useState<number | null>(g.daLuu ? g.daLuu.duLieu.doanhThuCrm : null);
  const [san, setSan] = useState<number | null>(g.daLuu ? g.daLuu.duLieu.doanhThuSan : null);
  const [nguoiSua, setNguoiSua] = useState<Record<number, number | null>>(() =>
    Object.fromEntries(g.nguoi.map((n) => [n.nhanSuId, n.mucTieuDaDat ?? null])),
  );
  const [dang, start] = useTransition();

  const ke = useMemo(() => tinhKeHoach(g.dauVao, muc, { doanhThuCrm: crm ?? undefined, doanhThuSan: san ?? undefined }), [g.dauVao, muc, crm, san]);
  const goiYMuc = useMemo(() => tinhKeHoach(g.dauVao, muc), [g.dauVao, muc]);
  const tuan = chiaTuan(ke.tong, g.ngayToi);
  const nguoi = g.nguoi.map((n) => {
    const goiY = mucTieuNguoi(n.thang, muc) ?? 0;
    return { ...n, goiY, mucTieu: nguoiSua[n.nhanSuId] ?? goiY };
  });
  const tongNguoi = nguoi.reduce((t, n) => t + n.mucTieu, 0);
  const nguon = g.nguon.filter((x) => x.nayQuy > 0 || x.cungKyQuy > 0).map((x) => ({ ...x, mucTieu: mucTieuNguon(x.nayQuy, x.cungKyQuy, muc) }));
  const sp = g.sp.map((x) => {
    const slMucTieu = Math.ceil(x.slQuy * HE_SO[muc]);
    return { ...x, slMucTieu, canNhap: canNhap(slMucTieu, x.coTheBan) };
  });

  function apDung() {
    const duLieu: DuLieuKeHoach = {
      doanhThuCrm: ke.doanhThuCrm,
      doanhThuSan: ke.doanhThuSan,
      tong: ke.tong,
      soDon: ke.soDon,
      giaTriTb: ke.giaTriTb,
      donKhachCu: ke.donKhachCu,
      donKhachMoi: ke.donKhachMoi,
      khachTiemNangCan: ke.khachTiemNangCan,
      nganSachQc: ke.nganSachQc,
      tuan,
      nguon: nguon.map((x) => ({ nguon: x.nguon, mucTieu: x.mucTieu })),
      nguoi: nguoi.filter((n) => n.mucTieu > 0).map((n) => ({ nhanSuId: n.nhanSuId, ten: n.ten, mucTieu: n.mucTieu })),
      sp: sp.map((x) => ({ ten: x.ten, slMucTieu: x.slMucTieu, canNhap: x.canNhap })),
      kpi: ke.kpi,
    };
    if (!confirm(`Áp dụng kế hoạch ${ten(g.thangToi)}: doanh thu đơn CRM/Nhanh ${formatMoney(ke.doanhThuCrm)}${laAdmin ? ` + mục tiêu ${duLieu.nguoi.length} nhân viên` : ""}?`)) return;
    start(async () => {
      const r = await apDungKeHoach({ projectId, thang: g.thangToi, muc, duLieu });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(`Đã áp dụng kế hoạch ${ten(g.thangToi)}${r.daGhiNguoi ? ` · ${r.daGhiNguoi} mục tiêu nhân viên` : ""}`);
      router.refresh();
    });
  }

  const dong = (nhan: string, giaTri: React.ReactNode, phu?: string) => (
    <div className="flex items-baseline justify-between gap-2 border-b py-1.5 text-sm last:border-0">
      <span>{nhan}</span>
      <span className="text-right font-semibold tabular-nums">
        {giaTri}
        {phu && <span className="text-muted-foreground block text-[11px] font-normal">{phu}</span>}
      </span>
    </div>
  );

  return (
    <section className="hc-panel space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading flex items-center gap-1.5 text-sm font-semibold">
          <Target className="text-primary size-4" aria-hidden /> Đặt mục tiêu {ten(g.thangToi)}
        </h2>
        {g.daLuu && (
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
            Đã áp dụng mức {NHAN_MUC[g.daLuu.muc]}
            {g.daLuu.boi ? ` · ${g.daLuu.boi}` : ""}
          </span>
        )}
        <span className="text-muted-foreground text-xs">
          Gợi ý từ nhịp {ten(g.thangNay)} ({g.dauVao.soNgay} ngày) quy ra {g.ngayToi} ngày — để trống ô nào là theo gợi ý.
        </span>
      </div>

      {/* 1. Chọn mức */}
      <div className="grid gap-2 sm:grid-cols-3">
        {(["an_toan", "phan_dau", "dot_pha"] as const).map((m) => {
          const k = tinhKeHoach(g.dauVao, m);
          return (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMuc(m);
                setCrm(null);
                setSan(null);
                setNguoiSua({});
              }}
              className={cn("rounded-xl border p-3 text-left transition-colors", muc === m ? "border-primary bg-primary/8 ring-primary/30 ring-2" : "hover:bg-muted/50")}
            >
              <p className="text-sm font-semibold">
                {NHAN_MUC[m]} {m === "phan_dau" && <span className="text-primary text-[11px]">· nên chọn</span>}
              </p>
              <p className="font-heading text-lg font-bold tabular-nums">{formatMoneyCompact(k.tong)}</p>
              <p className="text-muted-foreground text-[11px]">
                {m === "an_toan" ? "giữ nhịp tháng này" : m === "phan_dau" ? "+10% nhịp tháng này" : "+20%, cần chiến dịch lớn (vd 11.11)"}
              </p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* 2. Tách mục tiêu */}
        <div className="rounded-lg border p-3">
          <h3 className="mb-1 text-sm font-semibold">Mục tiêu doanh thu & cần làm gì để đạt</h3>
          <div className="flex items-baseline justify-between gap-2 border-b py-1.5 text-sm">
            <span>Doanh thu đơn CRM / Nhanh</span>
            <OTien key={`crm-${muc}`} value={crm} goiY={goiYMuc.doanhThuCrm} onChange={setCrm} />
          </div>
          <div className="flex items-baseline justify-between gap-2 border-b py-1.5 text-sm">
            <span>Doanh thu Shopee</span>
            <OTien key={`san-${muc}`} value={san} goiY={goiYMuc.doanhThuSan} onChange={setSan} />
          </div>
          {dong("Tổng doanh thu", formatMoney(ke.tong), `~${formatMoneyCompact(ke.doanhThuNgay)} / ngày`)}
          {dong("Số đơn cần (CRM/Nhanh)", ke.soDon?.toLocaleString("vi-VN") ?? "—", ke.donNgay != null ? `~${ke.donNgay} đơn / ngày · giữ ${ke.giaTriTb ? formatMoneyCompact(ke.giaTriTb) : "—"}/đơn` : undefined)}
          {dong("Đơn từ khách cũ quay lại", ke.donKhachCu?.toLocaleString("vi-VN") ?? "—", `${ke.kpi.tyLeQuayLaiToiThieu}% số đơn`)}
          {dong("Đơn từ khách mới", ke.donKhachMoi?.toLocaleString("vi-VN") ?? "—")}
          {dong("Khách tiềm năng mới cần có", ke.khachTiemNangCan?.toLocaleString("vi-VN") ?? "—", "quảng cáo + hộp thư, theo tỷ lệ chuyển đổi tháng này")}
          {dong("Ngân sách quảng cáo ước", ke.nganSachQc != null ? formatMoney(ke.nganSachQc) : "—", ke.nganSachQc != null ? "theo doanh thu / 1đ QC tháng này" : "chưa nhập chi phí QC tháng này")}
        </div>

        {/* 5. Chỉ số chất lượng + 3. theo tuần */}
        <div className="space-y-3">
          <div className="rounded-lg border p-3">
            <h3 className="mb-1 text-sm font-semibold">Chỉ số chất lượng đi kèm</h3>
            {dong("Tỷ lệ huỷ / hoàn tối đa", `${ke.kpi.tyLeHuyToiDa}%`, `tháng này ${g.dauVao.tyLeHuy ?? "—"}%`)}
            {dong("Tỷ lệ làm việc chăm sóc tối thiểu", `${ke.kpi.tyLeChamToiThieu}%`, `tháng này ${g.dauVao.tyLeChamSoc ?? "—"}%`)}
            {dong("Tỷ lệ khách quay lại tối thiểu", `${ke.kpi.tyLeQuayLaiToiThieu}%`)}
            {dong("Giá trị trung bình / đơn tối thiểu", ke.kpi.giaTriTbToiThieu ? formatMoney(ke.kpi.giaTriTbToiThieu) : "—")}
          </div>
          <div className="rounded-lg border p-3">
            <h3 className="mb-1 text-sm font-semibold">Chia theo tuần</h3>
            {tuan.map((t) => dong(`${t.nhan} (ngày ${t.tuNgay}–${t.denNgay})`, formatMoney(t.mucTieu)))}
          </div>
        </div>
      </div>

      {/* 4. Nhân viên */}
      <div className="rounded-lg border p-3">
        <h3 className="mb-1 text-sm font-semibold">Mục tiêu từng nhân viên</h3>
        <p className="text-muted-foreground mb-2 text-xs">
          Gợi ý = trung bình doanh thu các tháng có số (tháng này quy cả tháng + 2 tháng trước) × hệ số mức. Tổng:{" "}
          <b className="tabular-nums">{formatMoney(tongNguoi)}</b>
          {tongNguoi < ke.doanhThuCrm ? ` — còn ${formatMoneyCompact(ke.doanhThuCrm - tongNguoi)} từ đơn chưa gán người / nguồn khác` : ""}.
          {!laAdmin && " Chỉ admin ghi được mục tiêu nhân viên."}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b text-right">
                <th className="py-1.5 pr-2 text-left font-medium">Nhân viên</th>
                <th className="py-1.5 pr-2 font-medium">Tháng này (quy cả tháng)</th>
                <th className="py-1.5 pr-2 font-medium max-sm:hidden">Tháng trước</th>
                <th className="py-1.5 pr-2 font-medium max-sm:hidden">2 tháng trước</th>
                <th className="py-1.5 font-medium">Mục tiêu {ten(g.thangToi)}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {nguoi.map((n) => (
                <tr key={n.nhanSuId} className="border-b last:border-0 text-right">
                  <td className="py-1.5 pr-2 text-left">
                    {n.ten} <span className="text-muted-foreground text-[11px]">{n.nhom === "sale" ? "Sale" : "CSKH"}</span>
                  </td>
                  <td className="py-1.5 pr-2">{n.thang[0] != null ? formatMoneyCompact(n.thang[0]) : "—"}</td>
                  <td className="text-muted-foreground py-1.5 pr-2 max-sm:hidden">{n.thang[1] != null ? formatMoneyCompact(n.thang[1]) : "—"}</td>
                  <td className="text-muted-foreground py-1.5 pr-2 max-sm:hidden">{n.thang[2] != null ? formatMoneyCompact(n.thang[2]) : "—"}</td>
                  <td className="py-1.5">
                    <OTien
                      key={`${n.nhanSuId}-${muc}`}
                      value={nguoiSua[n.nhanSuId] ?? null}
                      goiY={n.goiY}
                      onChange={(v) => setNguoiSua((s) => ({ ...s, [n.nhanSuId]: v }))}
                      className="w-28"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* 3b. Nguồn */}
        <div className="rounded-lg border p-3">
          <h3 className="mb-1 text-sm font-semibold">Theo nguồn đơn (Nhanh)</h3>
          <p className="text-muted-foreground mb-1 text-xs">Nguồn đang hụt trên 20% so với cùng kỳ: kỳ vọng phục hồi một nửa phần hụt.</p>
          <table className="w-full text-sm">
            <tbody className="tabular-nums">
              {nguon.map((x) => (
                <tr key={x.nguon} className="border-b last:border-0 text-right">
                  <td className="py-1 pr-2 text-left">
                    {x.nguon}
                    {x.cungKyQuy > 0 && x.nayQuy < x.cungKyQuy * 0.8 && <span className="ml-1 text-[11px] text-rose-600">đang hụt</span>}
                  </td>
                  <td className="text-muted-foreground py-1 pr-2 text-xs">nhịp {formatMoneyCompact(x.nayQuy)}</td>
                  <td className="py-1 font-semibold">{formatMoneyCompact(x.mucTieu)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* 6. Sản phẩm + nhập hàng */}
        <div className="rounded-lg border p-3">
          <h3 className="mb-1 text-sm font-semibold">Sản phẩm chủ lực & hàng cần nhập</h3>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b text-right">
                <th className="py-1 pr-2 text-left font-medium">Sản phẩm</th>
                <th className="py-1 pr-2 font-medium">Cần bán</th>
                <th className="py-1 pr-2 font-medium">Có thể bán</th>
                <th className="py-1 font-medium">Cần nhập</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {sp.map((x) => (
                <tr key={x.ten} className="border-b last:border-0 text-right">
                  <td className="py-1 pr-2 text-left">{x.ten}</td>
                  <td className="py-1 pr-2">{x.slMucTieu.toLocaleString("vi-VN")}</td>
                  <td className="text-muted-foreground py-1 pr-2">{x.coTheBan == null ? "—" : x.coTheBan.toLocaleString("vi-VN")}</td>
                  <td className={cn("py-1 font-semibold", x.canNhap > 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-600")}>
                    {x.canNhap > 0 ? x.canNhap.toLocaleString("vi-VN") : "đủ"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
        <span className="text-muted-foreground text-xs">
          Áp dụng = ghi mục tiêu job (Dashboard){laAdmin ? " + mục tiêu từng nhân viên (Sale & CSKH, Thưởng)" : ""} và lưu kế hoạch để theo dõi tiến độ.
        </span>
        <Button onClick={apDung} disabled={dang}>
          {dang ? <LoaderCircle className="animate-spin" /> : <Target className="size-4" />} Áp dụng kế hoạch {ten(g.thangToi)}
        </Button>
      </div>
    </section>
  );
}
