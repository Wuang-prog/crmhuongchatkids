import Link from "next/link";
import { Award, Coins, Gift, Target, TrendingUp, Trophy, UsersRound, Zap } from "lucide-react";
import { requireUser } from "@/lib/auth";
import type { User } from "@/db/schema";
import { getSelectedProject } from "@/lib/scope";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { NoProject } from "@/components/no-project";
import { NHAN_VAI_TRO } from "@/lib/ho-so-sale";
import {
  apDungCho,
  hieuQua,
  homNayVn,
  kyChuaNgay,
  mocKy,
  moTaChiTieu,
  NHAN_AP_DUNG,
  NHAN_KY,
  tienCuaDiem,
  tienDo,
  type KyCuThe,
} from "@/lib/thuong";
import {
  daTraoNhiemVu,
  diemTheoNguoi,
  dsNguoiNhan,
  dsNhiemVu,
  lichSuThuong,
  soLieuTheoTaiKhoan,
  tenNguoi,
  type NhiemVu,
  type SoLieuDayDu,
} from "@/lib/thuong-db";
import { FormNhiemVu, FormThuong, NutNhiemVu, NutTrao, NutXoaThuong, type NguoiChon } from "./thuong-client";
import { cn } from "@/lib/utils";
import { khoaCuaHang } from "@/lib/nhanh-cred";
import { getNhanhProductPicks } from "@/lib/nhanh-catalog";
import { thangHopLe, tongKetThang } from "@/lib/phat";
import { TongKetThuongPhat } from "@/components/tong-ket-thuong-phat";

/** Mã SP các nhiệm vụ chỉ tiêu 'san_pham' — để đếm số lượng bán trong kỳ. */
const maSpCua = (ds: NhiemVu[]) =>
  ds.filter((n) => n.chiTieu === "san_pham" && n.sanPhamId).map((n) => n.sanPhamId!);

export const metadata = { title: "Thưởng · Hương Chất Kids - CRM" };

/**
 * TAB THƯỞNG (04/10/2026 — chủ: "thưởng cho từng sale nếu làm tốt, quy ra điểm 100k = 100
 * điểm, có lý do. Admin: phân tích sale nào doanh thu tốt nhất / hiệu quả nhất trong ngày,
 * đặt nhiệm vụ + điểm thưởng. Tài khoản khác: xem điểm thưởng, nhiệm vụ để nhận thưởng").
 * Admin ghi; QL xem phân tích (không thưởng). Luật ở lib/thuong.ts.
 */
