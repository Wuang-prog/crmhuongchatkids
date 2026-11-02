"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPen, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { LY_DO_NHAP_TAY, type LyDoNhapTay } from "@/lib/kho-ly-do";
import { nhapKhoTayPhieu } from "./actions";

type Sp = { nhanhId: number; ten: string; ma: string | null; ton: number };
type Dong = { sp: Sp; sl: string };

const bo = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/**
 * PHIẾU NHẬP TAY (02/11/2026 — chủ: "thêm cho tôi phần nhập tay"). Chọn lý do → thêm nhiều sản phẩm + số lượng →
 * xem tồn trước / sau từng dòng → lưu một lần. Lý do xuất (giảm tồn) chỉ admin. Máy chủ kiểm lại (nhapKhoTayPhieu).
 */
export function NhapTayPhieu({ projectId, sanPham, laAdmin }: { projectId: number; sanPham: Sp[]; laAdmin: boolean }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [lyDo, setLyDo] = useState<LyDoNhapTay>("hang_ve");
  const [ghiChu, setGhiChu] = useState("");
  const [tim, setTim] = useState("");
  const [dong, setDong] = useState<Dong[]>([]);
  const [dang, start] = useTransition();
  const am = LY_DO_NHAP_TAY[lyDo].am;
  const dsLyDo = (Object.keys(LY_DO_NHAP_TAY) as LyDoNhapTay[]).filter((k) => laAdmin || !LY_DO_NHAP_TAY[k].am);

  const goiY = useMemo(() => {
    const t = bo(tim.trim());
    if (!t) return [];
    const da = new Set(dong.map((d) => d.sp.nhanhId));
    return sanPham.filter((s) => !da.has(s.nhanhId) && (bo(s.ten).includes(t) || bo(s.ma ?? "").includes(t))).slice(0, 8);
  }, [tim, sanPham, dong]);

  const so = (s: string) => Math.max(0, Math.trunc(Number(s)) || 0);
  const hopLe = dong.length > 0 && dong.every((d) => so(d.sl) > 0);
  const tong = dong.reduce((t, d) => t + so(d.sl), 0);

  const them = (sp: Sp) => {
    setDong((d) => [...d, { sp, sl: "" }]);
    setTim("");
    setTimeout(() => document.getElementById(`nt-sl-${sp.nhanhId}`)?.focus(), 0);
  };

  return (
    <Dialog
      open={mo}
      onOpenChange={(v: boolean) => {
        if (!v && dong.length && !dang && !confirm("Bỏ phiếu đang nhập?")) return;
        setMo(v);
        if (v) {
          setLyDo("hang_ve");
          setGhiChu("");
          setTim("");
          setDong([]);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="pointer-coarse:h-11">
          <ClipboardPen className="size-4" aria-hidden /> Nhập tay
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Phiếu nhập / xuất tay</DialogTitle>
          <DialogDescription>
            Ghi thẳng vào tồn CRM, không ghi sang Nhanh. Hàng đã có phiếu nhập trên Nhanh thì CRM tự cộng — đừng nhập lại ở đây kẻo trùng.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="nt-lydo">Lý do</Label>
              <select
                id="nt-lydo"
                value={lyDo}
                onChange={(e) => setLyDo(e.target.value as LyDoNhapTay)}
                className="border-input bg-card h-10 w-full rounded-md border px-2 max-md:text-base"
              >
                <optgroup label="Cộng vào tồn">
                  {dsLyDo.filter((k) => !LY_DO_NHAP_TAY[k].am).map((k) => (
                    <option key={k} value={k}>{LY_DO_NHAP_TAY[k].ten}</option>
                  ))}
                </optgroup>
                {laAdmin && (
                  <optgroup label="Trừ khỏi tồn (chỉ admin)">
                    {dsLyDo.filter((k) => LY_DO_NHAP_TAY[k].am).map((k) => (
                      <option key={k} value={k}>{LY_DO_NHAP_TAY[k].ten}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="nt-gc">Ghi chú</Label>
              <Input id="nt-gc" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} maxLength={250} placeholder="vd lô NCC A ngày 02/11, số phiếu…" className="h-10 max-md:text-base" />
            </div>
          </div>

          <div className="relative space-y-1">
            <Label htmlFor="nt-tim">Thêm sản phẩm</Label>
            <Input
              id="nt-tim"
              value={tim}
              onChange={(e) => setTim(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (goiY[0]) them(goiY[0]);
                }
              }}
              placeholder="Gõ tên hoặc mã sản phẩm, Enter để thêm…"
              autoComplete="off"
              className="h-10 max-md:text-base"
            />
            {goiY.length > 0 && (
              <ul className="bg-popover absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-y-auto rounded-md border shadow-md">
                {goiY.map((s) => (
                  <li key={s.nhanhId}>
                    <button type="button" className="hover:bg-muted flex w-full items-center gap-2 px-2.5 py-2 text-left" onClick={() => them(s)}>
                      <span className="min-w-0 flex-1 truncate">
                        {s.ten}
                        {s.ma && <span className="text-muted-foreground ml-1.5 font-mono text-xs">{s.ma}</span>}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">tồn {s.ton.toLocaleString("vi-VN")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {dong.length > 0 ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground bg-muted/40 text-left text-xs">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">Sản phẩm</th>
                    <th className="px-2 py-1.5 text-right font-medium">Tồn</th>
                    <th className="w-24 px-2 py-1.5 text-right font-medium">{am ? "SL xuất" : "SL nhập"}</th>
                    <th className="px-2 py-1.5 text-right font-medium">Sau</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {dong.map((d, i) => {
                    const n = so(d.sl);
                    const sau = d.sp.ton + (am ? -n : n);
                    return (
                      <tr key={d.sp.nhanhId} className="border-t">
                        <td className="px-2 py-1">
                          <div className="line-clamp-2">{d.sp.ten}</div>
                          {d.sp.ma && <div className="text-muted-foreground font-mono text-[11px]">{d.sp.ma}</div>}
                        </td>
                        <td className="px-2 py-1 text-right tabular-nums">{d.sp.ton.toLocaleString("vi-VN")}</td>
                        <td className="px-2 py-1">
                          <Input
                            id={`nt-sl-${d.sp.nhanhId}`}
                            inputMode="numeric"
                            value={d.sl}
                            onChange={(e) => {
                              const v = e.target.value.replace(/[^\d]/g, "");
                              setDong((ds) => ds.map((x, j) => (j === i ? { ...x, sl: v } : x)));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                document.getElementById("nt-tim")?.focus();
                              }
                            }}
                            className="h-9 text-right tabular-nums max-md:text-base"
                          />
                        </td>
                        <td className={cn("px-2 py-1 text-right font-semibold tabular-nums", n ? (sau < 0 ? "text-destructive" : am ? "" : "text-emerald-700 dark:text-emerald-300") : "text-muted-foreground")}>
                          {n ? sau.toLocaleString("vi-VN") : "—"}
                        </td>
                        <td className="px-1 py-1 text-right">
                          <button
                            type="button"
                            title="Bỏ dòng"
                            className="text-muted-foreground hover:text-destructive rounded p-1.5"
                            onClick={() => setDong((ds) => ds.filter((_, j) => j !== i))}
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted-foreground rounded-md border border-dashed p-4 text-center text-xs">Chưa có sản phẩm nào — gõ tên hoặc mã ở ô trên.</p>
          )}
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className={cn("text-sm tabular-nums", am ? "text-destructive" : "text-muted-foreground")}>
            {dong.length ? `${dong.length} mã · ${am ? "−" : "+"}${tong.toLocaleString("vi-VN")} SP` : ""}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setMo(false)}>
              Thôi
            </Button>
            <Button
              variant={am ? "destructive" : "default"}
              disabled={dang || !hopLe}
              onClick={() =>
                start(async () => {
                  const r = await nhapKhoTayPhieu({ projectId, lyDo, ghiChu, dong: dong.map((d) => ({ nhanhId: d.sp.nhanhId, sl: so(d.sl) })) });
                  if (!r.ok) return void toast.error(r.loi);
                  toast.success(`Đã ghi phiếu: ${r.soDong} mã · ${r.tong > 0 ? "+" : ""}${r.tong.toLocaleString("vi-VN")} SP`);
                  setDong([]);
                  setMo(false);
                  router.refresh();
                })
              }
            >
              {dang ? <LoaderCircle className="animate-spin" /> : <ClipboardPen className="size-4" />} {am ? "Lưu phiếu xuất" : "Lưu phiếu nhập"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
