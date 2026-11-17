"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, EyeOff, LoaderCircle, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { luuBai, soanBaiMoi, soanLai, xoaBai } from "./actions";

type Bai = {
  id: number;
  chuDe: string;
  doTuoi: string;
  tieuDe: string;
  yeuCau: string;
  noiDung: string;
  nguon: { url: string; tieuDe: string }[];
  trangThai: string;
  loi: string | null;
  soLanTim: number;
  chiPhiUsd: number;
  taoLuc: string;
  duyet: string | null;
};
type Loc = "tat_ca" | "nhap" | "da_duyet" | "dang_soan" | "loi" | "an";

const NHAN: Record<string, { ten: string; mau: string }> = {
  dang_soan: { ten: "Đang soạn", mau: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  nhap: { ten: "Chờ duyệt", mau: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  da_duyet: { ten: "Đã duyệt", mau: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  an: { ten: "Đã ẩn", mau: "bg-muted text-muted-foreground" },
  loi: { ten: "Lỗi", mau: "bg-red-500/15 text-red-700 dark:text-red-300" },
};

export function SoanForm({ chuDe, doTuoi, nguon }: { chuDe: { id: string; ten: string }[]; doTuoi: string[]; nguon: string[] }) {
  const [cd, setCd] = useState(chuDe[0]?.id ?? "");
  const [tuoi, setTuoi] = useState(doTuoi[0] ?? "");
  const [yc, setYc] = useState("");
  const [dang, start] = useTransition();
  const soan = () =>
    start(async () => {
      const r = await soanBaiMoi(cd, tuoi, yc);
      if (r.ok) {
        toast.success(r.tinNhan ?? "Đang soạn");
        setYc("");
      } else toast.error(r.error);
    });
  return (
    <section className="hc-panel space-y-2 p-3">
      <h2 className="font-heading text-sm font-semibold">Soạn bài mới bằng AI</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground text-xs">Chủ đề</span>
          <select value={cd} onChange={(e) => setCd(e.target.value)} className="border-input bg-card h-9 w-full rounded-lg border px-2 text-sm">
            {chuDe.map((c) => (
              <option key={c.id} value={c.id}>
                {c.ten}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground text-xs">Độ tuổi</span>
          <select value={tuoi} onChange={(e) => setTuoi(e.target.value)} className="border-input bg-card h-9 w-full rounded-lg border px-2 text-sm">
            {doTuoi.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Textarea
        value={yc}
        onChange={(e) => setYc(e.target.value)}
        rows={2}
        maxLength={1000}
        placeholder="Yêu cầu thêm (không bắt buộc), vd: tập trung bé biếng ăn chậm tăng cân; câu hỏi mẹ hay thắc mắc về canxi và vitamin D…"
        aria-label="Yêu cầu thêm"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={dang} onClick={soan}>
          {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />} Soạn bài
        </Button>
        <span className="text-muted-foreground text-xs">Dùng Claude Fable 5.2, mỗi bài khoảng 0,3–1 USD, mất 2–5 phút.</span>
      </div>
      <details className="text-muted-foreground text-xs">
        <summary className="cursor-pointer">Chỉ tìm trong {nguon.length} trang y tế uy tín</summary>
        <p className="mt-1">{nguon.join(" · ")}</p>
      </details>
    </section>
  );
}

function DongBai({ b }: { b: Bai }) {
  const [mo, setMo] = useState(b.trangThai === "nhap");
  const [tieuDe, setTieuDe] = useState(b.tieuDe);
  const [nd, setNd] = useState(b.noiDung);
  const [dang, start] = useTransition();
  const nhan = NHAN[b.trangThai] ?? NHAN.nhap;
  const chay = (f: () => Promise<{ ok: true; tinNhan?: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await f();
      if (r.ok) toast.success(r.tinNhan ?? "Xong");
      else toast.error(r.error);
    });
  const sua = b.trangThai !== "dang_soan";
  return (
    <li className="border-b py-2 last:border-0">
      <button type="button" onClick={() => setMo(!mo)} className="flex w-full flex-wrap items-center gap-2 text-left">
        <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", nhan.mau)}>
          {b.trangThai === "dang_soan" && <LoaderCircle className="mr-1 inline size-3 animate-spin" aria-hidden />}
          {nhan.ten}
        </span>
        <span className="min-w-0 flex-1 font-medium">{b.tieuDe || `${b.chuDe} · ${b.doTuoi}`}</span>
        <span className="text-muted-foreground text-xs">
          {b.chuDe} · {b.doTuoi} · {b.taoLuc}
        </span>
      </button>
      {mo && (
        <div className="mt-2 space-y-2">
          {b.yeuCau && <p className="text-muted-foreground text-xs">Yêu cầu: {b.yeuCau}</p>}
          {b.loi && <p className="rounded bg-red-500/10 p-2 text-xs text-red-700 dark:text-red-300">{b.loi}</p>}
          {b.trangThai === "dang_soan" ? (
            <p className="text-muted-foreground text-sm">AI đang tìm nguồn và viết bài…</p>
          ) : (
            <>
              <Input value={tieuDe} onChange={(e) => setTieuDe(e.target.value)} placeholder="Tiêu đề bài" aria-label="Tiêu đề" />
              <Textarea value={nd} onChange={(e) => setNd(e.target.value)} rows={16} className="text-sm" aria-label="Nội dung bài" />
              {b.nguon.length > 0 && (
                <div className="space-y-0.5">
                  <p className="text-xs font-medium">Nguồn ({b.nguon.length}) — mở kiểm tra trước khi duyệt:</p>
                  <ul className="space-y-0.5">
                    {b.nguon.map((n) => (
                      <li key={n.url}>
                        <a href={n.url} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 text-xs hover:underline">
                          {n.tieuDe} <ExternalLink className="size-3" aria-hidden />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {sua && b.trangThai !== "loi" && (
              <>
                <Button size="sm" disabled={dang} onClick={() => chay(() => luuBai(b.id, tieuDe, nd, "da_duyet"))}>
                  <CheckCircle2 className="size-3.5" aria-hidden /> {b.trangThai === "da_duyet" ? "Lưu (vẫn duyệt)" : "Duyệt"}
                </Button>
                {b.trangThai !== "da_duyet" && (
                  <Button size="sm" variant="outline" disabled={dang} onClick={() => chay(() => luuBai(b.id, tieuDe, nd, "nhap"))}>
                    Lưu nháp
                  </Button>
                )}
                {b.trangThai !== "an" && (
                  <Button size="sm" variant="outline" disabled={dang} onClick={() => chay(() => luuBai(b.id, tieuDe, nd, "an"))}>
                    <EyeOff className="size-3.5" aria-hidden /> Ẩn
                  </Button>
                )}
              </>
            )}
            {(b.trangThai === "loi" || b.trangThai === "nhap" || b.trangThai === "an") && (
              <Button size="sm" variant="outline" disabled={dang} onClick={() => chay(() => soanLai(b.id))}>
                <RefreshCw className="size-3.5" aria-hidden /> Soạn lại
              </Button>
            )}
            {sua && b.trangThai !== "da_duyet" && (
              <Button
                size="sm"
                variant="ghost"
                disabled={dang}
                onClick={() => {
                  if (confirm("Xoá bài này?")) chay(() => xoaBai(b.id));
                }}
              >
                <Trash2 className="size-3.5" aria-hidden /> Xoá
              </Button>
            )}
            <span className="text-muted-foreground text-xs">
              {b.soLanTim > 0 && `${b.soLanTim} lượt tìm · `}
              {b.chiPhiUsd > 0 && `${b.chiPhiUsd.toFixed(2)} USD`}
              {b.duyet && ` · Duyệt: ${b.duyet}`}
            </span>
          </div>
        </div>
      )}
    </li>
  );
}

export function BaiClient({ ds }: { ds: Bai[] }) {
  const router = useRouter();
  const [loc, setLoc] = useState<Loc>("tat_ca");
  const coDangSoan = ds.some((d) => d.trangThai === "dang_soan");
  // Có bài đang soạn → tự tải lại số liệu mỗi 15 giây cho tới khi xong.
  useEffect(() => {
    if (!coDangSoan) return;
    const t = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [coDangSoan, router]);
  const so = (l: Loc) => (l === "tat_ca" ? ds.length : ds.filter((d) => d.trangThai === l).length);
  const hien = loc === "tat_ca" ? ds : ds.filter((d) => d.trangThai === loc);
  return (
    <section className="hc-panel space-y-2 p-3">
      <h2 className="font-heading text-sm font-semibold">Các bài kiến thức</h2>
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["tat_ca", "Tất cả"],
            ["nhap", "Chờ duyệt"],
            ["da_duyet", "Đã duyệt"],
            ["dang_soan", "Đang soạn"],
            ["loi", "Lỗi"],
            ["an", "Đã ẩn"],
          ] as [Loc, string][]
        ).map(([v, n]) => (
          <button
            key={v}
            type="button"
            onClick={() => setLoc(v)}
            aria-pressed={loc === v}
            className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", loc === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}
          >
            {n} ({so(v)})
          </button>
        ))}
      </div>
      {hien.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">{ds.length === 0 ? "Chưa có bài nào. Chọn chủ đề, độ tuổi rồi bấm Soạn bài." : "Không có bài nào ở mục này."}</p>
      ) : (
        <ul>
          {hien.map((b) => (
            <DongBai key={`${b.id}:${b.trangThai}:${b.noiDung.length}`} b={b} />
          ))}
        </ul>
      )}
    </section>
  );
}