export default async function ThuongPage({ searchParams }: { searchParams: Promise<{ ngay?: string; thuong?: string; thang?: string }> }) {
  const user = await requireUser();
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const homNay = homNayVn();
  const ngay = sp.ngay && /^\d{4}-\d{2}-\d{2}$/.test(sp.ngay) && sp.ngay <= homNay ? sp.ngay : homNay;
  const dauThang = new Date(`${homNay.slice(0, 7)}-01T00:00:00+07:00`);
  const quanLy = user.role === "admin" || user.role === "ql";
  const thangNay = homNay.slice(0, 7);
  const thang = thangHopLe(sp.thang, thangNay);

  if (!quanLy) return <ThuongCuaToi projectId={project.id} tenJob={project.name} user={user} homNay={homNay} dauThang={dauThang} thang={thang} />;

  const laAdmin = user.role === "admin";
  const ky = mocKy({ tu: ngay, den: ngay });
  const [nguoi, soNgay, diem, nhiemVu, lichSu, tk] = await Promise.all([
    dsNguoiNhan(project.id),
    soLieuTheoTaiKhoan(project.id, ky.from, ky.to, user),
    diemTheoNguoi(project.id, dauThang),
    dsNhiemVu(project.id, false),
    lichSuThuong(project.id, { limit: 40 }),
    tongKetThang(project.id, thang),
  ]);
  const rong: SoLieuDayDu = { doanhThu: 0, soDon: 0, nhan: 0, khachLam: 0 };
  // Hiệu quả = đơn ÷ khách tiếp cận (mess nhận / data giao, hoặc khách làm việc trên CRM — lấy
  // số lớn hơn: đội page chat trên Pancake nên khách làm việc CRM gần 0).
  const dong = nguoi
    .map((u) => {
      const s = soNgay.get(u.id) ?? rong;
      const tiepCan = Math.max(s.nhan, s.khachLam);
      return { u, s, tiepCan, hq: hieuQua(s.soDon, tiepCan), d: diem.get(u.id) };
    })
    .sort((a, b) => b.s.doanhThu - a.s.doanhThu || b.s.soDon - a.s.soDon || b.s.khachLam - a.s.khachLam);
  const topDt = dong.find((x) => x.s.doanhThu > 0) ?? null;
  const topHq = [...dong].filter((x) => x.hq != null && x.s.soDon > 0).sort((a, b) => (b.hq ?? 0) - (a.hq ?? 0))[0] ?? null;
  const topLam = [...dong].filter((x) => x.s.khachLam > 0).sort((a, b) => b.s.khachLam - a.s.khachLam)[0] ?? null;
  const diemThang = [...diem.values()].reduce((t, d) => t + d.thangNay, 0);

  // Tiến độ nhiệm vụ ở kỳ CHỨA ngày đang xem — mỗi kỳ khác nhau đo một lần.
  const dangChay = nhiemVu.filter((n) => n.dangChay);
  const kyCua = new Map<number, KyCuThe | null>(dangChay.map((n) => [n.id, kyChuaNgay(n, ngay)]));
  const spIds = maSpCua(dangChay);
  const soTheoKy = new Map<string, Map<number, SoLieuDayDu>>(spIds.length ? [] : [[`${ngay}|${ngay}`, soNgay]]);
  await Promise.all(
    [...new Set([...kyCua.values()].filter((k): k is KyCuThe => k != null).map((k) => `${k.tu}|${k.den}`))]
      .filter((k) => !soTheoKy.has(k))
      .map(async (k) => {
        const [tu, den] = k.split("|");
        const m = mocKy({ tu, den });
        soTheoKy.set(k, await soLieuTheoTaiKhoan(project.id, m.from, m.to, user, spIds));
      }),
  );
  const daTrao = await daTraoNhiemVu(project.id, dangChay.map((n) => n.id));
  const tenChon = await tenNguoi([...new Set(nhiemVu.flatMap((n) => n.userIds))]);
  const nguoiChon: NguoiChon[] = nguoi.map((u) => ({ id: u.id, ten: u.ten, vaiTro: NHAN_VAI_TRO[u.role] ?? u.role }));
  // Danh mục SP của ĐÚNG cửa hàng job — cho ô chọn sản phẩm khi đặt nhiệm vụ (chỉ admin cần).
  const cuaHang = laAdmin ? await khoaCuaHang(project.id) : null;
  const sanPham = cuaHang == null ? [] : (await getNhanhProductPicks(cuaHang)).map((p) => ({ nhanhId: p.nhanhId, code: p.code, name: p.name }));
  const chonSan = Number(sp.thuong) || undefined;
  const linkNgay = (d: string) => `/thuong?ngay=${d}`;
  const homQua = new Date(new Date(`${homNay}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Gift}
        title="Thưởng"
        description={`${project.name} · phân tích ngày ${ngay.slice(8)}/${ngay.slice(5, 7)}/${ngay.slice(0, 4)} · 100 điểm = 100.000₫`}
      />
      <form className="flex flex-wrap items-center gap-2" action="/thuong">
        <input type="date" name="ngay" defaultValue={ngay} max={homNay} className="border-input bg-card h-9 rounded-lg border px-2 text-sm pointer-coarse:h-11" />
        <button type="submit" className="bg-primary text-primary-foreground h-9 rounded-lg px-3 text-sm font-medium pointer-coarse:h-11">Xem</button>
        <Link href={linkNgay(homNay)} className={cn("rounded-full border px-3 py-1.5 text-xs", ngay === homNay ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>Hôm nay</Link>
        <Link href={linkNgay(homQua)} className={cn("rounded-full border px-3 py-1.5 text-xs", ngay === homQua ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>Hôm qua</Link>
      </form>

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Trophy} tone="green" accent label="Doanh thu tốt nhất ngày" value={topDt ? topDt.u.ten : "—"} sub={topDt ? `${formatMoney(topDt.s.doanhThu)} · ${topDt.s.soDon} đơn` : "Chưa có đơn"} />
        <StatTile icon={Zap} tone="amber" label="Hiệu quả nhất ngày" value={topHq ? topHq.u.ten : "—"} sub={topHq ? `${topHq.hq}% · ${topHq.s.soDon} đơn / ${topHq.tiepCan} khách` : "Chưa đủ số liệu (≥3 khách)"} />
        <StatTile icon={UsersRound} label="Làm việc nhiều nhất" value={topLam ? topLam.u.ten : "—"} sub={topLam ? `${topLam.s.khachLam} khách trên CRM` : "Chưa ai ghi việc"} />
        <StatTile icon={Coins} tone="primary" label="Điểm đã thưởng tháng này" count={diemThang} sub={`= ${formatMoney(tienCuaDiem(diemThang))}`} />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="hc-panel overflow-hidden">
          <h2 className="font-heading flex items-center gap-1.5 border-b px-3 py-2 text-sm">
            <TrendingUp className="size-4" aria-hidden /> Xếp hạng ngày
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Nhân viên</th>
                  <th className="px-3 py-2 text-right font-medium">Doanh thu</th>
                  <th className="px-3 py-2 text-right font-medium">Đơn</th>
                  <th className="px-3 py-2 text-right font-medium">Khách tiếp cận</th>
                  <th className="px-3 py-2 text-right font-medium">Hiệu quả</th>
                  <th className="px-3 py-2 text-right font-medium">Điểm tháng</th>
                  {laAdmin && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody>
                {dong.map((x, i) => (
                  <tr key={x.u.id} className="hover:bg-muted/40 border-b last:border-0">
                    <td className="text-muted-foreground px-3 py-2 tabular-nums">{i + 1}</td>
                    <td className="px-3 py-2">
                      <Link href={`/ho-so-sale/${x.u.id}?ky=ngay&v=${ngay}`} className="font-medium hover:underline">{x.u.ten}</Link>
                      <span className="text-muted-foreground ml-1.5 text-xs">{NHAN_VAI_TRO[x.u.role] ?? x.u.role}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums">{x.s.doanhThu > 0 ? formatMoney(x.s.doanhThu) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.s.soDon}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.tiepCan}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.hq != null ? `${x.hq}%` : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{(x.d?.thangNay ?? 0).toLocaleString("vi-VN")}</td>
                    {laAdmin && (
                      <td className="px-3 py-2 text-right">
                        <Link href={`/thuong?ngay=${ngay}&thuong=${x.u.id}#thuong`} className="text-primary text-xs font-semibold hover:underline">Thưởng</Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dong.length === 0 && <p className="text-muted-foreground px-3 py-4 text-sm">Job chưa có tài khoản đội bán.</p>}
          <p className="text-muted-foreground border-t px-3 py-2 text-xs">
            Doanh thu / đơn cùng cách tính tab Sale &amp; CSKH (tiền hàng đơn Nhanh trừ huỷ/hoàn). Khách tiếp cận = mess nhận (Sale) / data giao (CSKH), hoặc khách làm việc trên CRM nếu nhiều hơn. Hiệu quả = đơn ÷ khách tiếp cận, cần ≥ 3 khách.
          </p>
        </section>

        <div className="space-y-3">
          {laAdmin ? (
            <section className="hc-panel p-3">
              <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm"><Gift className="size-4" aria-hidden /> Thưởng điểm</h2>
              <FormThuong key={chonSan ?? 0} projectId={project.id} nguoi={nguoiChon} chonSan={chonSan} />
            </section>
          ) : (
            <p className="hc-panel text-muted-foreground p-3 text-xs">Chỉ admin thưởng điểm và đặt nhiệm vụ — quản lý xem phân tích.</p>
          )}
          {laAdmin && (
            <section className="hc-panel p-3">
              <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm"><Target className="size-4" aria-hidden /> Đặt nhiệm vụ</h2>
              <FormNhiemVu projectId={project.id} nguoi={nguoiChon} homNay={homNay} sanPham={sanPham} />
            </section>
          )}
        </div>
      </div>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm"><Target className="size-4" aria-hidden /> Nhiệm vụ ({dangChay.length} đang chạy)</h2>
        {nhiemVu.length === 0 && <p className="text-muted-foreground text-sm">Chưa có nhiệm vụ nào{laAdmin ? " — đặt ở khung bên trên." : "."}</p>}
        <div className="space-y-2">
          {nhiemVu.map((n) => {
            const k = n.dangChay ? kyCua.get(n.id) ?? null : null;
            const so = k ? soTheoKy.get(`${k.tu}|${k.den}`) : undefined;
            const ap = nguoi.filter((u) => apDungCho(n, u));
            return (
              <div key={n.id} className={cn("border-border rounded-lg border p-2.5", !n.dangChay && "opacity-60")}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {n.ten} <span className="text-primary ml-1 text-sm font-semibold">+{n.diem.toLocaleString("vi-VN")} điểm</span>
                      {!n.dangChay && <span className="text-muted-foreground ml-1 text-xs">· tạm dừng</span>}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {moTaChiTieu(n)} · {NHAN_KY[n.ky]}{n.ky === "khoang" && n.tuNgay ? ` (${n.tuNgay.slice(8)}/${n.tuNgay.slice(5, 7)}–${n.denNgay?.slice(8)}/${n.denNgay?.slice(5, 7)})` : ""} · {n.apDung === "chon" ? n.userIds.map((id) => tenChon.get(id) ?? `#${id}`).join(", ") : NHAN_AP_DUNG[n.apDung]}
                      {n.moTa ? ` · ${n.moTa}` : ""}
                    </p>
                  </div>
                  {laAdmin && <NutNhiemVu projectId={project.id} id={n.id} dangChay={n.dangChay} />}
                </div>
                {n.dangChay && !k && <p className="text-muted-foreground mt-1 text-xs">Ngày đang xem nằm ngoài đợt.</p>}
                {k && (
                  <div className="mt-2 space-y-1">
                    <p className="text-muted-foreground text-[11px] font-semibold uppercase">Kỳ {k.nhan}</p>
                    {ap.map((u) => {
                      const td = tienDo(n, so?.get(u.id) ?? rong);
                      const trao = daTrao.has(`${n.id}:${u.id}:${k.key}`);
                      return (
                        <div key={u.id} className="flex items-center gap-2 text-sm">
                          <span className="w-32 shrink-0 truncate sm:w-40">{u.ten}</span>
                          {td ? (
                            <span className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="bg-muted h-2 min-w-0 flex-1 overflow-hidden rounded-full">
                                <span className={cn("block h-full rounded-full", td.dat ? "bg-status-chot" : "bg-primary")} style={{ width: `${td.phanTram}%` }} />
                              </span>
                              <span className="text-muted-foreground w-24 shrink-0 text-right text-xs tabular-nums">
                                {n.chiTieu === "doanh_thu" ? `${Math.round(td.giaTri / 1000).toLocaleString("vi-VN")}k` : td.giaTri.toLocaleString("vi-VN")} / {n.chiTieu === "doanh_thu" ? `${Math.round(td.mucTieu / 1000).toLocaleString("vi-VN")}k` : td.mucTieu.toLocaleString("vi-VN")}
                              </span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground flex-1 text-xs">Admin xác nhận</span>
                          )}
                          <span className="w-28 shrink-0 text-right">
                            {trao ? (
                              <span className="text-status-chot text-xs font-semibold">✓ Đã trao</span>
                            ) : laAdmin && (td == null || td.dat) ? (
                              <NutTrao projectId={project.id} nhiemVuId={n.id} userId={u.id} ngay={ngay} diem={n.diem} />
                            ) : td?.dat ? (
                              <span className="text-status-chot text-xs">Đạt</span>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                    {ap.length === 0 && <p className="text-muted-foreground text-xs">Không có ai thuộc nhóm áp dụng.</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <TongKetThuongPhat
        thang={thang}
        thangNay={thangNay}
        duongDan="/thuong"
        giuThem={sp.ngay ? { ngay } : undefined}
        nguoi={nguoi.map((u) => ({ id: u.id, ten: u.ten, vaiTro: NHAN_VAI_TRO[u.role] ?? u.role, active: u.active }))}
        theoNguoi={tk.theoNguoi}
        khoan={tk.khoan}
      />

      <section className="hc-panel overflow-hidden">
        <h2 className="font-heading flex items-center gap-1.5 border-b px-3 py-2 text-sm"><Award className="size-4" aria-hidden /> Lịch sử thưởng gần đây</h2>
        <BangLichSu ds={lichSu} projectId={project.id} xoaDuoc={laAdmin} hienTen />
      </section>
    </div>
  );
}

function BangLichSu({ ds, projectId, xoaDuoc, hienTen }: { ds: Awaited<ReturnType<typeof lichSuThuong>>; projectId: number; xoaDuoc: boolean; hienTen: boolean }) {
  if (ds.length === 0) return <p className="text-muted-foreground px-3 py-4 text-sm">Chưa có khoản thưởng nào.</p>;
  return (
    <ul className="divide-border divide-y">
      {ds.map((d) => (
        <li key={d.id} className="flex items-start gap-3 px-3 py-2 text-sm">
          <span className="text-primary w-20 shrink-0 font-semibold tabular-nums">+{d.diem.toLocaleString("vi-VN")}</span>
          <span className="min-w-0 flex-1">
            {hienTen && <b className="mr-1">{d.ten}</b>}
            <span>{d.lyDo}</span>
            <span className="text-muted-foreground block text-xs">
              {formatDateTime(d.luc)} · {formatMoney(tienCuaDiem(d.diem))} · thưởng bởi {d.nguoiThuong}
            </span>
          </span>
          {xoaDuoc && <NutXoaThuong projectId={projectId} id={d.id} />}
        </li>
      ))}
    </ul>
  );
}

/** Màn của nhân viên: điểm của mình, nhiệm vụ đang chạy kèm tiến độ, lịch sử nhận thưởng. */
async function ThuongCuaToi({
  projectId,
  tenJob,
  user,
  homNay,
  dauThang,
  thang,
}: {
  projectId: number;
  tenJob: string;
  user: Pick<User, "id" | "role">;
  homNay: string;
  dauThang: Date;
  thang: string;
}) {
  const [diem, nhiemVu, lichSu, tk] = await Promise.all([
    diemTheoNguoi(projectId, dauThang),
    dsNhiemVu(projectId, true),
    lichSuThuong(projectId, { userId: user.id, limit: 50 }),
    tongKetThang(projectId, thang, user.id),
  ]);
  const cuaToi: { n: NhiemVu; k: KyCuThe }[] = nhiemVu
    .filter((n) => apDungCho(n, user))
    .map((n) => ({ n, k: kyChuaNgay(n, homNay) }))
    .filter((x): x is { n: NhiemVu; k: KyCuThe } => x.k != null);
  const soTheoKy = new Map<string, SoLieuDayDu>();
  const spIds = maSpCua(cuaToi.map((x) => x.n));
  await Promise.all(
    [...new Set(cuaToi.filter((x) => x.n.chiTieu !== "tay").map((x) => `${x.k.tu}|${x.k.den}`))].map(async (key) => {
      const [tu, den] = key.split("|");
      const m = mocKy({ tu, den });
      const so = (await soLieuTheoTaiKhoan(projectId, m.from, m.to, user, spIds)).get(user.id);
      if (so) soTheoKy.set(key, so);
    }),
  );
  const daTrao = await daTraoNhiemVu(projectId, cuaToi.map((x) => x.n.id));
  const toi = diem.get(user.id) ?? { tong: 0, thangNay: 0 };
  const rong: SoLieuDayDu = { doanhThu: 0, soDon: 0, nhan: 0, khachLam: 0 };

  return (
    <div className="space-y-3">
      <PageHeader icon={Gift} title="Thưởng" description={`${tenJob} · làm tốt, hoàn thành nhiệm vụ để nhận điểm · 100 điểm = 100.000₫`} />
      <div className="hc-stagger grid grid-cols-2 gap-3">
        <StatTile icon={Coins} tone="green" accent label="Điểm tháng này" count={toi.thangNay} sub={`= ${formatMoney(tienCuaDiem(toi.thangNay))}`} />
        <StatTile icon={Award} label="Tổng điểm đã nhận" count={toi.tong} sub={`= ${formatMoney(tienCuaDiem(toi.tong))}`} />
      </div>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm"><Target className="size-4" aria-hidden /> Nhiệm vụ để nhận thưởng</h2>
        {cuaToi.length === 0 && <p className="text-muted-foreground text-sm">Hiện chưa có nhiệm vụ nào cho bạn.</p>}
        <div className="space-y-2">
          {cuaToi.map(({ n, k }) => {
            const td = tienDo(n, soTheoKy.get(`${k.tu}|${k.den}`) ?? rong);
            const trao = daTrao.has(`${n.id}:${user.id}:${k.key}`);
            return (
              <div key={n.id} className="border-border rounded-lg border p-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">{n.ten}</p>
                  <span className="text-primary text-sm font-semibold">+{n.diem.toLocaleString("vi-VN")} điểm · {formatMoney(tienCuaDiem(n.diem))}</span>
                </div>
                <p className="text-muted-foreground text-xs">
                  {moTaChiTieu(n)} · {NHAN_KY[n.ky]} · kỳ này: {k.nhan}{n.moTa ? ` · ${n.moTa}` : ""}
                </p>
                {td && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="bg-muted h-2.5 min-w-0 flex-1 overflow-hidden rounded-full">
                      <span className={cn("block h-full rounded-full", td.dat ? "bg-status-chot" : "bg-primary")} style={{ width: `${td.phanTram}%` }} />
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {n.chiTieu === "doanh_thu" ? `${formatMoney(td.giaTri)} / ${formatMoney(td.mucTieu)}` : `${td.giaTri} / ${td.mucTieu}`}
                    </span>
                  </div>
                )}
                <p className={cn("mt-1 text-xs font-semibold", trao || td?.dat ? "text-status-chot" : "text-muted-foreground")}>
                  {trao ? "✓ Đã nhận thưởng kỳ này" : td?.dat ? "Đã đạt — chờ admin trao thưởng" : td ? `Còn thiếu ${n.chiTieu === "doanh_thu" ? formatMoney(td.mucTieu - td.giaTri) : (td.mucTieu - td.giaTri).toLocaleString("vi-VN")}` : "Hoàn thành thì admin xác nhận và trao thưởng"}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <TongKetThuongPhat
        thang={thang}
        thangNay={homNay.slice(0, 7)}
        duongDan="/thuong"
        nguoi={[{ id: user.id, ten: "Của tôi", vaiTro: "", active: true }]}
        theoNguoi={tk.theoNguoi}
        khoan={tk.khoan}
        hienTen={false}
      />

      <section className="hc-panel overflow-hidden">
        <h2 className="font-heading flex items-center gap-1.5 border-b px-3 py-2 text-sm"><Award className="size-4" aria-hidden /> Điểm thưởng đã nhận</h2>
        <BangLichSu ds={lichSu} projectId={projectId} xoaDuoc={false} hienTen={false} />
      </section>
    </div>
  );
}
