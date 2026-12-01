"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CheckCircle2, LoaderCircle, Play, RotateCcw, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DO_TUOI_AGENT, NHU_CAU, UOC_BAN_KEM_USD, UOC_MOT_SP_USD } from "@/lib/ai/agent-san-pham-thuan";
import type { AgentSanPham, UngVienAgent } from "@/lib/ai/agent-san-pham";
import { cn } from "@/lib/utils";
import { chayAgent, luuKichBanAgent } from "./actions";
import { soanBaiMoi } from "../kien-thuc-suc-khoe/actions";

const NHAN_TT: Record<string, string> = {
  cho: "Đang xếp hàng",
  dang_chay: "Agent đang chạy…",
  nhap: "Chờ duyệt",
  da_duyet: "Đã duyệt",
  an: "Đã ẩn",
  loi: "Lỗi",
};
const tenNc = (m: string) => NHU_CAU.find((x) => x[0] === m)?.[1] ?? m;
const tenTuoi = (m: string) => DO_TUOI_AGENT.find((x) => x[0] === m)?.[1] ?? m;
const mang = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const chu = (v: unknown) => (typeof v === "string" ? v : "");

export function ChonChay({ projectId, ds, laAdmin, thieuBanKem }: { projectId: number; ds: UngVienAgent[]; laAdmin: boolean; thieuBanKem: number[] }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const [mo, setMo] = useState(ds.every((d) => d.daCo == null));
  const [chon, setChon] = useState<Set<number>>(() => new Set(ds.filter((d) => d.daCo == null).slice(0, 10).map((d) => d.khoId)));
  if (!laAdmin) return null;
  const bat = (id: number) =>
    setChon((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const themBanKem = () => {
    if (!window.confirm(`Thêm phần gợi ý mua kèm (upsell) cho ${thieuBanKem.length} kịch bản, ước khoảng ${(thieuBanKem.length * UOC_BAN_KEM_USD).toFixed(1)} USD? Dùng lại phần nghiên cứu + kiến thức đã có, kịch bản được ghép lại và về Chờ duyệt.`)) return;
    start(async () => {
      const r = await chayAgent(projectId, thieuBanKem, true);
      if (!r.ok) return void toast.error(r.loi);
      toast.success(r.tinNhan ?? "Đã xếp hàng.");
      router.refresh();
    });
  };
  const chay = () => {
    if (!chon.size) return void toast.error("Chọn ít nhất một sản phẩm.");
    if (!window.confirm(`Chạy agent cho ${chon.size} sản phẩm, ước khoảng ${(chon.size * UOC_MOT_SP_USD).toFixed(1)} USD? Dữ liệu gửi Anthropic đã che tên, SĐT, địa chỉ.`)) return;
    start(async () => {
      const r = await chayAgent(projectId, [...chon]);
      if (!r.ok) return void toast.error(r.loi);
      toast.success(r.tinNhan ?? "Đã xếp hàng.");
      setMo(false);
      router.refresh();
    });
  };
  return (
    <section className="hc-panel space-y-2 border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setMo(!mo)} aria-expanded={mo} className="font-semibold">
          Chọn sản phẩm để chạy agent ({ds.length} sản phẩm đủ dữ liệu) {mo ? "▴" : "▾"}
        </button>
        <Button size="sm" onClick={chay} disabled={dang || !chon.size}>
          {dang ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
          Chạy agent cho {chon.size} sản phẩm (~{(chon.size * UOC_MOT_SP_USD).toFixed(1)} USD)
        </Button>
      </div>
      {thieuBanKem.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-2 text-xs">
          <span>{thieuBanKem.length} kịch bản chưa có phần gợi ý mua kèm (upsell).</span>
          <Button size="sm" variant="outline" className="h-7" onClick={themBanKem} disabled={dang}>
            <Sparkles className="size-3.5" aria-hidden /> Thêm phần bán kèm (~{(thieuBanKem.length * UOC_BAN_KEM_USD).toFixed(1)} USD)
          </Button>
        </div>
      )}
      {mo && (
        <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
          {ds.map((d) => (
            <li key={d.khoId}>
              <label className="hover:bg-muted/40 flex cursor-pointer items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11">
                <input type="checkbox" checked={chon.has(d.khoId)} onChange={() => bat(d.khoId)} className="size-4" />
                <span className="min-w-0 flex-1 truncate">{d.ten}</span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {d.soHt} hội thoại · {d.soHtCoDon} có đơn · {d.soDon180} đơn/năm
                  {d.daCo && ` · ${NHAN_TT[d.daCo] ?? d.daCo}`}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        Mỗi sản phẩm: agent Nghiên cứu sản phẩm (thông tin đã duyệt, giá, đơn hàng, câu khách hỏi) → agent Kiến thức tư vấn (cách đội đã chốt được đơn,
        bài kiến thức sức khoẻ đã duyệt) → agent Bán kèm (sản phẩm nên dùng cùng: theo công bố / bài đã duyệt / khách thật mua cùng) → SIMI ghép kịch bản sale. Dùng kết quả SIMI đã đọc hội thoại ở mục Kịch bản sale AI, không đọc lại.
      </p>
    </section>
  );
}

function Khoi({ tieuDe, children }: { tieuDe: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-muted-foreground mb-0.5 text-xs font-medium">{tieuDe}</p>
      {children}
    </div>
  );
}

function DsChu({ v }: { v: unknown }) {
  const ds = mang(v).map(String).filter(Boolean);
  if (!ds.length) return <p className="text-muted-foreground text-xs">—</p>;
  return (
    <ul className="list-disc space-y-0.5 pl-5">
      {ds.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

function NghienCuu({ a }: { a: AgentSanPham }) {
  const n = a.nghienCuu;
  const sl = a.soLieu as { soDon365?: number; soKhach365?: number; soKhachMuaLai?: number; chuKyTrungViNgay?: number | null; muaKem?: { ten: string; soDon: number }[] };
  return (
    <div className="space-y-2 text-sm">
      <p>{chu(n.tomTat)}</p>
      <Khoi tieuDe="Dành cho ai">
        <p>{chu(n.danhChoAi)}</p>
      </Khoi>
      <Khoi tieuDe="Công dụng (theo công bố)">
        <DsChu v={n.congDung} />
      </Khoi>
      <Khoi tieuDe="Cách dùng">
        <p>{chu(n.cachDung)}</p>
      </Khoi>
      <Khoi tieuDe="Điểm nổi bật">
        <DsChu v={n.diemNoiBat} />
      </Khoi>
      <Khoi tieuDe="Khách hay hỏi">
        <ul className="space-y-1">
          {mang(n.cauHoiThuongGap).map((x, i) => {
            const q = x as { hoi?: string; traLoi?: string };
            return (
              <li key={i}>
                <b>{q.hoi}</b> — {q.traLoi}
              </li>
            );
          })}
        </ul>
      </Khoi>
      <Khoi tieuDe="Số liệu đơn (máy tính, 365 ngày)">
        <p className="text-xs tabular-nums">
          {sl.soDon365 ?? 0} đơn · {sl.soKhach365 ?? 0} khách · {sl.soKhachMuaLai ?? 0} khách mua lại · chu kỳ mua lại ~
          {sl.chuKyTrungViNgay ?? "?"} ngày
        </p>
        {!!sl.muaKem?.length && <p className="text-xs">Hay mua kèm: {sl.muaKem.map((m) => `${m.ten} (${m.soDon})`).join(", ")}</p>}
      </Khoi>
      <Khoi tieuDe="Gợi ý mua kèm (agent bán kèm)">
        <BanKem v={a.kienThuc.banKem} />
      </Khoi>
      <Khoi tieuDe="Lưu ý an toàn">
        <DsChu v={n.luuY} />
      </Khoi>
      {mang(n.canKiemTra).length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2">
          <p className="mb-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">Nhân viên đang nói lệch / vượt công bố — cần chấn chỉnh</p>
          <DsChu v={n.canKiemTra} />
        </div>
      )}
    </div>
  );
}

const NHAN_CO_SO: Record<string, string> = { cong_bo: "theo công bố", bai_da_duyet: "theo bài đã duyệt", so_lieu_mua_kem: "khách thật hay mua cùng" };

function BanKem({ v }: { v: unknown }) {
  const ds = mang(v) as { ten?: string; vaiTro?: string; lyDo?: string; coSo?: string; nguon?: string; khiNao?: string; cauMau?: string; soDonMuaCung?: number }[];
  if (!ds.length) return <p className="text-muted-foreground text-xs">Chưa có (bấm &ldquo;Thêm phần bán kèm&rdquo; ở trên, hoặc chạy lại agent).</p>;
  return (
    <ul className="space-y-1.5">
      {ds.map((x, i) => (
        <li key={i}>
          <b>{x.ten}</b> — {x.vaiTro}
          <span className="text-muted-foreground text-xs">
            {" "}
            ({NHAN_CO_SO[x.coSo ?? ""] ?? x.coSo}
            {x.nguon ? `: ${x.nguon}` : ""}
            {x.soDonMuaCung ? ` · ${x.soDonMuaCung} đơn mua cùng/180 ngày` : ""})
          </span>
          <p className="text-xs">{x.lyDo}</p>
          {x.khiNao && <p className="text-muted-foreground text-xs">Khi nào: {x.khiNao}</p>}
          {x.cauMau && <p className="text-xs italic">“{x.cauMau}”</p>}
        </li>
      ))}
    </ul>
  );
}

function KienThuc({ a, laAdmin }: { a: AgentSanPham; laAdmin: boolean }) {
  const k = a.kienThuc;
  const [dang, start] = useTransition();
  const soan = (chuDe: string, doTuoi: string, yeuCau: string) =>
    start(async () => {
      try {
        const r = await soanBaiMoi(chuDe, doTuoi, yeuCau);
        if (!r.ok) return void toast.error(r.error);
        toast.success("SIMI đang soạn bài (2–5 phút) ở mục Kiến thức sức khoẻ. Duyệt bài xong thì chạy lại agent sản phẩm này.");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Không soạn được.");
      }
    });
  return (
    <div className="space-y-2 text-sm">
      <Khoi tieuDe="Khách đang lo gì">
        <p>{chu(k.nhuCauKhach)}</p>
      </Khoi>
      <Khoi tieuDe="Câu hỏi khai thác nhu cầu">
        <DsChu v={k.cauHoiKhaiThac} />
      </Khoi>
      <Khoi tieuDe="Kiến thức nền nên chia sẻ (bài đã duyệt)">
        <ul className="space-y-0.5">
          {mang(k.kienThucNen).map((x, i) => {
            const y = x as { y?: string; nguon?: string };
            return (
              <li key={i}>
                {y.y} <span className="text-muted-foreground text-xs">— {y.nguon}</span>
              </li>
            );
          })}
          {!mang(k.kienThucNen).length && <li className="text-muted-foreground text-xs">Chưa có bài kiến thức đã duyệt phù hợp.</li>}
        </ul>
      </Khoi>
      <Khoi tieuDe="Xử lý từ chối">
        <ul className="space-y-1">
          {mang(k.xuLyTuChoi).map((x, i) => {
            const y = x as { tuChoi?: string; cachNoi?: string };
            return (
              <li key={i}>
                <b>{y.tuChoi}</b> → {y.cachNoi}
              </li>
            );
          })}
        </ul>
      </Khoi>
      <Khoi tieuDe="Câu mẫu đã chốt được đơn">
        <DsChu v={k.cauMauHieuQua} />
      </Khoi>
      <Khoi tieuDe="Cần tránh">
        <DsChu v={k.canTranh} />
      </Khoi>
      {mang(k.kienThucCanBoSung).length > 0 && (
        <div className="rounded-lg border border-dashed p-2">
          <p className="mb-1 flex items-center gap-1 text-xs font-medium">
            <BookOpen className="size-3.5" aria-hidden /> Kiến thức còn thiếu — agent đề nghị soạn thêm
          </p>
          <ul className="space-y-1">
            {mang(k.kienThucCanBoSung).map((x, i) => {
              const y = x as { chuDe: string; doTuoi: string; yeuCau: string };
              return (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    {y.yeuCau} <span className="text-muted-foreground">({y.doTuoi})</span>
                  </span>
                  {laAdmin && (
                    <Button size="sm" variant="outline" className="h-7" disabled={dang} onClick={() => soan(y.chuDe, y.doTuoi, y.yeuCau)}>
                      <Sparkles className="size-3.5" aria-hidden /> Nhờ SIMI soạn bài
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function TheAgent({ projectId, a, quanLy, laAdmin }: { projectId: number; a: AgentSanPham; quanLy: boolean; laAdmin: boolean }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [tab, setTab] = useState<"kb" | "nc" | "kt">("kb");
  const [nd, setNd] = useState(a.kichBan);
  const [dang, start] = useTransition();
  const coNoiDung = ["nhap", "da_duyet", "an"].includes(a.trangThai) && a.kichBan;
  const luu = (tt: string) =>
    start(async () => {
      const r = await luuKichBanAgent(projectId, a.id, nd, tt);
      if (!r.ok) return void toast.error(r.loi);
      toast.success(r.tinNhan ?? "Đã lưu.");
      router.refresh();
    });
  const chayLai = () => {
    if (!window.confirm(`Chạy lại agent cho "${a.ten}" (~${UOC_MOT_SP_USD} USD)? Bản đã duyệt vẫn được SIMI dùng tới khi duyệt bản mới.`)) return;
    start(async () => {
      const r = await chayAgent(projectId, [a.khoId]);
      if (!r.ok) return void toast.error(r.loi);
      toast.success("Đã xếp hàng chạy lại.");
      router.refresh();
    });
  };
  return (
    <li className="border-b last:border-0">
      <button type="button" onClick={() => setMo(!mo)} aria-expanded={mo} className="hover:bg-muted/50 flex w-full flex-wrap items-center justify-between gap-2 px-1 py-2 text-left text-sm">
        <span className="min-w-0">
          <span className="font-medium">{a.ten}</span>
          <span className="mt-0.5 flex flex-wrap gap-1">
            {a.nhuCau.map((n) => (
              <span key={n} className="bg-primary/10 text-primary rounded px-1.5 py-0.5 text-[10px]">
                {tenNc(n)}
              </span>
            ))}
            {a.doTuoi.map((n) => (
              <span key={n} className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px]">
                {tenTuoi(n)}
              </span>
            ))}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded px-1.5 py-0.5 text-xs",
            a.trangThai === "da_duyet"
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : a.trangThai === "loi"
                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                : "bg-muted text-muted-foreground",
          )}
        >
          {a.trangThai === "dang_chay" && <LoaderCircle className="mr-1 inline size-3 animate-spin" aria-hidden />}
          {NHAN_TT[a.trangThai] ?? a.trangThai}
        </span>
      </button>
      {mo && (
        <div className="space-y-3 pb-4">
          {a.loi && <p className="text-xs text-rose-600">Lỗi: {a.loi}</p>}
          {coNoiDung ? (
            <>
              <div className="flex flex-wrap gap-1.5" role="tablist">
                {(
                  [
                    ["kb", "Kịch bản sale"],
                    ["nc", "Agent nghiên cứu sản phẩm"],
                    ["kt", "Agent kiến thức tư vấn"],
                  ] as const
                ).map(([k, n]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    onClick={() => setTab(k)}
                    className={cn("rounded-md border px-2.5 py-1 text-xs font-medium pointer-coarse:min-h-11", tab === k ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {tab === "kb" &&
                (quanLy ? (
                  <Textarea value={nd} onChange={(e) => setNd(e.target.value)} rows={22} aria-label={`Kịch bản sale ${a.ten}`} className="text-sm" />
                ) : (
                  <p className="bg-muted/40 rounded-lg p-3 text-sm leading-relaxed whitespace-pre-wrap">{a.kichBan}</p>
                ))}
              {tab === "nc" && <NghienCuu a={a} />}
              {tab === "kt" && <KienThuc a={a} laAdmin={laAdmin} />}
            </>
          ) : (
            <p className="text-muted-foreground text-sm">{a.trangThai === "loi" ? "Agent chạy lỗi." : "Agent đang làm việc, quay lại sau ít phút."}</p>
          )}
          {quanLy && (
            <div className="flex flex-wrap items-center gap-2">
              {coNoiDung && (
                <>
                  <Button size="sm" disabled={dang} onClick={() => luu("da_duyet")}>
                    {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />} Đã đọc và duyệt
                  </Button>
                  <Button size="sm" variant="outline" disabled={dang} onClick={() => luu("nhap")}>
                    Lưu nháp
                  </Button>
                  <Button size="sm" variant="ghost" disabled={dang} onClick={() => luu("an")}>
                    Ẩn khỏi SIMI
                  </Button>
                </>
              )}
              {laAdmin && !["cho", "dang_chay"].includes(a.trangThai) && (
                <Button size="sm" variant="ghost" disabled={dang} onClick={chayLai}>
                  <RotateCcw className="size-3.5" aria-hidden /> Chạy lại agent
                </Button>
              )}
              <span className="text-muted-foreground text-xs">Chi phí: {a.chiPhiUsd.toFixed(2)} USD</span>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function DanhSachAgent({ projectId, ds, quanLy, laAdmin }: { projectId: number; ds: AgentSanPham[]; quanLy: boolean; laAdmin: boolean }) {
  const [q, setQ] = useState("");
  const [nc, setNc] = useState("");
  const hien = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ds.filter((a) => (!t || a.ten.toLowerCase().includes(t)) && (!nc || a.nhuCau.includes(nc)) && (quanLy || a.trangThai === "da_duyet"));
  }, [ds, q, nc, quanLy]);
  if (!ds.length) {
    return (
      <p className="hc-panel text-muted-foreground border p-4 text-sm">
        {quanLy ? "Chưa có agent nào. Admin chọn sản phẩm ở trên rồi bấm chạy." : "Chưa có kịch bản sản phẩm nào được duyệt."}
      </p>
    );
  }
  return (
    <section className="hc-panel space-y-2 border p-3">
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-48 flex-1">
          <Search className="text-muted-foreground absolute top-2.5 left-2 size-4" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm sản phẩm…"
            aria-label="Tìm sản phẩm"
            className="bg-background h-9 w-full rounded-md border pr-2 pl-8 text-sm"
          />
        </label>
        <select value={nc} onChange={(e) => setNc(e.target.value)} aria-label="Lọc theo nhu cầu" className="bg-background h-9 rounded-md border px-2 text-sm">
          <option value="">Mọi nhu cầu</option>
          {NHU_CAU.map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <ul>
        {hien.map((a) => (
          <TheAgent key={a.id} projectId={projectId} a={a} quanLy={quanLy} laAdmin={laAdmin} />
        ))}
      </ul>
    </section>
  );
}
