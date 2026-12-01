import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Medal, Minus, Trophy } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { bangDiemTuan } from "@/lib/bang-diem-tuan";
import { MAU_NHO_HOI_THOAI, tinhDiem, tuanCua, tuanTruoc, xuHuong, type DongDiemDayDu } from "@/lib/bang-diem-tuan-thuan";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bảng điểm tuần Sale page · Hương Chất Kids - CRM" };

/**
 * BẢNG ĐIỂM TUẦN SALE PAGE (01/12/2026, lib/bang-diem-tuan*.ts). Admin/QL: cả bảng + so tuần trước.
 * Sale page: chỉ dòng của mình + thứ hạng (luật pham-vi-don: nhân viên chỉ xem doanh số của mình).
 */
export default async function BangDiemTuanPage({ searchParams }: { searchParams: Promise<{ tuan?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const quanLy = user.role === "admin" || user.role === "ql";
  const tuan = tuanCua((await searchParams).tuan);
  const truoc = tuanCua(tuanTruoc(tuan.tu));
  const [nay, cu] = await Promise.all([
    bangDiemTuan(project.id, tuan.from, tuan.to),
    bangDiemTuan(project.id, truoc.from, truoc.to),
  ]);
  const ds = tinhDiem(nay.dong);
  const dsTruoc = new Map(tinhDiem(cu.dong).map((d) => [d.nsId, d]));
  const cuaToi = ds.findIndex((d) => d.userId === user.id);
  const hien = quanLy ? ds : cuaToi >= 0 ? [ds[cuaToi]] : [];
  const sau = tuanCua(new Date(tuan.to.getTime() + 86_400_000).toISOString().slice(0, 10));
  // eslint-disable-next-line react-hooks/purity -- trang server, dựng lại mỗi lần mở: lấy giờ hiện tại là đúng ý
  const dangLaTuanNay = tuan.to.getTime() >= Date.now();

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Trophy}
        title="Bảng điểm tuần Sale page"
        description={`${project.name} · ${tuan.nhan}${dangLaTuanNay ? " (đang chạy)" : ""} · so với ${truoc.nhan}`}
        actions={
          <div className="flex gap-1.5">
            <Link href={`/bang-diem-tuan?tuan=${truoc.tu}`} className="hc-panel inline-flex items-center gap-1 border px-2.5 py-1.5 text-xs pointer-coarse:min-h-11">
              <ChevronLeft className="size-3.5" /> Tuần trước
            </Link>
            {!dangLaTuanNay && (
              <Link href={`/bang-diem-tuan?tuan=${sau.tu}`} className="hc-panel inline-flex items-center gap-1 border px-2.5 py-1.5 text-xs pointer-coarse:min-h-11">
                Tuần sau <ChevronRight className="size-3.5" />
              </Link>
            )}
          </div>
        }
      />
      <p className="text-muted-foreground text-xs">
        Điểm 0–100: doanh thu 40 · tỉ lệ ra đơn 25 · % xin được SĐT 15 · giữ khách 20 (−5 mỗi lượt khách bị bỏ quá 24 giờ, −2 mỗi đơn
        huỷ/hoàn). Doanh thu, đơn, hội thoại cùng số tab Sale &amp; CSKH. Dưới {MAU_NHO_HOI_THOAI} hội thoại là mẫu nhỏ.
      </p>

      {hien.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title={quanLy ? "Chưa có dữ liệu tuần này" : "Tài khoản chưa có trong bảng nhân sự bán hàng"}
          description={quanLy ? "Chưa có hội thoại hay đơn của đội Sale page trong tuần." : "Nhờ quản lý nối tài khoản với thẻ tên Pancake và tên NV Nhanh ở trang Sale & CSKH."}
        />
      ) : (
        <div className="hc-panel overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr>
                <th className="p-2 font-medium">Hạng</th>
                <th className="p-2 font-medium">Nhân viên</th>
                <th className="p-2 text-right font-medium">Điểm</th>
                <th className="p-2 text-right font-medium">Doanh thu</th>
                <th className="p-2 text-right font-medium">Đơn</th>
                <th className="p-2 text-right font-medium">Hội thoại nhận</th>
                <th className="p-2 text-right font-medium">Tỉ lệ ra đơn</th>
                <th className="p-2 text-right font-medium">Giá trị TB</th>
                <th className="p-2 text-right font-medium">% xin SĐT</th>
                <th className="p-2 text-right font-medium">Bỏ sót 24h</th>
                <th className="p-2 text-right font-medium">Huỷ/hoàn</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {hien.map((d) => (
                <Dong key={d.nsId} d={d} hang={ds.indexOf(d) + 1} tong={ds.length} cu={dsTruoc.get(d.nsId)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {quanLy && (nay.chuaAiNhan.hoiThoai > 0 || nay.chuaAiNhan.boSot > 0) && (
        <p className="hc-panel border-amber-500/40 border p-3 text-sm">
          <b>{nay.chuaAiNhan.hoiThoai.toLocaleString("vi-VN")}</b> hội thoại có khách nhắn trong tuần nhưng <b>chưa ai nhận</b> (không thẻ tên, hoặc thẻ của người đã nghỉ)
          {nay.chuaAiNhan.boSot > 0 && (
            <>
              , trong đó <b>{nay.chuaAiNhan.boSot}</b> lượt khách bị bỏ quá 24 giờ
            </>
          )}
          . Gắn thẻ tên khi nhận khách để doanh số và trách nhiệm tính đúng người. Xem{" "}
          <Link href="/khach-dang-cho?loc=chua" className="text-primary hover:underline">
            khách chưa ai nhận
          </Link>
          .
        </p>
      )}
    </div>
  );
}

function MuiTen({ nay, truoc, nguoc }: { nay: number | null; truoc: number | null; nguoc?: boolean }) {
  const x = xuHuong(nay, truoc);
  if (!x) return null;
  const tot = nguoc ? x === "giam" : x === "tang";
  const Icon = x === "tang" ? ArrowUpRight : x === "giam" ? ArrowDownRight : Minus;
  return (
    <Icon
      className={cn("ml-0.5 inline size-3.5", x === "bang" ? "text-muted-foreground" : tot ? "text-emerald-500" : "text-rose-500")}
      aria-label={x === "tang" ? "tăng so tuần trước" : x === "giam" ? "giảm so tuần trước" : "bằng tuần trước"}
    />
  );
}

function Dong({ d, hang, tong, cu }: { d: DongDiemDayDu; hang: number; tong: number; cu: DongDiemDayDu | undefined }) {
  return (
    <tr className={cn("border-border/60 border-t", d.mauNho && "opacity-60")}>
      <td className="p-2">
        <span className="inline-flex items-center gap-1 font-semibold">
          {hang <= 3 && <Medal className={cn("size-4", hang === 1 ? "text-amber-500" : hang === 2 ? "text-zinc-400" : "text-orange-700")} />}
          {hang}/{tong}
        </span>
      </td>
      <td className="p-2 font-medium">{d.ten}</td>
      <td className="p-2 text-right text-base font-semibold">
        {d.diem}
        <MuiTen nay={d.diem} truoc={cu?.diem ?? null} />
      </td>
      <td className="p-2 text-right">
        {formatMoney(d.doanhThu)}
        <MuiTen nay={d.doanhThu} truoc={cu?.doanhThu ?? null} />
      </td>
      <td className="p-2 text-right">{d.soDon}</td>
      <td className="p-2 text-right">{d.hoiThoai.toLocaleString("vi-VN")}</td>
      <td className="p-2 text-right">
        {d.tiLeDon == null ? "—" : `${d.tiLeDon}%`}
        {d.mauNho ? <span className="text-muted-foreground text-[10px]"> mẫu nhỏ</span> : <MuiTen nay={d.tiLeDon} truoc={cu?.tiLeDon ?? null} />}
      </td>
      <td className="p-2 text-right">{d.giaTriTb == null ? "—" : formatMoney(d.giaTriTb)}</td>
      <td className="p-2 text-right">
        {d.pctSdt == null ? "—" : `${d.pctSdt}%`}
        <MuiTen nay={d.pctSdt} truoc={cu?.pctSdt ?? null} />
      </td>
      <td className={cn("p-2 text-right", d.boSot > 0 && "font-semibold text-rose-600 dark:text-rose-300")}>
        {d.boSot}
        <MuiTen nay={d.boSot} truoc={cu?.boSot ?? null} nguoc />
      </td>
      <td className="p-2 text-right">
        {d.huyHoan}
        <MuiTen nay={d.huyHoan} truoc={cu?.huyHoan ?? null} nguoc />
      </td>
    </tr>
  );
}
