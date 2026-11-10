import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardPen } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatDateTime } from "@/lib/format";
import { cuaHangCuaJob } from "@/lib/kho";
import { dsPhieuNhap } from "@/lib/kho-nhap-dau";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { NhanNhanh, ThaoTacPhieu } from "../../nhap-dau-client";
import { NutInXuat } from "@/components/nut-in-xuat";

export const metadata = { title: "Phiếu nhập kho · Hương Chất Kids - CRM" };

const ngayVn = (iso: string) => iso.split("-").reverse().join("/");
const so = (n: number) => n.toLocaleString("vi-VN");

/**
 * PHIẾU NHẬP KHO ĐẦY ĐỦ (10/11/2026 — chủ gửi mẫu chứng từ mua hàng của phần mềm kế toán; bấm số phiếu ở danh sách ra trang này).
 * Tiền (đơn giá, chiết khấu, giá trị) chỉ admin thấy — luật giá vốn 30/10/2026; kho / QL thấy mã, tên, số lượng.
 */
export default async function PhieuNhapPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "kho"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const ch = await cuaHangCuaJob(project.id);
  if (!ch) notFound();
  const [goc] = await dsPhieuNhap(ch.khoa, { id }, 1);
  if (!goc) notFound();
  const xemTien = user.role === "admin";
  // Không gửi số tiền xuống trình duyệt khi không phải admin.
  const p = xemTien ? goc : { ...goc, tongTien: 0, tienCk: 0, giaTri: 0, dong: goc.dong.map((d) => ({ ...d, donGia: 0, tyLeCk: 0, tienCk: 0, giaTri: 0 })) };
  const tongSl = p.dong.reduce((t, d) => t + d.sl, 0);

  return (
    <div className="hc-vung-in space-y-3">
      <Link href="/kho?tab=nhap" className="print:hidden text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" /> Danh sách phiếu nhập
      </Link>
      <PageHeader icon={ClipboardPen} title={`Phiếu nhập kho ${p.soPhieu}`} description={`${project.name} · nhập kho trong CRM`} />

      <section className="hc-panel grid gap-x-6 gap-y-3 p-4 text-sm md:grid-cols-[1fr_1fr_auto]">
        <div className="space-y-3">
          <O nhan="Nhà cung cấp" gt={p.ncc} />
          <O nhan="Người giao hàng" gt={p.nguoiGiao} />
          <O nhan="Nhân viên mua hàng" gt={p.nvMua} />
        </div>
        <div className="space-y-3">
          <O nhan="Diễn giải" gt={p.dienGiai} />
          <O nhan="Người lập" gt={p.boi ? `${p.boi} · ${formatDateTime(p.luc)}` : formatDateTime(p.luc)} />
          <div>
            <p className="text-muted-foreground text-xs">Nhanh</p>
            <div className="mt-0.5">
              <NhanNhanh p={p} />
            </div>
            {p.nhanhLoi && <p className="text-destructive mt-1 text-xs">{p.nhanhLoi}</p>}
          </div>
        </div>
        <div className="space-y-3 md:min-w-[200px] md:text-right">
          <O nhan="Ngày hạch toán" gt={ngayVn(p.ngay)} />
          <O nhan="Số phiếu nhập" gt={p.soPhieu} mono />
          {xemTien && (
            <div>
              <p className="text-muted-foreground text-xs">Tổng tiền thanh toán</p>
              <p className="font-heading text-2xl font-bold tabular-nums">{so(p.giaTri)}</p>
            </div>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <ThaoTacPhieu projectId={project.id} phieu={p} laAdmin={user.role === "admin"} sauKhiXoa="/kho?tab=nhap" />
        <div className="ml-auto">
          <NutInXuat />
        </div>
      </div>

      <section className="hc-panel space-y-3 p-3">
        <h2 className="font-heading text-sm font-semibold">Hàng tiền</h2>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[720px] border-collapse text-sm tabular-nums">
            <thead className="bg-muted text-xs">
              <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold">
                <th>#</th>
                <th className="text-left">Mã hàng</th>
                <th className="text-left">Tên hàng</th>
                <th className="text-left">Kho</th>
                <th>ĐVT</th>
                <th className="text-right">Số lượng</th>
                {xemTien && <th className="text-right">Đơn giá</th>}
                {xemTien && <th className="text-right">Thành tiền</th>}
                {xemTien && <th className="text-right">Tỷ lệ CK (%)</th>}
                {xemTien && <th className="text-right">Tiền chiết khấu</th>}
                {xemTien && <th className="text-right">Giá trị nhập kho</th>}
              </tr>
            </thead>
            <tbody>
              {p.dong.map((d, i) => (
                <tr key={d.id} className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                  <td className="text-center">{i + 1}</td>
                  <td className="font-mono text-xs whitespace-nowrap">
                    <Link href={`/kho/so-chi-tiet/${d.pid}`} className="text-primary hover:underline">
                      {d.ma ?? `#${d.pid}`}
                    </Link>
                  </td>
                  <td>{d.ten ?? `SP #${d.pid}`}</td>
                  <td className="text-xs">{project.name}</td>
                  <td className="text-center text-xs">{d.dvt ?? ""}</td>
                  <td className="text-right">{so(d.sl)}</td>
                  {xemTien && <td className="text-right">{d.donGia ? so(d.donGia) : <span className="text-amber-700">chưa có</span>}</td>}
                  {xemTien && <td className="text-right">{so(d.sl * d.donGia)}</td>}
                  {xemTien && <td className="text-right">{d.tyLeCk ? d.tyLeCk.toLocaleString("vi-VN") : ""}</td>}
                  {xemTien && <td className="text-right">{d.tienCk ? so(d.tienCk) : ""}</td>}
                  {xemTien && <td className="text-right font-semibold">{so(d.giaTri)}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted font-semibold">
              <tr className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                <td colSpan={5}>Tổng số: {p.dong.length} dòng</td>
                <td className="text-right">{so(tongSl)}</td>
                {xemTien && <td />}
                {xemTien && <td className="text-right">{so(p.tongTien)}</td>}
                {xemTien && <td />}
                {xemTien && <td className="text-right">{so(p.tienCk)}</td>}
                {xemTien && <td className="text-right">{so(p.giaTri)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
        {xemTien && (
          <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm tabular-nums">
            <dt>Tổng tiền hàng</dt>
            <dd className="text-right">{so(p.tongTien)}</dd>
            <dt>Tiền chiết khấu</dt>
            <dd className="text-right">{so(p.tienCk)}</dd>
            <dt className="border-t pt-1 font-semibold">Tổng tiền thanh toán</dt>
            <dd className="border-t pt-1 text-right font-semibold">{so(p.giaTri)}</dd>
            <dt className="font-semibold">Giá trị nhập kho</dt>
            <dd className="text-right font-semibold">{so(p.giaTri)}</dd>
          </dl>
        )}
      </section>
    </div>
  );
}

function O({ nhan, gt, mono }: { nhan: string; gt: string | null; mono?: boolean }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{nhan}</p>
      <p className={mono ? "font-mono font-semibold" : "font-medium"}>{gt || <span className="text-muted-foreground font-normal">—</span>}</p>
    </div>
  );
}
