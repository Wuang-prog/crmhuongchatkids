import { desc, eq, sql } from "drizzle-orm";
import { BookOpenCheck, CircleDollarSign, FilePen, HeartPulse, TriangleAlert } from "lucide-react";
import { db } from "@/db";
import { kienThucSucKhoe, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { requireRolePage } from "@/lib/scope";
import { cauHinhHoiAi } from "@/lib/ai/hoi-ai";
import { CHU_DE, DO_TUOI, NGUON_UY_TIN, PHUT_SOAN_TOI_DA } from "@/lib/ai/suc-khoe-thuan";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { BaiClient, SoanForm } from "./bai-client";

export const metadata = { title: "Kiến thức sức khoẻ · Hương Chất Kids - CRM" };

/**
 * KIẾN THỨC SỨC KHOẺ TRẺ EM (17/11/2026 — chủ: SIMI tổng hợp kiến thức tăng chiều cao, cân nặng, đề kháng để sale tư vấn).
 * AI (Fable 5.2) tìm trong các trang y tế uy tín → soạn bài kèm nguồn → CHỈ ADMIN duyệt → SIMI dùng. Dùng chung mọi job.
 */
export default async function KienThucSucKhoePage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const [ds, ch] = await Promise.all([
    db
      .select({
        id: kienThucSucKhoe.id,
        chuDe: kienThucSucKhoe.chuDe,
        doTuoi: kienThucSucKhoe.doTuoi,
        tieuDe: kienThucSucKhoe.tieuDe,
        yeuCau: kienThucSucKhoe.yeuCau,
        noiDung: kienThucSucKhoe.noiDung,
        nguon: kienThucSucKhoe.nguon,
        trangThai: kienThucSucKhoe.trangThai,
        loi: kienThucSucKhoe.loi,
        soLanTim: kienThucSucKhoe.soLanTim,
        chiPhiUsd: kienThucSucKhoe.chiPhiUsd,
        taoLuc: kienThucSucKhoe.taoLuc,
        duyetLuc: kienThucSucKhoe.duyetLuc,
        quaHan: sql<boolean>`${kienThucSucKhoe.trangThai} = 'dang_soan' and ${kienThucSucKhoe.capNhatLuc} < now() - make_interval(mins => ${PHUT_SOAN_TOI_DA})`,
        nguoiDuyet: users.displayName,
      })
      .from(kienThucSucKhoe)
      .leftJoin(users, eq(users.id, kienThucSucKhoe.duyetBoi))
      .orderBy(desc(kienThucSucKhoe.id)),
    cauHinhHoiAi(),
  ]);
  // Đang soạn quá lâu (máy chủ khởi động lại giữa chừng) → hiện như lỗi để bấm soạn lại.
  const dsHien = ds.map((d) =>
    d.quaHan ? { ...d, trangThai: "loi", loi: "Soạn quá lâu không xong (có thể máy chủ vừa khởi động lại). Bấm Soạn lại." } : d,
  );
  const daDuyet = dsHien.filter((d) => d.trangThai === "da_duyet").length;
  const choDuyet = dsHien.filter((d) => d.trangThai === "nhap").length;
  const tongUsd = dsHien.reduce((t, d) => t + Number(d.chiPhiUsd), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        icon={HeartPulse}
        title="Kiến thức sức khoẻ trẻ em"
        description="AI tìm trong các trang y tế uy tín và soạn bài kèm nguồn. Admin duyệt xong SIMI mới dùng để gợi ý tư vấn cho sale."
      />
      {(!ch.coKey || ch.hetCreditLuc) && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          {ch.coKey ? "Đang hết credit API Anthropic nên chưa soạn được bài mới." : "Chưa cài khoá API Anthropic. Vào Trợ lý AI để dán khoá."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={BookOpenCheck} tone="green" label="Đã duyệt" count={daDuyet} sub="SIMI đang dùng" />
        <StatTile icon={FilePen} tone="amber" label="Chờ duyệt" count={choDuyet} sub="đọc kỹ trước khi duyệt" />
        <StatTile icon={HeartPulse} label="Tổng số bài" count={dsHien.length} />
        <StatTile icon={CircleDollarSign} label="Chi phí soạn" count={Math.round(tongUsd * 100) / 100} sub="USD, cộng dồn" />
      </div>
      <SoanForm chuDe={CHU_DE.map((c) => ({ id: c.id, ten: c.ten }))} doTuoi={[...DO_TUOI]} nguon={[...NGUON_UY_TIN]} />
      <BaiClient
        ds={dsHien.map((d) => ({
          id: d.id,
          chuDe: CHU_DE.find((c) => c.id === d.chuDe)?.ten ?? d.chuDe,
          doTuoi: d.doTuoi,
          tieuDe: d.tieuDe,
          yeuCau: d.yeuCau,
          noiDung: d.noiDung,
          nguon: d.nguon ?? [],
          trangThai: d.trangThai,
          loi: d.loi,
          soLanTim: d.soLanTim,
          chiPhiUsd: Number(d.chiPhiUsd),
          taoLuc: formatDateTime(d.taoLuc),
          duyet: d.duyetLuc ? `${d.nguoiDuyet ?? "—"} · ${formatDateTime(d.duyetLuc)}` : null,
        }))}
      />
    </div>
  );
}
