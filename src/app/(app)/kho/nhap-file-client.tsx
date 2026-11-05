"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, LoaderCircle, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { Label } from "@/components/ui/label";
import { xacNhanNhapFile, xemTruocNhapFile, type CheDoNhap, type DongXemTruoc } from "./nhap-file-actions";

/**
 * NHẬP KHO TỪ FILE EXCEL (19/10/2026). Tải mẫu → điền "Số lượng" → tải lên → xem trước từng dòng
 * (khớp mã, lỗi) → xác nhận. Xem nhap-file-actions.ts.
 */
export function NhapFileKho({
  projectId,
  laAdmin,
  cheDoCo = "cong",
  mocNgay,
  homNay,
}: {
  projectId: number;
  laAdmin: boolean;
  /** Mở từ phần Tồn đầu: chỉ hiện đúng cách nhập tồn đầu, kèm chọn ngày. */
  cheDoCo?: CheDoNhap;
  mocNgay?: string;
  homNay?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [cheDo, setCheDo] = useState<CheDoNhap>(cheDoCo);
  const [ngay, setNgay] = useState(homNay ?? "");
  const laTonDau = cheDoCo === "ton_dau";
  const [file, setFile] = useState<File | null>(null);
  const [xem, setXem] = useState<{ dong: DongXemTruoc[]; tenFile: string } | null>(null);
  const [dang, start] = useTransition();
  const hopLe = xem ? xem.dong.filter((d) => !d.loi && (laTonDau || d.ghi !== 0)) : [];
  const loi = xem ? xem.dong.filter((d) => d.loi) : [];
  const giuNguyen = xem && !laTonDau ? xem.dong.filter((d) => !d.loi && d.ghi === 0).length : 0;
  const tongCong = hopLe.filter((d) => d.ghi > 0).reduce((t, d) => t + d.ghi, 0);
  const tongGiam = hopLe.filter((d) => d.ghi < 0).reduce((t, d) => t + d.ghi, 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(o: boolean) => {
        setOpen(o);
        if (o) {
          setFile(null);
          setXem(null);
          setCheDo(cheDoCo);
          setNgay(homNay ?? "");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="pointer-coarse:h-11">
          <FileSpreadsheet className="size-4" /> {laTonDau ? "Nhập tồn đầu từ Excel" : "Nhập từ Excel"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">{laTonDau ? "Nhập tồn đầu từ file Excel" : "Nhập kho từ file Excel"}</DialogTitle>
          <DialogDescription>
            1) Tải file mẫu (đủ mã sản phẩm + tồn hiện tại) · 2) điền cột <b>Số lượng</b> · 3) tải lên, xem trước rồi xác
            nhận. Nhận file .xlsx hoặc .csv có cột “Mã sản phẩm” và “Số lượng”.
          </DialogDescription>
        </DialogHeader>
        <a href={`/api/kho/mau-nhap?project=${projectId}${laTonDau ? "&che_do=ton_dau" : ""}`} className="text-primary inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
          <Download className="size-4" aria-hidden /> Tải file mẫu
        </a>
        {laTonDau && (
          <div className="space-y-1.5">
            <Label htmlFor="file-ngay">Ngày tồn đầu áp dụng cho cả file</Label>
            <DateField id="file-ngay" value={ngay} onChange={setNgay} min={mocNgay} max={homNay} className="max-w-48" />
            <p className="text-muted-foreground text-xs">Mã đã có tồn đầu sẽ được thay bằng số trong file. Ô số lượng để trống thì bỏ qua mã đó.{laAdmin ? " Điền cột Giá trị tồn để tính giá vốn bình quân; để trống thì giữ giá trị đang có." : ""}</p>
          </div>
        )}
        {!laTonDau && (
        <fieldset className="space-y-1.5 text-sm">
          <legend className="mb-1 font-medium">Cách nhập</legend>
          {(
            [
              ["cong", "Cộng thêm", "số trong file được CỘNG vào tồn (lô hàng mới về)"],
              ["dat", "Đặt tồn bằng số trong file", `kiểm kho: CRM ghi phần chênh lệch so với tồn hiện tại${laAdmin ? "" : " (giảm tồn chỉ admin)"}`],
            ] as const
          ).map(([v, nhan, mo]) => (
            <label key={v} className="flex items-start gap-2">
              <input
                type="radio"
                name="che-do"
                className="mt-1"
                checked={cheDo === v}
                onChange={() => {
                  setCheDo(v);
                  setXem(null);
                }}
              />
              <span>
                <b>{nhan}</b> — <span className="text-muted-foreground">{mo}</span>
              </span>
            </label>
          ))}
        </fieldset>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setXem(null);
            }}
            className="min-w-0 flex-1"
          />
          <Button
            type="button"
            variant="outline"
            disabled={!file || dang}
            onClick={() =>
              start(async () => {
                if (!file) return;
                const fd = new FormData();
                fd.set("projectId", String(projectId));
                fd.set("cheDo", cheDo);
                fd.set("file", file);
                const r = await xemTruocNhapFile(fd);
                if (!r.ok) return void toast.error(r.loi);
                setXem({ dong: r.dong, tenFile: r.tenFile });
              })
            }
          >
            {dang && !xem ? <LoaderCircle className="animate-spin" /> : null} Xem trước
          </Button>
        </div>

        {xem && (
          <div className="space-y-2">
            <p className="text-sm">
              <b className="text-emerald-700 dark:text-emerald-300">{hopLe.length} dòng sẽ ghi</b>
              {tongCong ? ` · cộng ${tongCong.toLocaleString("vi-VN")}` : ""}
              {tongGiam ? ` · giảm ${Math.abs(tongGiam).toLocaleString("vi-VN")}` : ""}
              {giuNguyen ? ` · ${giuNguyen} dòng đã đúng tồn` : ""}
              {loi.length ? <b className="text-destructive"> · {loi.length} dòng lỗi (bỏ qua)</b> : null}
            </p>
            <div className="max-h-72 overflow-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="bg-muted text-muted-foreground sticky top-0 text-left">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">Dòng</th>
                    <th className="px-2 py-1.5 font-medium">Sản phẩm</th>
                    <th className="px-2 py-1.5 text-right font-medium">Tồn hiện tại</th>
                    <th className="px-2 py-1.5 text-right font-medium">Số trong file</th>
                    {laTonDau && laAdmin && <th className="px-2 py-1.5 text-right font-medium">Giá trị tồn</th>}
                    <th className="px-2 py-1.5 text-right font-medium">Ghi vào sổ</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {[...loi, ...xem.dong.filter((d) => !d.loi)].map((d) => (
                    <tr key={d.dong} className={d.loi ? "bg-destructive/5" : ""}>
                      <td className="px-2 py-1">{d.dong}</td>
                      <td className="px-2 py-1">
                        {d.tenSp ?? d.ten}
                        <span className="text-muted-foreground ml-1 font-mono">{d.ma}</span>
                        {d.loi && <span className="text-destructive block">{d.loi}</span>}
                      </td>
                      <td className="px-2 py-1 text-right">{d.nhanhId ? d.tonHienTai.toLocaleString("vi-VN") : ""}</td>
                      <td className="px-2 py-1 text-right">{d.sl ?? ""}</td>
                      {laTonDau && laAdmin && <td className="px-2 py-1 text-right">{d.giaTri == null ? "giữ nguyên" : d.giaTri.toLocaleString("vi-VN")}</td>}
                      <td
                        className={`px-2 py-1 text-right font-semibold ${d.ghi < 0 ? "text-destructive" : d.ghi > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}`}
                      >
                        {d.loi ? "—" : d.ghi > 0 ? `+${d.ghi}` : String(d.ghi)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Thôi
          </Button>
          <Button
            disabled={!xem || hopLe.length === 0 || dang || (laTonDau && !ngay)}
            onClick={() =>
              start(async () => {
                if (!xem) return;
                const r = await xacNhanNhapFile({
                  projectId,
                  cheDo,
                  ngay,
                  tenFile: xem.tenFile,
                  dong: hopLe.map((d) => ({ dong: d.dong, nhanhId: d.nhanhId ?? 0, sl: d.sl ?? 0, ghiChu: d.ghiChu, giaTri: d.giaTri })),
                });
                if (!r.ok) return void toast.error(r.loi);
                toast.success(laTonDau ? `Đã lưu tồn đầu ${r.soDong} mã` : `Đã nhập ${r.soDong} dòng vào kho`);
                setOpen(false);
                router.refresh();
              })
            }
          >
            {dang && xem ? <LoaderCircle className="animate-spin" /> : <PackagePlus className="size-4" />} Xác nhận nhập {hopLe.length} dòng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
