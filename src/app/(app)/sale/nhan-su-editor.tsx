"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, LoaderCircle, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import type { ChoTrung, DongNhanSu, NhomBanHang } from "@/lib/nhan-su-ban-hang";
import type { SoLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { luuNhanSu, xoaNhanSu } from "./actions";

type Nhap = {
  id: number | null;
  ten: string;
  nhom: NhomBanHang;
  userId: string;
  thePancake: string;
  tenNhanh: string;
  dangLam: boolean;
};

const tuDong = (d: DongNhanSu): Nhap => ({
  id: d.id,
  ten: d.ten,
  nhom: d.nhom,
  userId: d.userId ? String(d.userId) : "",
  thePancake: d.thePancake.join(", "),
  tenNhanh: d.tenNhanh.join(", "),
  dangLam: d.dangLam,
});

const oNhap =
  "border-input bg-card h-9 w-full rounded-lg border px-2 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 pointer-coarse:h-11";

/**
 * BẢNG NHÂN SỰ & NỐI TÊN (25/09/2026). QL chốt ai là ai: thẻ Pancake nào, tên NV Nhanh
 * nào, tài khoản CRM nào của cùng một người. Mục "Chưa nối" bày ra mọi dấu vết trong kỳ
 * chưa thuộc về ai (kèm số hội thoại / số đơn / tiền) để thêm bằng một cú bấm — không để
 * đơn của một người lặng lẽ rơi khỏi bảng doanh số.
 */
export function NhanSuEditor({
  projectId,
  ds,
  taiKhoan,
  chuaNoi,
  trung,
}: {
  projectId: number;
  ds: DongNhanSu[];
  taiKhoan: { id: number; ten: string }[];
  chuaNoi: SoLieuBanHang["chuaNoi"];
  trung: ChoTrung[];
}) {
  const router = useRouter();
  const [dangSua, setDangSua] = useState<Nhap | null>(null);
  const [pending, startTransition] = useTransition();
  const coChuaNoi =
    chuaNoi.nhanh.length + chuaNoi.taiKhoan.length > 0 || chuaNoi.the.length > 0;
  const tenTk = new Map(taiKhoan.map((t) => [t.id, t.ten]));

  function luu() {
    if (!dangSua) return;
    const v = dangSua;
    startTransition(async () => {
      const r = await luuNhanSu({
        projectId,
        id: v.id,
        ten: v.ten,
        nhom: v.nhom,
        userId: v.userId ? Number(v.userId) : null,
        thePancake: v.thePancake,
        tenNhanh: v.tenNhanh,
        dangLam: v.dangLam,
      });
      if (r.ok) {
        toast.success(v.id ? "Đã lưu" : `Đã thêm ${v.ten}`);
        setDangSua(null);
        router.refresh();
      } else toast.error(r.error);
    });
  }

  function xoa(d: DongNhanSu) {
    if (!confirm(`Xoá "${d.ten}"? Đơn cũ của người này sẽ về mục "Chưa nối". Người đã nghỉ nên bỏ tích "Đang làm" thay vì xoá.`))
      return;
    startTransition(async () => {
      const r = await xoaNhanSu({ projectId, id: d.id });
      if (r.ok) {
        toast.success("Đã xoá");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  const moi = (p: Partial<Nhap>) =>
    setDangSua({ id: null, ten: "", nhom: "sale", userId: "", thePancake: "", tenNhanh: "", dangLam: true, ...p });

  const form = dangSua && (
    <div className="border-primary/30 bg-primary/[0.04] space-y-2 rounded-lg border p-2.5">
      <div className="grid gap-2 sm:grid-cols-[1fr_8rem]">
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Tên người</span>
          <input
            className={oNhap}
            value={dangSua.ten}
            onChange={(e) => setDangSua({ ...dangSua, ten: e.target.value })}
            placeholder="vd Quỳnh Như"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Nhóm</span>
          <select
            className={oNhap}
            value={dangSua.nhom}
            onChange={(e) => setDangSua({ ...dangSua, nhom: e.target.value as NhomBanHang })}
          >
            <option value="sale">Sale</option>
            <option value="cskh">CSKH</option>
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Thẻ tên trên Pancake</span>
          <input
            className={oNhap}
            value={dangSua.thePancake}
            onChange={(e) => setDangSua({ ...dangSua, thePancake: e.target.value })}
            placeholder="vd Nhu quynh, Như"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Tên nhân viên trên Nhanh</span>
          <input
            className={oNhap}
            value={dangSua.tenNhanh}
            onChange={(e) => setDangSua({ ...dangSua, tenNhanh: e.target.value })}
            placeholder="vd Quỳnh Như"
          />
        </label>
      </div>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Tài khoản CRM (nếu có)</span>
          <select
            className={oNhap}
            value={dangSua.userId}
            onChange={(e) => setDangSua({ ...dangSua, userId: e.target.value })}
          >
            <option value="">— không có —</option>
            {taiKhoan.map((t) => (
              <option key={t.id} value={t.id}>
                {t.ten}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-9 items-center gap-1.5 text-sm pointer-coarse:h-11">
          <input
            type="checkbox"
            className="size-4"
            checked={dangSua.dangLam}
            onChange={(e) => setDangSua({ ...dangSua, dangLam: e.target.checked })}
          />
          Đang làm
        </label>
      </div>
      <p className="text-muted-foreground text-[11px]">
        Nhiều thẻ / nhiều tên thì cách nhau dấu phẩy. Không phân biệt hoa thường. Một thẻ hay
        một tên chỉ gán được cho MỘT người.
      </p>
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={() => setDangSua(null)}>
          Huỷ
        </Button>
        <Button type="button" size="sm" disabled={pending} onClick={luu}>
          {pending && <LoaderCircle className="animate-spin" />}
          Lưu
        </Button>
      </div>
    </div>
  );

  return (
    <section className="hc-panel space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading flex items-center gap-1.5 text-sm">
          <Link2 className="size-4" aria-hidden />
          Nhân sự & nối tên ({ds.length} người)
        </h2>
        <Button type="button" size="sm" variant="outline" onClick={() => moi({})}>
          <Plus />
          Thêm người
        </Button>
      </div>

      {trung.length > 0 && (
        <p className="border-destructive/30 bg-destructive/[0.06] text-destructive flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Khai trùng — số liệu đang tính cho người khai TRƯỚC:{" "}
            {trung
              .map((t) => `${t.loai === "the" ? "thẻ" : t.loai === "nhanh" ? "tên Nhanh" : "tài khoản"} "${t.giaTri}" (${t.ten.join(" / ")})`)
              .join("; ")}
          </span>
        </p>
      )}

      {dangSua && dangSua.id === null && form}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-muted-foreground text-xs">
            <tr className="border-border border-b text-left">
              <th className="py-1.5 pr-2 font-medium">Người</th>
              <th className="py-1.5 pr-2 font-medium">Nhóm</th>
              <th className="py-1.5 pr-2 font-medium">Thẻ Pancake</th>
              <th className="py-1.5 pr-2 font-medium">Tên trên Nhanh</th>
              <th className="py-1.5 pr-2 font-medium">Tài khoản CRM</th>
              <th className="py-1.5 font-medium" />
            </tr>
          </thead>
          <tbody>
            {ds.map((d) =>
              dangSua?.id === d.id ? (
                <tr key={d.id}>
                  <td colSpan={6} className="py-1.5">
                    {form}
                  </td>
                </tr>
              ) : (
                <tr key={d.id} className={`border-border/60 border-b last:border-b-0 ${d.dangLam ? "" : "opacity-55"}`}>
                  <td className="py-1.5 pr-2 font-medium">
                    {d.ten}
                    {!d.dangLam && <span className="text-muted-foreground ml-1 text-xs">· đã nghỉ</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-xs">{d.nhom === "sale" ? "Sale" : "CSKH"}</td>
                  <td className="py-1.5 pr-2 text-xs">{d.thePancake.join(", ") || "—"}</td>
                  <td className="py-1.5 pr-2 text-xs">{d.tenNhanh.join(", ") || "—"}</td>
                  <td className="py-1.5 pr-2 text-xs">{d.userId ? (tenTk.get(d.userId) ?? `#${d.userId}`) : "—"}</td>
                  <td className="py-1.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setDangSua(tuDong(d))}
                      className="text-muted-foreground hover:text-foreground rounded p-1.5"
                      title="Sửa"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => xoa(d)}
                      disabled={pending}
                      className="text-muted-foreground hover:text-destructive rounded p-1.5"
                      title="Xoá"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      {coChuaNoi && (
        <details className="border-border/70 rounded-lg border p-2.5" open={chuaNoi.nhanh.length + chuaNoi.taiKhoan.length > 0}>
          <summary className="cursor-pointer text-xs font-semibold">
            Chưa nối trong kỳ — bấm <Plus className="inline size-3" /> để thêm thành người mới, hoặc
            bấm sửa một người ở trên để gắn thêm vào họ
          </summary>
          <div className="mt-2 grid gap-3 lg:grid-cols-2">
            {(chuaNoi.nhanh.length > 0 || chuaNoi.taiKhoan.length > 0) && (
              <div>
                <p className="text-muted-foreground mb-1 text-[11px] font-semibold uppercase">
                  Đơn chưa gán cho ai
                </p>
                <ul className="space-y-1 text-xs">
                  {chuaNoi.taiKhoan.map((t) => (
                    <li key={`u${t.userId}`} className="flex items-center gap-2">
                      <button
                        type="button"
                        className="text-primary hover:bg-primary/10 rounded p-1"
                        title="Thêm thành người mới"
                        onClick={() => moi({ ten: t.ten, nhom: "cskh", userId: String(t.userId) })}
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </button>
                      <span className="min-w-0 flex-1 truncate">
                        {t.ten} <span className="text-muted-foreground">(tài khoản CRM)</span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">{t.soDon} đơn · {formatMoney(t.doanhThu)}</span>
                    </li>
                  ))}
                  {chuaNoi.nhanh.map((n) => (
                    <li key={`n${n.ten}`} className="flex items-center gap-2">
                      <button
                        type="button"
                        className="text-primary hover:bg-primary/10 rounded p-1"
                        title="Thêm thành người mới"
                        onClick={() => moi({ ten: n.ten, tenNhanh: n.ten })}
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </button>
                      <span className="min-w-0 flex-1 truncate">
                        {n.ten} <span className="text-muted-foreground">(tên trên Nhanh)</span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">{n.soDon} đơn · {formatMoney(n.doanhThu)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {chuaNoi.the.length > 0 && (
              <div>
                <p className="text-muted-foreground mb-1 text-[11px] font-semibold uppercase">
                  Thẻ Pancake chưa gán (gồm cả thẻ trạng thái — chỉ thêm thẻ là TÊN NGƯỜI)
                </p>
                <ul className="flex flex-wrap gap-1.5 text-xs">
                  {chuaNoi.the.slice(0, 24).map((t) => (
                    <li key={t.ten}>
                      <button
                        type="button"
                        onClick={() => moi({ ten: t.ten, thePancake: t.ten })}
                        className="border-border hover:border-primary hover:text-primary inline-flex items-center gap-1 rounded-full border px-2 py-0.5"
                        title="Thêm thành người mới"
                      >
                        {t.ten}
                        <span className="text-muted-foreground tabular-nums">{t.soHoiThoai}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
