import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Medal, Minus, Trophy } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { bangDiemCskhTuan, bangDiemTuan } from "@/lib/bang-diem-tuan";
import {
  MAU_NHO_HOI_THOAI,
  tinhDiem,
  tinhDiemCskh,
  tuanCua,
  tuanTruoc,
  xuHuong,
  type DongDiemCskhDayDu,
  type DongDiemDayDu,
} from "@/lib/bang-diem-tuan-thuan";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bảng điểm tuần · Hương Chất Kids - CRM" };

/**
 * BẢNG ĐIỂM TUẦN (01/12/2026, lib/bang-diem-tuan*.ts). Hai đội, hai bảng (`?doi=page|cham`):
 * Sale page (thẻ hội thoại) · CSKH & Resale (khách giao chăm + việc D3…D60). Admin/QL: cả bảng + so tuần
 * trước. Nhân viên: chỉ dòng của mình + thứ hạng (luật pham-vi-don: nhân viên chỉ xem doanh số của mình).
 */
export default async function BangDiemTuanPage({ searchParams }: { searchParams: Promise<{ tuan?: string; doi?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page", "resale", "cskh"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const quanLy = user.role === "admin" || user.role === "ql";
  const sp = await searchParams;
  const tuan = tuanCua(sp.tuan);
  const truoc = tuanCua(tuanTruoc(tuan.tu));
  const doi: "page" | "cham" =
    sp.doi === "cham" || sp.doi === "page" ? sp.doi : user.role === "resale" || user.role === "cskh" ? "cham" : "page";
  const khung = { quanLy, doi, tuan, truoc, projectName: project.name };

  if (doi === "cham") {
    const [a, b] = await Promise.all([
      bangDiemCskhTuan(project.id, tuan.from, tuan.to),
      bangDiemCskhTuan(project.id, truoc.from, truoc.to),
    ]);
    const ds = tinhDiemCskh(a);
    const dsTruoc = new Map(tinhDiemCskh(b).map((d) => [d.nsId, d]));
    const cuaToi = ds.findIndex((d) => d.userId === user.id);
    const hien = quanLy ? ds : cuaToi >= 0 ? [ds[cuaToi]] : [];
    return (
      <Khung {...khung}>
        <p className="text-muted-foreground text-xs">
          Điểm 0–100: doanh thu 40 · việc chăm D3…D60 đúng hạn 25 · số khách đã chăm trong tuần 20 · % khách được giao trong tuần
          đã chăm 15 (phần nào không có số thì bỏ ra, chia lại phần còn lại) · −2 mỗi đơn huỷ/hoàn (tối đa −10). Doanh thu, đơn,
          khách nhận cùng số tab Sale &amp; CSKH.
        </p>
        {hien.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title={quanLy ? "Chưa có dữ liệu tuần này" : "Bạn không có trong bảng đội CSKH & Resale"}
            description={quanLy ? "Chưa có ai trong nhóm CSKH đang làm." : "Xem tab Sale page, hoặc nhờ quản lý nối tài khoản ở trang Sale & CSKH."}
          />
        ) : (
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="p-2 font-medium">Hạng</th>
                  <th className="p-2 font-medium">Nhân viên</th>
                  <th className="p-2 text-right font-medium">Điểm</th>
                  <th className="p-2 text-right font-medium">Doanh thu</th>
                  <th className="p-2 text-right font-medium">Đơn</th>
                  <th className="p-2 text-right font-medium">Khách đã chăm</th>
                  <th className="p-2 text-right font-medium">Việc D đúng hạn</th>
                  <th className="p-2 text-right font-medium">Khách nhận · đã chăm</th>
                  <th className="p-2 text-right font-medium">Giá trị TB</th>
                  <th className="p-2 text-right font-medium">Huỷ/hoàn</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {hien.map((d) => (
                  <DongCham key={d.nsId} d={d} hang={ds.indexOf(d) + 1} tong={ds.length} cu={dsTruoc.get(d.nsId)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Khung>
    );
  }

  const [nay, cu] = await Promise.all([
    bangDiemTuan(project.id, tuan.from, tuan.to),
    bangDiemTuan(project.id, truoc.from, truoc.to),
  ]);
  const ds = tinhDiem(nay.dong);
  const dsTruoc = new Map(tinhDiem(cu.dong).map((d) => [d.nsId, d]));
  const cuaToi = ds.findIndex((d) => d.userId === user.id);
  const hien = quanLy ? ds : cuaToi >= 0 ? [ds[cuaToi]] : [];

  return (
    <Khung {...khung}>
      <p className="text-muted-foreground text-xs">
        Điểm 0–100: doanh thu 40 · tỉ lệ ra đơn 25 · % xin được SĐT 15 · giữ khách 20 (−5 mỗi lượt khách bị bỏ quá 24 giờ, −2 mỗi đơn
        huỷ/hoàn). Doanh thu, đơn, hội thoại cùng số tab Sale &amp; CSKH. Dưới {MAU_NHO_HOI_THOAI} hội thoại là mẫu nhỏ.
      </p>

      {hien.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title={quanLy ? "Chưa có dữ liệu tuần này" : "Bạn không có trong bảng đội Sale page"}
          description={
            quanLy
              ? "Chưa có hội thoại hay đơn của đội Sale page trong tuần."
              : "Xem tab CSKH & Resale, hoặc nhờ quản lý nối tài khoản với thẻ tên Pancake và tên NV Nhanh ở trang Sale & CSKH."
          }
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
          <b>{nay.chuaAiNhan.hoiThoai.toLocaleString("vi-VN")}</b> hội thoại có khách nhắn trong tuần nhưng <b>chưa ai nhận</b> (không
          thẻ tên, hoặc thẻ của người đã nghỉ)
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
    </Khung>
  );
}

type Tuan = ReturnType<typeof tuanCua>;

function Khung({
  quanLy,
  doi,
  tuan,
  truoc,
  projectName,
  children,
}: {
  quanLy: boolean;
  doi: "page" | "cham";
  tuan: Tuan;
  truoc: Tuan;
  projectName: string;
  children: React.ReactNode;
}) {
  const sau = tuanCua(new Date(tuan.to.getTime() + 86_400_000).toISOString().slice(0, 10));
  // eslint-disable-next-line react-hooks/purity -- trang server, dựng lại mỗi lần mở: lấy giờ hiện tại là đúng ý
  const dangLaTuanNay = tuan.to.getTime() >= Date.now();
  const nut = "hc-panel inline-flex items-center gap-1 border px-2.5 py-1.5 text-xs pointer-coarse:min-h-11";
  return (
    <div className="space-y-3">
      <PageHeader
        icon={Trophy}
        title={doi === "page" ? "Bảng điểm tuần Sale page" : "Bảng điểm tuần CSKH & Resale"}
        description={`${projectName} · ${tuan.nhan}${dangLaTuanNay ? " (đang chạy)" : ""} · so với ${truoc.nhan}`}
        actions={
          <div className="flex gap-1.5">
            <Link href={`/bang-diem-tuan?tuan=${truoc.tu}&doi=${doi}`} className={nut}>
              <ChevronLeft className="size-3.5" /> Tuần trước
            </Link>
            {!dangLaTuanNay && (
              <Link href={`/bang-diem-tuan?tuan=${sau.tu}&doi=${doi}`} className={nut}>
                Tuần sau <ChevronRight className="size-3.5" />
              </Link>
            )}
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-1.5" role="tablist">
        {(
          [
            ["page", "Sale page"],
            ["cham", "CSKH & Resale"],
          ] as const
        ).map(([k, nhan]) => (
          <Link
            key={k}
            role="tab"
            aria-selected={doi === k}
            href={`/bang-diem-tuan?tuan=${tuan.tu}&doi=${k}`}
            className={cn(
              "inline-flex items-center rounded-full border px-3 py-1.5 text-xs pointer-coarse:min-h-11",
              doi === k ? "border-primary bg-primary/15 text-primary font-semibold" : "text-muted-foreground",
            )}
          >
            {nhan}
          </Link>
        ))}
        {!quanLy && <span className="text-muted-foreground text-xs">Bạn chỉ thấy dòng của mình và thứ hạng.</span>}
      </div>
      {children}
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

function HangO({ hang, tong }: { hang: number; tong: number }) {
  return (
    <td className="p-2">
      <span className="inline-flex items-center gap-1 font-semibold">
        {hang <= 3 && <Medal className={cn("size-4", hang === 1 ? "text-amber-500" : hang === 2 ? "text-zinc-400" : "text-orange-700")} />}
        {hang}/{tong}
      </span>
    </td>
  );
}

function Dong({ d, hang, tong, cu }: { d: DongDiemDayDu; hang: number; tong: number; cu: DongDiemDayDu | undefined }) {
  return (
    <tr className={cn("border-border/60 border-t", d.mauNho && "opacity-60")}>
      <HangO hang={hang} tong={tong} />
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

function DongCham({ d, hang, tong, cu }: { d: DongDiemCskhDayDu; hang: number; tong: number; cu: DongDiemCskhDayDu | undefined }) {
  return (
    <tr className="border-border/60 border-t">
      <HangO hang={hang} tong={tong} />
      <td className="p-2 font-medium">
        {d.ten}
        {d.vaiTro === "cskh" && <span className="text-muted-foreground ml-1 text-[10px]">CSKH page</span>}
      </td>
      <td className="p-2 text-right text-base font-semibold">
        {d.diem}
        <MuiTen nay={d.diem} truoc={cu?.diem ?? null} />
      </td>
      <td className="p-2 text-right">
        {formatMoney(d.doanhThu)}
        <MuiTen nay={d.doanhThu} truoc={cu?.doanhThu ?? null} />
      </td>
      <td className="p-2 text-right">{d.soDon}</td>
      <td className="p-2 text-right">
        {d.khachCham}
        <MuiTen nay={d.khachCham} truoc={cu?.khachCham ?? null} />
      </td>
      <td className="p-2 text-right">
        {d.pctDungHan == null ? "—" : `${d.pctDungHan}%`}
        <span className="text-muted-foreground text-[10px]">
          {" "}
          {d.viecDungHan}/{d.viecDenHan}
        </span>
        <MuiTen nay={d.pctDungHan} truoc={cu?.pctDungHan ?? null} />
      </td>
      <td className="p-2 text-right">
        {d.nhan} · {d.daCham}
      </td>
      <td className="p-2 text-right">{d.giaTriTb == null ? "—" : formatMoney(d.giaTriTb)}</td>
      <td className="p-2 text-right">
        {d.huyHoan}
        <MuiTen nay={d.huyHoan} truoc={cu?.huyHoan ?? null} nguoc />
      </td>
    </tr>
  );
}
