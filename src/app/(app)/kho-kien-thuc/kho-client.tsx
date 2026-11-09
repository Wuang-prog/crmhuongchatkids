"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, CloudDownload, ExternalLink, ImagePlus, LoaderCircle, Plus, Search, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ANH_KHO_BYTE_TOI_DA, ANH_KHO_TOI_DA_MOI_MUC, boDau, BUOC_THU_NHO_KHO } from "@/lib/ai/hoi-ai-thuan";
import { dataUrlThanhBlob, thuNhoAnh } from "@/lib/thu-nho-anh";
import { cn } from "@/lib/utils";
import { luuMaNhanh, luuMucKho, luuThuNghiem, nhapTuWebsite, themMucKho } from "./actions";

type Muc = {
  id: number;
  ten: string;
  noiDung: string;
  noiDungWeb: string | null;
  urlNguon: string | null;
  trangThai: string;
  webDaDoi: boolean;
  duyetLuc: string | null;
  nguoiDuyet: string | null;
  anh: number[];
  maNhanh: string[];
};
type Loc = "tat_ca" | "nhap" | "da_duyet" | "web_doi" | "an";

const NHAN: Record<string, string> = { nhap: "Chưa duyệt", da_duyet: "Đã duyệt", an: "Đã ẩn" };

/** Ảnh thật của sản phẩm (mặt trước, mặt sau, thùng…): SIMI so với ảnh nhân viên gửi. */
function AnhMuc({ m }: { m: Muc }) {
  const router = useRouter();
  const chonTep = useRef<HTMLInputElement>(null);
  const [dang, setDang] = useState(false);
  const conCho = ANH_KHO_TOI_DA_MOI_MUC - m.anh.length;

  async function taiLen(ds: FileList | null) {
    const teps = [...(ds ?? [])].filter((t) => t.type.startsWith("image/"));
    if (teps.length === 0) return;
    if (teps.length > conCho) toast.error(`Mục này còn chỗ cho ${conCho} ảnh, các ảnh sau được bỏ qua.`);
    setDang(true);
    let ok = 0;
    let loi = "";
    for (const tep of teps.slice(0, conCho)) {
      try {
        const data = await thuNhoAnh(tep, BUOC_THU_NHO_KHO, ANH_KHO_BYTE_TOI_DA);
        const r = await fetch(`/api/kho-kien-thuc/${m.id}/anh`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: dataUrlThanhBlob(data) });
        const j = await r.json().catch(() => null);
        if (r.ok && j?.ok) ok++;
        else loi = j?.message ?? "Tải ảnh lên không được, thử lại sau.";
      } catch {
        loi = "Không đọc được ảnh, hãy thử ảnh JPG hoặc PNG.";
      }
    }
    setDang(false);
    if (ok) toast.success(`Đã thêm ${ok} ảnh`);
    if (loi) toast.error(loi);
    router.refresh();
  }

  async function xoa(id: number) {
    if (!confirm("Xoá ảnh này?")) return;
    const r = await fetch(`/api/kho-kien-thuc/anh/${id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) router.refresh();
    else toast.error("Xoá ảnh không được, thử lại sau.");
  }

  return (
    <div className="space-y-1.5">
      <p className="text-muted-foreground text-xs">
        Ảnh thật của sản phẩm để SIMI so hình: mặt trước, mặt sau, thùng, từng vị. Tối đa {ANH_KHO_TOI_DA_MOI_MUC} ảnh, chụp rõ và không có thông tin khách.
        {m.trangThai !== "da_duyet" && " Mục chưa duyệt thì SIMI chưa dùng ảnh."}
      </p>
      <div className="flex flex-wrap gap-2">
        {m.anh.map((id) => (
          <div key={id} className="relative size-20">
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh nội bộ cần đăng nhập, không qua tối ưu ảnh */}
            <img src={`/api/kho-kien-thuc/anh/${id}`} alt={`Ảnh của ${m.ten}`} loading="lazy" className="size-20 rounded-lg border bg-white object-contain" />
            <button type="button" onClick={() => xoa(id)} aria-label="Xoá ảnh" className="bg-foreground text-background absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full">
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        ))}
        {conCho > 0 && (
          <button type="button" onClick={() => chonTep.current?.click()} disabled={dang} className="hover:bg-muted text-muted-foreground flex size-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs disabled:opacity-60">
            {dang ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
            {dang ? "Đang tải" : "Thêm ảnh"}
          </button>
        )}
      </div>
      <input
        ref={chonTep}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label={`Chọn ảnh cho ${m.ten}`}
        onChange={(e) => {
          void taiLen(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Mã Nhanh của mục: sale tìm hoặc bấm thẻ mã này sẽ ra đúng nội dung, không phải đoán theo tên. */
function MaNhanhMuc({ projectId, m }: { projectId: number; m: Muc }) {
  const [gt, setGt] = useState(m.maNhanh.join(", "));
  const [dang, start] = useTransition();
  const luu = () =>
    start(async () => {
      const r = await luuMaNhanh(projectId, m.id, gt);
      if (r.ok) toast.success(r.tinNhan ?? "Đã lưu");
      else toast.error(r.error);
    });
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">Mã Nhanh của sản phẩm này, SIMI dùng để báo tồn kho. Gồm cả mã lẻ, mã thùng, mã combo cùng công dụng. Cách nhau bằng dấu phẩy.</p>
      <div className="flex gap-2">
        <Input value={gt} onChange={(e) => setGt(e.target.value)} placeholder="Ví dụ: C000724, TP00121.G" aria-label={`Mã Nhanh của ${m.ten}`} className="h-9 text-sm" />
        <Button size="sm" variant="outline" disabled={dang} onClick={luu}>
          {dang && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />} Lưu mã
        </Button>
      </div>
    </div>
  );
}

function DongMuc({ projectId, m }: { projectId: number; m: Muc }) {
  const [mo, setMo] = useState(false);
  const [nd, setNd] = useState(m.noiDung);
  const [dang, start] = useTransition();
  const luu = (tt: string, bao: string) =>
    start(async () => {
      const r = await luuMucKho(projectId, m.id, nd, tt);
      if (r.ok) toast.success(bao);
      else toast.error(r.error);
    });
  return (
    <li className="border-b last:border-0">
      <button type="button" onClick={() => setMo(!mo)} aria-expanded={mo} className="hover:bg-muted/50 flex w-full items-center justify-between gap-2 px-1 py-2 text-left text-sm">
        <span className="min-w-0 font-medium">{m.ten}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-xs">
          {m.anh.length > 0 && (
            <span className="text-muted-foreground inline-flex items-center gap-1">
              <Camera className="size-3" aria-hidden /> {m.anh.length}
            </span>
          )}
          {m.webDaDoi && (
            <span className="inline-flex items-center gap-1 text-amber-700">
              <TriangleAlert className="size-3" aria-hidden /> Web đã đổi
            </span>
          )}
          <span className={cn("rounded px-1.5 py-0.5", m.trangThai === "da_duyet" ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground")}>{NHAN[m.trangThai] ?? m.trangThai}</span>
        </span>
      </button>
      {mo && (
        <div className="space-y-2 pb-3">
          <AnhMuc m={m} />
          <MaNhanhMuc projectId={projectId} m={m} />
          <Textarea value={nd} onChange={(e) => setNd(e.target.value)} rows={9} aria-label={`Nội dung ${m.ten}`} className="text-sm" />
          {m.webDaDoi && m.noiDungWeb && (
            <details className="text-xs">
              <summary className="cursor-pointer font-medium">Xem nội dung mới trên website</summary>
              <p className="bg-muted mt-1 rounded p-2 whitespace-pre-wrap">{m.noiDungWeb}</p>
            </details>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={dang} onClick={() => luu("da_duyet", `Đã duyệt: ${m.ten}`)}>
              {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />} Đã đọc và duyệt
            </Button>
            <Button size="sm" variant="outline" disabled={dang} onClick={() => luu("nhap", "Đã lưu, chưa duyệt")}>
              Lưu nháp
            </Button>
            <Button size="sm" variant="ghost" disabled={dang} onClick={() => luu("an", "Đã ẩn khỏi AI")}>
              Ẩn
            </Button>
            {m.urlNguon && (
              <a href={m.urlNguon} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 text-xs hover:underline">
                Xem trên web <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
            {m.duyetLuc && (
              <span className="text-muted-foreground text-xs">
                Duyệt: {m.nguoiDuyet ?? "—"} · {m.duyetLuc}
              </span>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function KhoClient({ projectId, coWeb, ds }: { projectId: number; coWeb: boolean; ds: Muc[] }) {
  const [loc, setLoc] = useState<Loc>("tat_ca");
  const [q, setQ] = useState("");
  const [dang, start] = useTransition();
  const [them, setThem] = useState(false);
  const [ten, setTen] = useState("");
  const [nd, setNd] = useState("");
  const so = (l: Loc) => (l === "tat_ca" ? ds.length : l === "web_doi" ? ds.filter((d) => d.webDaDoi).length : ds.filter((d) => d.trangThai === l).length);
  const hien = useMemo(() => {
    const t = boDau(q.trim());
    return ds.filter(
      (d) => (loc === "tat_ca" || (loc === "web_doi" ? d.webDaDoi : d.trangThai === loc)) && (!t || boDau(d.ten).includes(t)),
    );
  }, [ds, loc, q]);
  const nhap = () =>
    start(async () => {
      const r = await nhapTuWebsite(projectId);
      if (r.ok) toast.success(r.tinNhan ?? "Xong");
      else toast.error(r.error);
    });
  const luuThem = () =>
    start(async () => {
      const r = await themMucKho(projectId, ten, nd);
      if (r.ok) {
        toast.success("Đã thêm, mục đang ở trạng thái chưa duyệt");
        setTen("");
        setNd("");
        setThem(false);
      } else toast.error(r.error);
    });
  return (
    <section className="hc-panel space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-sm font-semibold">Nội dung sản phẩm</h2>
        <div className="flex flex-wrap gap-2">
          {coWeb && (
            <Button size="sm" variant="outline" disabled={dang} onClick={nhap}>
              {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <CloudDownload className="size-3.5" aria-hidden />} Lấy nội dung từ website
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setThem(!them)}>
            <Plus className="size-3.5" aria-hidden /> Thêm mục
          </Button>
        </div>
      </div>
      {them && (
        <div className="bg-muted/40 space-y-2 rounded-lg p-2">
          <Input value={ten} onChange={(e) => setTen(e.target.value)} placeholder="Tên sản phẩm" aria-label="Tên sản phẩm" />
          <Textarea value={nd} onChange={(e) => setNd(e.target.value)} rows={5} placeholder="Công dụng theo công bố, độ tuổi, cách dùng, lưu ý…" aria-label="Nội dung" />
          <Button size="sm" disabled={dang} onClick={luuThem}>
            Lưu mục
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ["tat_ca", "Tất cả"],
            ["nhap", "Chưa duyệt"],
            ["da_duyet", "Đã duyệt"],
            ["web_doi", "Web đã đổi"],
            ["an", "Đã ẩn"],
          ] as [Loc, string][]
        ).map(([v, n]) => (
          <button key={v} type="button" onClick={() => setLoc(v)} aria-pressed={loc === v} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", loc === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}>
            {n} ({so(v)})
          </button>
        ))}
        <span className="relative ml-auto min-w-40 flex-1 sm:max-w-64 sm:flex-none">
          <Search className="text-muted-foreground absolute top-2 left-2 size-3.5" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên sản phẩm…" aria-label="Tìm trong kho" className="h-8 pl-7 text-xs" />
        </span>
      </div>
      {ds.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">{coWeb ? "Kho còn trống. Bấm Lấy nội dung từ website để bắt đầu." : "Kho còn trống. Bấm Thêm mục để nhập nội dung."}</p>
      ) : hien.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">Không có mục nào khớp.</p>
      ) : (
        <ul>
          {hien.map((m) => (
            <DongMuc key={`${m.id}:${m.noiDung.length}`} projectId={projectId} m={m} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function ThuNghiemForm({
  projectId,
  nguoi,
  model,
  dsModel,
  dsNguoi,
}: {
  projectId: number;
  nguoi: number[];
  model: string;
  dsModel: { id: string; ten: string }[];
  dsNguoi: { id: number; ten: string; vaiTro: string }[];
}) {
  const [chon, setChon] = useState(new Set(nguoi));
  const [mh, setMh] = useState(model);
  const [dang, start] = useTransition();
  const doi = (id: number) =>
    setChon((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const luu = () =>
    start(async () => {
      const r = await luuThuNghiem(projectId, [...chon], mh);
      if (r.ok) toast.success("Đã lưu. Người được chọn tải lại trang sẽ thấy nút SIMI AI.");
      else toast.error(r.error);
    });
  return (
    <section className="hc-panel space-y-2 p-3">
      <h2 className="font-heading text-sm font-semibold">Thử nghiệm SIMI AI</h2>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        Model
        <select value={mh} onChange={(e) => setMh(e.target.value)} className="border-input bg-card h-9 min-w-0 rounded-lg border px-2 text-sm">
          {dsModel.map((m) => (
            <option key={m.id} value={m.id}>
              {m.ten}
            </option>
          ))}
        </select>
      </label>
      <p className="text-muted-foreground text-xs">Mỗi câu dùng AI tốn khoảng 0,03 USD. Hết credit thì SIMI tự chuyển sang tìm trong kho. Tài khoản admin luôn thấy nút SIMI AI để kiểm tra.</p>
      <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {dsNguoi.map((n) => (
          <label key={n.id} className="hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm">
            <input type="checkbox" checked={chon.has(n.id)} onChange={() => doi(n.id)} className="size-4" />
            <span className="min-w-0 truncate">
              {n.ten} <span className="text-muted-foreground text-xs">· {n.vaiTro}</span>
            </span>
          </label>
        ))}
      </div>
      <Button size="sm" disabled={dang} onClick={luu}>
        {dang && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />} Lưu thử nghiệm ({chon.size} người)
      </Button>
    </section>
  );
}
