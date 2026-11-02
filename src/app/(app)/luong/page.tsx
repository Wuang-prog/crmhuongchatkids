import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { AlertTriangle, Users, Wallet } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { dsNhanSuLuong, nhapCuaThang, soTuDongThang } from "@/lib/luong";
import { chiSoCuaThanhPhan, kyCuaThang, tinhLuong } from "@/lib/luong-thuan";
import { NhapSoThang, SuaNhanSuLuong } from "./luong-client";
import { LuongTheoNgay } from "./theo-ngay";

// BẢNG LƯƠNG (02/11/2026) — admin + kế toán. Xem lib/luong.ts (số tự động) + lib/luong-thuan.ts (công thức).
export const dynamic = "force-dynamic";

function ngayHienTai(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function thangHienTai(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
}

export default async function LuongPage({ searchParams }: { searchParams: Promise<{ thang?: string; xem?: string }> }) {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "ke_toan") redirect("/");
  const laAdmin = user.role === "admin";
  const sp = await searchParams;
  const thang = sp.thang && kyCuaThang(sp.thang) ? sp.thang : thangHienTai();
  const ky = kyCuaThang(thang)!;
  const theoNgay = sp.xem === "ngay";
  const homNay = ngayHienTai();
  const tab = (ngay: boolean, nhan: string) => (
    <Link
      href={`/luong?thang=${thang}${ngay ? "&xem=ngay" : ""}`}
      className={cn("rounded-full border px-3 py-1.5 text-xs", theoNgay === ngay ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}
    >
      {nhan}
    </Link>
  );

  const [ds, nhap, tk, jobs] = await Promise.all([
    dsNhanSuLuong(),
    nhapCuaThang(thang),
    laAdmin
      ? db.execute<{ id: number; display_name: string; role: string }>(sql`select id, display_name, role from users where active order by display_name`)
      : Promise.resolve({ rows: [] as { id: number; display_name: string; role: string }[] }),
    db.execute<{ id: number; name: string }>(sql`select id, name from projects order by id`),
  ]);
  const dangLam = ds.filter((n) => n.active);
  const taiKhoan = tk.rows.map((x) => ({ id: Number(x.id), ten: x.display_name, role: x.role }));
  const dsJob = jobs.rows.map((x) => ({ id: Number(x.id), ten: x.name }));
  const header = (
    <PageHeader
      icon={Wallet}
      title="Bảng lương"
      description="Lương từng người theo tháng: số CRM tự tính (doanh thu trừ hoàn huỷ, đơn đóng gói, ads…) + số nhập tay."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {tab(false, "Theo tháng")}
          {tab(true, "Chi phí theo ngày")}
          <form method="GET" className="flex items-center gap-2">
            {theoNgay && <input type="hidden" name="xem" value="ngay" />}
            <input type="month" name="thang" defaultValue={thang} className="border-input bg-card h-9 rounded-md border px-2 text-sm" />
            <button type="submit" className="border-input bg-card hover:bg-muted h-9 rounded-md border px-3 text-sm">
              Xem
            </button>
          </form>
          {laAdmin && !theoNgay && <SuaNhanSuLuong ns={null} taiKhoan={taiKhoan} jobs={dsJob} />}
        </div>
      }
    />
  );
  if (theoNgay) {
    return (
      <div className="space-y-4">
        {header}
        <Suspense fallback={<p className="hc-panel text-muted-foreground p-6 text-center text-sm">Đang tính lương từng ngày…</p>}>
          <LuongTheoNgay ds={dangLam} thang={thang} nhap={nhap} homNay={homNay} />
        </Suspense>
      </div>
    );
  }
  const tuDong = await soTuDongThang(dangLam, ky.from, ky.to);
  const bang = dangLam.map((n) => {
    const td = tuDong.get(n.id) ?? { so: {}, ghiChu: [] };
    const nh = nhap.get(n.id) ?? {};
    return { n, td, nh, kq: tinhLuong(n.congThuc, td.so, nh) };
  });
  const tong = bang.reduce((s, x) => s + x.kq.tong, 0);
  const canNhap = bang.filter((x) => Object.values(x.kq.chiSo).some((c) => c.nguon === "thieu")).length;
  const nghi = ds.filter((n) => !n.active);

  return (
    <div className="space-y-4">
      {header}

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile icon={Wallet} tone="primary" accent label={`Tổng lương tháng ${thang.slice(5)}/${thang.slice(0, 4)}`} value={formatMoney(tong)} sub="tạm tính tới hiện tại nếu là tháng này" />
        <StatTile icon={Users} label="Nhân sự" count={dangLam.length} sub={nghi.length ? `${nghi.length} người đã nghỉ (ẩn)` : "đang làm"} />
        <StatTile icon={AlertTriangle} tone="amber" label="Cần nhập số" count={canNhap} sub="người có chỉ số CRM chưa tính được" />
      </div>

      <div className="space-y-3">
        {bang.map(({ n, td, nh, kq }) => {
          const chiSo = n.congThuc.flatMap(chiSoCuaThanhPhan).filter((c, i, a) => a.findIndex((x) => x.khoa === c.khoa) === i);
          return (
            <section key={n.id} className="hc-panel p-3">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h2 className="font-heading text-base font-semibold">
                    {n.ten} <span className="text-muted-foreground text-sm font-normal">· {n.viTri || "—"}</span>
                  </h2>
                  <p className="text-muted-foreground text-xs">
                    {n.tenTaiKhoan ? `Tài khoản: ${n.tenTaiKhoan}` : "Chưa gắn tài khoản CRM"}
                    {n.ghiChu ? ` · ${n.ghiChu}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-heading text-lg font-bold tabular-nums">{formatMoney(kq.tong)}</div>
                </div>
                <div className="flex items-center gap-1">
                  <NhapSoThang
                    nhanSuId={n.id}
                    ten={n.ten}
                    thang={thang}
                    nhap={nh}
                    chiSo={chiSo.map((c) => ({ ...c, tuDong: td.so[c.khoa] ?? null }))}
                  />
                  {laAdmin && <SuaNhanSuLuong ns={n} taiKhoan={taiKhoan} jobs={dsJob} />}
                </div>
              </div>

              <div className="mt-2 grid gap-3 md:grid-cols-2">
                <table className="w-full text-sm">
                  <tbody>
                    {kq.dong.map((d, i) => (
                      <tr key={i} className="border-border/60 border-b last:border-0">
                        <td className="py-1 pr-2">{d.nhan}</td>
                        <td className="text-muted-foreground py-1 pr-2 text-xs tabular-nums">{d.coSo}</td>
                        <td className="py-1 text-right font-medium tabular-nums">{formatMoney(d.tien)}</td>
                      </tr>
                    ))}
                    {kq.thuongKhac > 0 && (
                      <tr className="border-border/60 border-b">
                        <td className="py-1 pr-2">Thưởng khác</td>
                        <td />
                        <td className="py-1 text-right font-medium text-emerald-700 tabular-nums dark:text-emerald-300">+{formatMoney(kq.thuongKhac)}</td>
                      </tr>
                    )}
                    {kq.truKhac > 0 && (
                      <tr>
                        <td className="py-1 pr-2">Trừ khác</td>
                        <td />
                        <td className="text-destructive py-1 text-right font-medium tabular-nums">−{formatMoney(kq.truKhac)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {Object.keys(kq.chiSo).length > 0 && (
                  <ul className="bg-muted/40 space-y-0.5 rounded-md p-2 text-xs">
                    {Object.entries(kq.chiSo).map(([k, c]) => (
                      <li key={k} className="flex items-center gap-2">
                        <span className="text-muted-foreground min-w-0 flex-1">{c.nhan}</span>
                        <span className="font-medium tabular-nums">{c.tien ? formatMoney(c.so) : c.so.toLocaleString("vi-VN")}</span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-medium",
                            c.nguon === "nhap" && "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
                            c.nguon === "tu_dong" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
                            c.nguon === "thieu" && "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
                            c.nguon === "bang0" && "bg-muted text-muted-foreground",
                          )}
                        >
                          {c.nguon === "nhap" ? "nhập tay" : c.nguon === "tu_dong" ? "CRM tự tính" : c.nguon === "bang0" ? "chưa nhập (=0)" : "cần nhập"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {(td.ghiChu.length > 0 || typeof nh.ghiChu === "string") && (
                <ul className="text-muted-foreground mt-2 space-y-0.5 text-xs">
                  {typeof nh.ghiChu === "string" && <li>📝 {nh.ghiChu}</li>}
                  {[...new Set(td.ghiChu)].map((g) => (
                    <li key={g} className="text-amber-700 dark:text-amber-300">⚠ {g}</li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        {bang.length === 0 && <p className="text-muted-foreground hc-panel p-6 text-center text-sm">Chưa có nhân sự nào trong bảng lương.</p>}
      </div>

      {laAdmin && nghi.length > 0 && (
        <section className="hc-panel p-3 text-sm">
          <h2 className="font-heading mb-1 font-semibold">Đã nghỉ (không tính lương)</h2>
          <div className="flex flex-wrap gap-2">
            {nghi.map((n) => (
              <span key={n.id} className="flex items-center gap-1 rounded-md border px-2 py-0.5">
                {n.ten} <SuaNhanSuLuong ns={n} taiKhoan={taiKhoan} jobs={dsJob} />
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
