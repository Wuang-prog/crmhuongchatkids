import Link from "next/link";
import {
  ArrowRight,
  Info,
  Package,
  PiggyBank,
  ThumbsUp,
  TriangleAlert,
} from "lucide-react";
import type { User } from "@/db/schema";
import { formatMoney, vnDateString } from "@/lib/format";
import { cuoiThangVn, dauThangVn } from "@/lib/thang-vn";
import { nhanThang } from "@/lib/muc-tieu";
import { docGiaVonPhanTram, tongChiPhiKy } from "@/lib/chi-phi";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import { phanTichSanPham } from "@/lib/phan-tich-san-pham-db";
import { tongDoanhThuSan } from "@/lib/doanh-thu-san";
import {
  kyTruocCungSoNgay,
  nhanXetSanPham,
  phanTram,
  tangGiam,
  tiLeHuy,
} from "@/lib/phan-tich-san-pham";
import { tinhTaiChinh } from "@/lib/tai-chinh";
import { cn } from "@/lib/utils";

const pt = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("vi-VN")}%`);

/**
 * TÀI CHÍNH THÁNG (25/09/2026 — chủ: "Dashboard thêm doanh thu/chi phí PR tính theo %,
 * lợi nhuận tạm tính, top 5 sản phẩm bán chạy: tên, số lượng, doanh thu").
 *
 * DOANH THU dùng ĐÚNG số của thẻ "Doanh thu tháng" / khối Mục tiêu (truyền vào) — cùng
 * một trang mà hai con số doanh thu khác nhau thì không ai biết tin cái nào. Chi phí +
 * giá vốn ở tab Marketing · chi phí. Top 5 tính trên dòng sản phẩm của đơn Nhanh.
 *
 * Component ASYNC, bọc trong <Suspense> ở trang: có gọi API Meta (cache 10 phút) — không
 * được bắt cả Dashboard chờ Meta.
 */
export async function TaiChinhPanel({
  projectId,
  thang,
  doanhThu,
  user,
}: {
  projectId: number;
  thang: string;
  doanhThu: number;
  user: Pick<User, "role">;
}) {
  const from = dauThangVn(thang);
  const to = cuoiThangVn(thang);
  if (!from || !to) return null;
  const tu = vnDateString(from);
  const den = vnDateString(to);

  // So với CÙNG KỲ tháng trước (cùng số ngày từ đầu tháng).
  const kyTruoc = kyTruocCungSoNgay(thang, from, to) ?? { tuTruoc: from, denTruoc: from };

  const [{ tong }, giaVon, sp, san] = await Promise.all([
    tongChiPhiKy(projectId, tu, den),
    docGiaVonPhanTram(projectId),
    phanTichSanPham(projectId, from, to, kyTruoc.tuTruoc, kyTruoc.denTruoc, user, 5),
    tongDoanhThuSan(projectId, from, to),
  ]);
  const top = sp.ds;
  const nhanXet = nhanXetSanPham(top, sp.tongDoanhThu);
  // Doanh thu truyền vào đã gồm Shopee (04/11/2026) → trừ cả phí sàn, không thì lợi nhuận cao hơn thật.
  const kq = tinhTaiChinh({ doanhThu, giaVonPhanTram: giaVon, chiPhi: tong, phiSan: san.phiSan });
  const lai = kq.loiNhuan >= 0;
  // QL / marketing (30/10/2026): chỉ doanh thu + chi phí PR — không giá vốn, vận hành, lợi nhuận.
  const day = xemGiaVon(user.role);

  return (
    <section className="hc-panel p-3">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading flex items-center gap-1.5 text-base">
          <PiggyBank className="size-4.5" aria-hidden />
          Tài chính tháng {nhanThang(thang)}
          <span className="text-muted-foreground text-xs font-normal">· tạm tính</span>
        </h2>
        <Link
          href="/chi-phi"
          className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
        >
          {day ? "Nhập chi phí · % giá vốn" : "Chi phí PR"} <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <div className={cn("grid grid-cols-2 gap-2.5", day && "lg:grid-cols-4")}>
        <O nhan={san.soDon > 0 ? "Doanh số tháng (gồm Shopee)" : "Doanh số tháng"} so={formatMoney(kq.doanhThu)} phu={san.soDon > 0 ? `Shopee ${formatMoney(san.doanhThu)}` : "cùng số khối Mục tiêu"} />
        <O
          nhan="Chi phí PR / doanh thu"
          // Không lấy được Meta mà cũng chưa nhập PR nào → "chưa biết", KHÔNG phải 0%.
          so={tong.adsMeta == null && kq.chiPhiPr === 0 ? "—" : pt(kq.tiLePr)}
          phu={`${formatMoney(kq.chiPhiPr)} · ads${tong.adsMeta == null ? " (thiếu Meta)" : " Meta"} + KOL`}
          mau={kq.tiLePr != null && kq.tiLePr > 35 ? "do" : undefined}
        />
        {day && (
        <>
        <O
          nhan={kq.phiSan > 0 ? "Giá vốn + vận hành + phí sàn" : "Giá vốn + vận hành"}
          so={formatMoney((kq.giaVon ?? 0) + kq.chiPhiVanHanh + kq.phiSan)}
          phu={`giá vốn ${giaVon == null ? "chưa khai" : `${giaVon.toLocaleString("vi-VN")}%`} · vận hành ${formatMoney(kq.chiPhiVanHanh)}${kq.phiSan > 0 ? ` · phí sàn ${formatMoney(kq.phiSan)}` : ""}`}
        />
        <O
          nhan="Lợi nhuận tạm tính"
          so={formatMoney(kq.loiNhuan)}
          phu={`biên ${pt(kq.bienLoiNhuan)}${kq.canhBao.length ? " · CHƯA ĐỦ số, xem cảnh báo" : ""}`}
          // Thiếu giá vốn / thiếu ads thì con số chưa tin được — không tô xanh "lãi".
          mau={kq.canhBao.length ? "vang" : lai ? "xanh" : "do"}
          noiBat
        />
        </>
        )}
      </div>

      {day && kq.canhBao.length > 0 && (
        <ul className="text-accent-warm mt-2 space-y-0.5 text-xs">
          {kq.canhBao.map((c) => (
            <li key={c} className="flex items-start gap-1">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
              {c}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold uppercase">
            <Package className="size-3.5" aria-hidden />
            Top 5 sản phẩm bán chạy (đơn Nhanh) · phân tích
          </h3>
          <Link
            href="/reports/product"
            className="text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
          >
            Báo cáo sản phẩm đầy đủ <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        {top.length === 0 ? (
          <p className="text-muted-foreground text-sm">Chưa có đơn Nhanh nào trong tháng.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="border-border border-b text-left">
                  <th className="w-6 py-1 font-medium">#</th>
                  <th className="py-1 pr-2 font-medium">Sản phẩm</th>
                  <th className="py-1 pr-2 text-right font-medium">Số lượng</th>
                  <th className="py-1 pr-2 text-right font-medium">Doanh thu</th>
                  <th className="py-1 pr-2 text-right font-medium" title="So với cùng số ngày đầu tháng trước">
                    So tháng trước
                  </th>
                  <th className="py-1 pr-2 text-right font-medium">Đơn · khách</th>
                  <th className="py-1 pr-2 text-right font-medium" title="Khách đã từng mua sản phẩm này trước tháng">
                    Khách cũ
                  </th>
                  <th className="py-1 text-right font-medium" title="Đơn có sản phẩm này bị huỷ / hoàn trong tháng">
                    Huỷ/hoàn
                  </th>
                </tr>
              </thead>
              <tbody>
                {top.map((s, i) => {
                  const tt = phanTram(s.doanhThu, sp.tongDoanhThu);
                  const tg = tangGiam(s.doanhThu, s.doanhThuKyTruoc);
                  const kc = phanTram(s.khachCu, s.soKhach);
                  const h = tiLeHuy(s);
                  return (
                    <tr key={s.nhanhId ?? s.ten} className="border-border/60 border-b align-top last:border-b-0">
                      <td className="text-muted-foreground py-1.5 tabular-nums">{i + 1}</td>
                      <td className="py-1.5 pr-2">
                        <p className="font-medium">{s.ten}</p>
                        {s.soLuong > 0 && (
                          <p className="text-muted-foreground text-[11px]">
                            giá TB {formatMoney(Math.round(s.doanhThu / s.soLuong))}/sp
                          </p>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {s.soLuong.toLocaleString("vi-VN")}
                        {s.soLuongTang > 0 && (
                          <span className="text-muted-foreground block text-[11px]" title="Tặng kèm (giá 0), không tính doanh thu">
                            +{s.soLuongTang.toLocaleString("vi-VN")} tặng
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        <p className="font-semibold">{formatMoney(s.doanhThu)}</p>
                        {tt != null && (
                          <div className="mt-0.5 flex items-center justify-end gap-1">
                            <span className="bg-muted h-1 w-12 overflow-hidden rounded-full">
                              <span className="bg-primary block h-full" style={{ width: `${Math.min(tt, 100)}%` }} />
                            </span>
                            <span className="text-muted-foreground text-[11px]">{tt}%</span>
                          </div>
                        )}
                      </td>
                      <td
                        className={cn(
                          "py-1.5 pr-2 text-right font-semibold tabular-nums",
                          tg != null && tg >= 0 && "text-emerald-700",
                          tg != null && tg < 0 && "text-rose-600",
                        )}
                      >
                        {tg == null ? (
                          <span className="text-muted-foreground text-xs font-normal">mới</span>
                        ) : (
                          `${tg >= 0 ? "▲" : "▼"} ${Math.abs(tg)}%`
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {s.soDon.toLocaleString("vi-VN")} · {s.soKhach.toLocaleString("vi-VN")}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {kc == null ? "—" : `${kc}%`}
                      </td>
                      <td
                        className={cn(
                          "py-1.5 text-right tabular-nums",
                          h != null && h >= 15 && "font-semibold text-rose-600",
                        )}
                      >
                        {h == null ? "—" : `${h}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {nhanXet.length > 0 && (
          <ul className="border-border/70 bg-card/60 mt-2.5 space-y-1 rounded-xl border p-2.5 text-[13px]">
            {nhanXet.map((n) => (
              <li key={n.noiDung} className="flex items-start gap-1.5">
                {n.loai === "canh_bao" ? (
                  <TriangleAlert className="text-accent-warm mt-0.5 size-3.5 shrink-0" aria-hidden />
                ) : n.loai === "tot" ? (
                  <ThumbsUp className="mt-0.5 size-3.5 shrink-0 text-emerald-700" aria-hidden />
                ) : (
                  <Info className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
                )}
                <span>{n.noiDung}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="text-muted-foreground mt-1.5 text-[11px]">
          Tính trên mọi đơn Nhanh lên trong tháng (từ CRM và lên thẳng trên Nhanh), trừ huỷ/hoàn;
          tiền hàng sau chiết khấu, không gồm phí ship. Tỉ lệ dưới doanh thu = phần trên tổng tiền
          hàng tháng. So tháng trước = cùng số ngày đầu tháng. Khách cũ = đã từng mua sản phẩm này
          trước tháng (theo SĐT).
        </p>
      </div>
    </section>
  );
}

function O({
  nhan,
  so,
  phu,
  mau,
  noiBat,
}: {
  nhan: string;
  so: string;
  phu: string;
  mau?: "xanh" | "do" | "vang";
  noiBat?: boolean;
}) {
  return (
    <div
      className={cn(
        "border-border/70 bg-card/70 rounded-xl border p-2.5",
        noiBat && "ring-1 ring-inset",
        noiBat && mau === "xanh" && "ring-emerald-500/30",
        noiBat && mau === "do" && "ring-rose-500/30",
        noiBat && mau === "vang" && "ring-amber-500/35",
      )}
    >
      <p className="text-muted-foreground text-xs font-semibold">{nhan}</p>
      <p
        className={cn(
          "font-heading mt-0.5 text-xl font-bold tabular-nums [overflow-wrap:anywhere]",
          mau === "xanh" && "text-emerald-700",
          mau === "do" && "text-rose-600",
          mau === "vang" && "text-accent-warm",
        )}
      >
        {so}
      </p>
      <p className="text-muted-foreground mt-0.5 text-[11px] leading-snug">{phu}</p>
    </div>
  );
}

/** Khung chờ khi đang lấy số (Meta có thể mất 1–2 giây ở lần đầu). */
export function TaiChinhPanelCho() {
  return (
    <section className="hc-panel p-3">
      <p className="font-heading text-base">Tài chính tháng</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-muted/60 h-[4.6rem] animate-pulse rounded-xl" />
        ))}
      </div>
    </section>
  );
}
