"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import {
  CheckCircle2,
  CircleMinus,
  FileUp,
  LoaderCircle,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  autoDetectMapping,
  CRM_FIELDS,
  FIELD_LABELS,
  REQUIRED_FIELDS,
  type CrmField,
} from "@/lib/import-map";

type ProjectOpt = { id: number; name: string; slug: string };
type Summary = {
  totalRows: number;
  invalid: number;
  dupInFile: number;
  dupInDb: number;
  willImport: number;
  dateParseFail?: number;
  closedNoDate?: number;
  closedNoDateSample?: { name: string; phone: string }[];
  unmappedStatuses?: string[];
  imported?: number;
  sample: { name: string; phone: string; product: string | null; value: number | null; status: string }[];
};

export function ImportClient({ projects }: { projects: ProjectOpt[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [csvText, setCsvText] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<CrmField, string>>(
    {} as Record<CrmField, string>,
  );
  const [projectId, setProjectId] = useState<string>(
    projects.length === 1 ? String(projects[0].id) : "",
  );
  const [preview, setPreview] = useState<Summary | null>(null);
  const [done, setDone] = useState<Summary | null>(null);
  const [pending, startTransition] = useTransition();

  const [dragOver, setDragOver] = useState(false);

  function processFile(file: File) {
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type && !file.type.includes("csv")) {
      toast.error("Cần file .csv (export từ Google Sheet)");
      return;
    }
    setFileName(file.name);
    setPreview(null);
    setDone(null);
    file.text().then((text) => {
      setCsvText(text);
      const res = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: "greedy",
        transformHeader: (h) => h.trim(),
      });
      const hdrs = res.meta.fields ?? [];
      setHeaders(hdrs);
      setRows(res.data);
      setMapping(autoDetectMapping(hdrs));
    });
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    // cho phép chọn LẠI cùng 1 file (onChange không bắn nếu value không đổi)
    e.target.value = "";
  }

  const missingRequired = REQUIRED_FIELDS.filter((f) => !mapping[f]);
  const canRun = csvText && projectId && missingRequired.length === 0;

  async function callImport(dryRun: boolean) {
    const res = await fetch("/api/import/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csvText, mapping, projectId: Number(projectId), dryRun }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      toast.error(loiTiengViet(data?.error, res.status, "Chưa nhập được"));
      return null;
    }
    return data as Summary & { dryRun: boolean };
  }

  function runDryRun() {
    startTransition(async () => {
      const data = await callImport(true);
      if (data) {
        setPreview(data);
        setDone(null);
      }
    });
  }

  function runImport() {
    startTransition(async () => {
      const data = await callImport(false);
      if (data) {
        setDone(data);
        setPreview(null);
        toast.success(`Đã import ${data.imported ?? 0} lead`);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Bước 1: chọn file + project */}
      <Card className="hc-panel">
        <CardHeader>
          <CardTitle className="font-heading text-sm">1. Chọn file &amp; job</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* input file ẩn kiểu sr-only (KHÔNG display:none — mobile mở picker ổn),
              label htmlFor mở hộp thoại NATIVE, không phụ thuộc JS .click() */}
          <input
            ref={fileRef}
            id="csv-file-input"
            type="file"
            accept=".csv,text/csv"
            onChange={onFile}
            className="sr-only"
          />
          <label
            htmlFor="csv-file-input"
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) processFile(f);
            }}
            className={
              "border-input bg-card/70 hover:border-primary/50 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center shadow-[inset_0_1px_0_oklch(1_0_0/0.72)] transition-colors" +
              (dragOver ? " border-primary bg-primary/5" : "")
            }
          >
            <FileUp className="text-muted-foreground size-6" aria-hidden />
            <span className="text-sm font-medium">
              Bấm để chọn file CSV
              <span className="text-muted-foreground font-normal">
                {" "}
                (hoặc kéo-thả vào đây)
              </span>
            </span>
            {fileName && (
              <span className="text-primary inline-flex items-center gap-1.5 text-sm">
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                {fileName} · <span className="tabular-nums">{rows.length}</span>{" "}
                dòng
              </span>
            )}
          </label>
          <div className="max-w-xs">
            <Label htmlFor="imp-project" className="mb-1.5">
              Import vào job
            </Label>
            <select
              id="imp-project"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                // ĐỔI JOB LÀ PHẢI CHẠY THỬ LẠI. Kết quả xem trước cũ thuộc job CŨ; giữ
                // nguyên thì nút "Import thật" vẫn mở và ghi hàng nghìn lead vào SAI JOB.
                setPreview(null);
                setDone(null);
              }}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
            >
              <option value="">— chọn job —</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (/{p.slug})
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Bước 2: mapping cột */}
      {headers.length > 0 && (
        <Card className="hc-panel">
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              2. Mapping cột (tự nhận diện, sửa được)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              {CRM_FIELDS.map((field) => (
                <div key={field} className="flex items-center gap-2">
                  <Label className="w-40 shrink-0 text-sm">
                    {FIELD_LABELS[field]}
                    {REQUIRED_FIELDS.includes(field) && (
                      <span className="text-destructive"> *</span>
                    )}
                  </Label>
                  <select
                    value={mapping[field] ?? ""}
                    onChange={(e) => {
                      setMapping((m) => ({ ...m, [field]: e.target.value }));
                      // Đổi cách map cột → kết quả xem trước cũ không còn đúng nữa.
                      setPreview(null);
                      setDone(null);
                    }}
                    className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 min-w-0 flex-1 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
                  >
                    <option value="">— không map —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground mt-3 text-xs">
              Cột không map (fbclid/utm/ad_id/campaign…) sẽ được gộp nguyên khối vào
              tracking (source_meta), không mất dữ liệu. Trạng thái cũ: new→Chưa
              chia, tu_choi→Bỏ, giữ nguyên hen_lai/chot/bo.
            </p>
            {missingRequired.length > 0 && (
              <p className="text-destructive mt-2 text-sm">
                Cần map: {missingRequired.map((f) => FIELD_LABELS[f]).join(", ")}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Bước 3: preview 10 dòng */}
      {rows.length > 0 && (
        <Card className="hc-panel">
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              3. Xem trước 10 dòng đầu
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table className="min-w-[600px]">
              <TableHeader>
                <TableRow>
                  {CRM_FIELDS.filter((f) => mapping[f]).map((f) => (
                    <TableHead key={f}>{FIELD_LABELS[f]}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, 10).map((row, i) => (
                  <TableRow key={i}>
                    {CRM_FIELDS.filter((f) => mapping[f]).map((f) => (
                      <TableCell key={f} className="max-w-40 truncate">
                        {row[mapping[f]] ?? ""}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Bước 4: dry-run + import */}
      {headers.length > 0 && (
        <Card className="hc-panel">
          <CardHeader>
            <CardTitle className="font-heading text-sm">4. Import</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={runDryRun}
                disabled={!canRun || pending}
                className="pointer-coarse:min-h-11"
              >
                {pending && !done ? <LoaderCircle className="animate-spin" /> : <Upload />}
                Xem trước (dry-run)
              </Button>
              <Button
                onClick={runImport}
                disabled={!preview || pending || preview.willImport === 0}
                className="pointer-coarse:min-h-11"
              >
                {pending && preview ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <CheckCircle2 />
                )}
                Import thật {preview ? `(${preview.willImport})` : ""}
              </Button>
            </div>

            {preview && (
              <div className="hc-panel bg-muted/55 p-3 text-sm">
                <p className="font-medium">Kết quả xem trước</p>
                <ul className="mt-1.5 space-y-1">
                  <li className="text-muted-foreground flex items-center justify-between gap-2">
                    <span>Tổng dòng</span>
                    <span className="tabular-nums">{preview.totalRows}</span>
                  </li>
                  <li className="text-foreground flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2
                        className="text-status-chot size-3.5 shrink-0"
                        aria-hidden
                      />
                      Sẽ import
                    </span>
                    <b className="tabular-nums">{preview.willImport}</b>
                  </li>
                  <li className="text-muted-foreground flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CircleMinus className="size-3.5 shrink-0" aria-hidden />
                      Bỏ qua — thiếu tên/SĐT
                    </span>
                    <span className="tabular-nums">{preview.invalid}</span>
                  </li>
                  <li className="text-muted-foreground flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CircleMinus className="size-3.5 shrink-0" aria-hidden />
                      Bỏ qua — trùng trong file
                    </span>
                    <span className="tabular-nums">{preview.dupInFile}</span>
                  </li>
                  <li className="text-muted-foreground flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CircleMinus className="size-3.5 shrink-0" aria-hidden />
                      Bỏ qua — SĐT đã có trong job
                    </span>
                    <span className="tabular-nums">{preview.dupInDb}</span>
                  </li>
                </ul>
                {(preview.dateParseFail ||
                  preview.closedNoDate ||
                  preview.unmappedStatuses?.length) && (
                  <div className="border-accent-warm/40 bg-accent-warm/10 text-accent-warm mt-2 space-y-1 rounded-md border p-2.5 text-xs">
                    {preview.closedNoDate ? (
                      <p className="flex items-start gap-1.5">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                          <b>{preview.closedNoDate}</b> đơn ĐÃ CHỐT thiếu ngày → doanh
                          thu sẽ tính vào <b>THÁNG IMPORT</b> (sai báo cáo tháng). Bổ
                          sung cột ngày trong Sheet trước khi import thật.
                          {preview.closedNoDateSample?.length ? (
                            <>
                              {" "}
                              Ví dụ:{" "}
                              {preview.closedNoDateSample
                                .map((s) => `${s.name} (${s.phone})`)
                                .join(", ")}
                              .
                            </>
                          ) : null}
                        </span>
                      </p>
                    ) : null}
                    {preview.dateParseFail ? (
                      <p className="flex items-start gap-1.5">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                          <b>{preview.dateParseFail}</b> dòng KHÔNG đọc được ngày →
                          sẽ lấy giờ import (sai báo cáo hồi quy). Kiểm định dạng cột
                          ngày trước khi import thật.
                        </span>
                      </p>
                    ) : null}
                    {preview.unmappedStatuses?.length ? (
                      <p className="flex items-start gap-1.5">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                          Status không nhận diện (→ hạ về hàng chờ):{" "}
                          <b>{preview.unmappedStatuses.join(", ")}</b>. Nếu là đơn đã
                          chốt, báo để bổ sung mapping trước khi import.
                        </span>
                      </p>
                    ) : null}
                  </div>
                )}
                {preview.willImport > 0 && (
                  <p className="text-muted-foreground mt-2 text-xs">
                    Bấm &quot;Import thật&quot; để ghi {preview.willImport} lead vào job.
                  </p>
                )}
              </div>
            )}

            {done && (
              <div className="border-status-chot/40 bg-status-chot/10 rounded-lg border p-3 text-sm">
                <p className="text-status-chot flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="size-4" /> Đã import {done.imported} lead
                  vào job.
                </p>
                <p className="text-muted-foreground mt-1 text-xs">
                  Bỏ qua {done.invalid + done.dupInFile + done.dupInDb} dòng (thiếu
                  dữ liệu / trùng). Lead đã vào hàng chờ — QL vào chia cho sale.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
