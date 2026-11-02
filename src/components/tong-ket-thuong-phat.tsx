import Link from "next/link";
import { CalendarRange, ChevronDown } from "lucide-react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { tienCuaDiem } from "@/lib/thuong";
import type { KhoanDiem, TongNguoiThang } from "@/lib/phat";
import { cn } from "@/lib/utils";

/**
 * TỔNG KẾT THƯỞNG / PHẠT THEO THÁNG (02/11/2026) — tab Thưởng + tab Phạt. Bộ lọc tháng (GET `?thang=`),
 * bảng điểm từng người (thưởng, bị trừ, còn lại, ≈ tiền), bấm vào người để xem từng khoản trong tháng.
 */
export type NguoiTongKet = { id: number; ten: string; vaiTro: string; active: boolean };

const so = (n: number) => n.toLocaleString("vi-VN");

function thangTruoc(thang: string): string {
  const [y, m] = thang.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function LocThang({ thang, thangNay, duongDan, giuThem }: { thang: string; thangNay: string; duongDan: string; giuThem?: Record<string, string> }) {
  const link = (t: string) => {
    const q = new URLSearchParams({ ...(giuThem ?? {}), thang: t });
    return `${duongDan}?${q.toString()}#tong-ket`;
  };
  const truoc = thangTruoc(thangNay);
  const chip = (t: string, nhan: string) => (
    <Link
      href={link(t)}
      className={cn("rounded-full border px-3 py-1.5 text-xs", thang === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}
    >
      {nhan}
    </Link>
  );
  return (
    <form method="GET" action={`${duongDan}#tong-ket`} className="flex flex-wrap items-center gap-2">
      {Object.entries(giuThem ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input type="month" name="thang" defaultValue={thang} max={thangNay} className="border-input bg-card h-9 rounded-lg border px-2 text-sm pointer-coarse:h-11" />
      <button type="submit" className="bg-primary text-primary-foreground h-9 rounded-lg px-3 text-sm font-medium pointer-coarse:h-11">
        Xem tháng
      </button>
      {chip(thangNay, "Tháng này")}
      {chip(truoc, "Tháng trước")}
    </form>
  );
}

export function TongKetThuongPhat({
  thang,
  thangNay,
  duongDan,
  giuThem,
  nguoi,
  theoNguoi,
  khoan,
  hienTen = true,
}: {
  thang: string;
  thangNay: string;
  duongDan: string;
  giuThem?: Record<string, string>;
  nguoi: NguoiTongKet[];
  theoNguoi: Map<number, TongNguoiThang>;
  khoan: KhoanDiem[];
  hienTen?: boolean;
}) {
  const rong: TongNguoiThang = { thuong: 0, soThuong: 0, phat: 0, soPhat: 0 };
  // Người đã nghỉ / không còn trong đội nhưng có điểm trong tháng vẫn hiện.
  const ds = [...nguoi];
  for (const k of khoan) if (!ds.some((u) => u.id === k.userId)) ds.push({ id: k.userId, ten: k.ten, vaiTro: "", active: false });
  const dong = ds
    .map((u) => ({ u, t: theoNguoi.get(u.id) ?? rong }))
    .filter((x) => x.u.active || x.t.soThuong + x.t.soPhat > 0)
    .sort((a, b) => b.t.thuong - b.t.phat - (a.t.thuong - a.t.phat) || a.u.ten.localeCompare(b.u.ten));
  const tong = dong.reduce((s, x) => ({ thuong: s.thuong + x.t.thuong, phat: s.phat + x.t.phat }), { thuong: 0, phat: 0 });
  const nhanThang = `${thang.slice(5)}/${thang.slice(0, 4)}`;

  return (
    <section id="tong-ket" className="hc-panel scroll-mt-20 overflow-hidden">
      <div className="space-y-2 border-b px-3 py-2">
        <h2 className="font-heading flex items-center gap-1.5 text-sm">
          <CalendarRange className="size-4" aria-hidden /> Tổng kết thưởng / phạt tháng {nhanThang}
        </h2>
        <LocThang thang={thang} thangNay={thangNay} duongDan={duongDan} giuThem={giuThem} />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
          <span>
            Đã thưởng: <b className="text-emerald-600">+{so(tong.thuong)}</b> điểm ({formatMoney(tienCuaDiem(tong.thuong))})
          </span>
          <span>
            Đã trừ: <b className="text-rose-600">−{so(tong.phat)}</b> điểm ({formatMoney(tienCuaDiem(tong.phat))})
          </span>
          <span>
            Còn lại: <b>{so(tong.thuong - tong.phat)}</b> điểm ({formatMoney(tienCuaDiem(tong.thuong - tong.phat))})
          </span>
        </div>
      </div>

      {dong.length === 0 ? (
        <p className="text-muted-foreground p-3 text-sm">Tháng {nhanThang} chưa có khoản thưởng / phạt nào.</p>
      ) : (
        <div className="divide-y">
          <div className="text-muted-foreground hidden grid-cols-[minmax(0,1fr)_110px_110px_100px_120px_20px] gap-2 px-3 py-1.5 text-xs font-medium sm:grid">
            <span>Nhân sự</span>
            <span className="text-right">Thưởng</span>
            <span className="text-right">Bị trừ</span>
            <span className="text-right">Còn lại</span>
            <span className="text-right">≈ tiền</span>
            <span />
          </div>
          {dong.map(({ u, t }) => {
            const con = t.thuong - t.phat;
            const cua = khoan.filter((k) => k.userId === u.id);
            return (
              <details key={u.id} className={cn("group", !u.active && "opacity-70")}>
                <summary className="hover:bg-muted/40 grid cursor-pointer list-none grid-cols-2 gap-x-2 gap-y-0.5 px-3 py-2 text-sm tabular-nums sm:grid-cols-[minmax(0,1fr)_110px_110px_100px_120px_20px] [&::-webkit-details-marker]:hidden">
                  <span className="col-span-2 min-w-0 truncate font-medium sm:col-span-1">
                    {hienTen ? u.ten : "Của tôi"}
                    {hienTen && u.vaiTro && <span className="text-muted-foreground ml-1.5 text-xs font-normal">{u.vaiTro}</span>}
                    {!u.active && <span className="text-muted-foreground ml-1.5 text-xs font-normal">· đã nghỉ</span>}
                  </span>
                  <span className="text-emerald-600 sm:text-right">
                    {t.thuong ? `+${so(t.thuong)}` : "—"}
                    {t.soThuong > 0 && <span className="text-muted-foreground ml-1 text-xs">({t.soThuong} lần)</span>}
                  </span>
                  <span className="text-right text-rose-600">
                    {t.phat ? `−${so(t.phat)}` : "—"}
                    {t.soPhat > 0 && <span className="text-muted-foreground ml-1 text-xs">({t.soPhat} lần)</span>}
                  </span>
                  <span className={cn("font-semibold sm:text-right", con < 0 && "text-rose-600")}>
                    <span className="text-muted-foreground mr-1 text-xs font-normal sm:hidden">Còn lại</span>
                    {so(con)}
                  </span>
                  <span className="text-right">{formatMoney(tienCuaDiem(con))}</span>
                  <ChevronDown className="text-muted-foreground hidden size-4 self-center justify-self-end transition-transform group-open:rotate-180 sm:block" aria-hidden />
                </summary>
                <div className="bg-muted/30 px-3 pb-2">
                  {cua.length === 0 ? (
                    <p className="text-muted-foreground py-2 text-xs">Không có khoản nào trong tháng.</p>
                  ) : (
                    <ul className="divide-border/60 divide-y">
                      {cua.map((k) => (
                        <li key={`${k.kieu}-${k.id}`} className="flex items-start gap-3 py-1.5 text-sm">
                          <span className={cn("w-20 shrink-0 font-semibold tabular-nums", k.kieu === "thuong" ? "text-emerald-600" : "text-rose-600")}>
                            {k.kieu === "thuong" ? "+" : "−"}
                            {so(k.diem)}
                          </span>
                          <span className="min-w-0 flex-1">
                            {k.nhom && (
                              <span
                                className={cn(
                                  "mr-1 rounded px-1.5 py-0.5 text-xs",
                                  k.kieu === "thuong" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/10 text-rose-700 dark:text-rose-300",
                                )}
                              >
                                {k.nhom}
                              </span>
                            )}
                            {k.lyDo}
                            <span className="text-muted-foreground block text-xs">
                              {formatDateTime(k.luc)} · {k.kieu === "thuong" ? "thưởng" : "trừ"} bởi {k.nguoi} · {formatMoney(tienCuaDiem(k.diem))}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
