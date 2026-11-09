import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { BookOpenCheck, CircleDollarSign, MessageCircleQuestion, ThumbsDown, TriangleAlert } from "lucide-react";
import { db } from "@/db";
import { hoiAiNhatKy, khoKienThuc, khoKienThucAnh, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectTeam, getSelectedProject, requireRolePage } from "@/lib/scope";
import { cauHinhHoiAi } from "@/lib/ai/hoi-ai";
import { MODEL_HOI_AI } from "@/lib/ai/hoi-ai-thuan";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { formatDateTime, ROLE_LABEL } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { KhoClient, ThuNghiemForm } from "./kho-client";

export const metadata = { title: "Kho kiến thức AI · Hương Chất Kids - CRM" };

/**
 * KHO KIẾN THỨC AI (05/11/2026). SIMI AI CHỈ được nói công dụng / cách dùng từ nội dung ĐÃ DUYỆT ở đây. Duyệt từng mục,
 * cố ý không có nút duyệt tất cả: đây là sản phẩm cho trẻ em, người duyệt phải đọc. Câu trả lời bị đánh dấu sai hiện ở
 * cuối trang để biết tài liệu thiếu gì.
 */
export default async function KhoKienThucPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const dauThang = sql`date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'`;
  const [ds, ch, doi, web, thongKe, saiGanDay, dsAnh] = await Promise.all([
    db
      .select({
        id: khoKienThuc.id,
        ten: khoKienThuc.ten,
        noiDung: khoKienThuc.noiDung,
        noiDungWeb: khoKienThuc.noiDungWeb,
        maNhanh: khoKienThuc.maNhanh,
        urlNguon: khoKienThuc.urlNguon,
        trangThai: khoKienThuc.trangThai,
        webDaDoi: khoKienThuc.webDaDoi,
        duyetLuc: khoKienThuc.duyetLuc,
        nguoiDuyet: users.displayName,
      })
      .from(khoKienThuc)
      .leftJoin(users, eq(users.id, khoKienThuc.duyetBoi))
      .where(eq(khoKienThuc.projectId, project.id))
      .orderBy(asc(khoKienThuc.ten)),
    cauHinhHoiAi(),
    getProjectTeam(project.id),
    duAnWeb(),
    db
      .select({
        n: sql<number>`count(*)::int`,
        usd: sql<string>`coalesce(sum(${hoiAiNhatKy.chiPhiUsd}), 0)`,
        sai: sql<number>`count(*) filter (where ${hoiAiNhatKy.danhGia} = -1)::int`,
        dung: sql<number>`count(*) filter (where ${hoiAiNhatKy.danhGia} = 1)::int`,
      })
      .from(hoiAiNhatKy)
      .where(and(eq(hoiAiNhatKy.projectId, project.id), gte(hoiAiNhatKy.taoLuc, dauThang))),
    db
      .select({
        id: hoiAiNhatKy.id,
        cauHoi: hoiAiNhatKy.cauHoi,
        traLoi: hoiAiNhatKy.traLoi,
        luc: hoiAiNhatKy.taoLuc,
        ten: users.displayName,
      })
      .from(hoiAiNhatKy)
      .leftJoin(users, eq(users.id, hoiAiNhatKy.userId))
      .where(and(eq(hoiAiNhatKy.projectId, project.id), eq(hoiAiNhatKy.danhGia, -1)))
      .orderBy(desc(hoiAiNhatKy.id))
      .limit(20),
    db
      .select({ id: khoKienThucAnh.id, khoId: khoKienThucAnh.khoId })
      .from(khoKienThucAnh)
      .where(eq(khoKienThucAnh.projectId, project.id))
      .orderBy(asc(khoKienThucAnh.id)),
  ]);
  const anhTheoMuc = new Map<number, number[]>();
  for (const a of dsAnh) anhTheoMuc.set(a.khoId, [...(anhTheoMuc.get(a.khoId) ?? []), a.id]);
  const daDuyet = ds.filter((d) => d.trangThai === "da_duyet").length;
  const tk = thongKe[0];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={BookOpenCheck}
        title="Kho kiến thức AI"
        description={`${project.name} · SIMI AI chỉ được nói công dụng, cách dùng từ nội dung đã duyệt ở đây`}
      />

      {(!ch.coKey || ch.hetCreditLuc) && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          {ch.coKey
            ? "Đã hết credit API Anthropic: SIMI đang tìm trong kho, không dùng AI. Nạp credit xong AI tự bật lại trong khoảng 30 phút."
            : "Chưa cài khoá API Anthropic nên SIMI chỉ tìm trong kho. Admin vào trang Trợ lý AI để dán khoá."}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={BookOpenCheck} tone="green" label="Đã duyệt" count={daDuyet} sub={`trên tổng ${ds.length} sản phẩm`} />
        <StatTile icon={MessageCircleQuestion} label="Câu hỏi tháng này" count={Number(tk?.n ?? 0)} sub={`${ch.nguoi.length} người trong thử nghiệm`} />
        <StatTile icon={ThumbsDown} tone="red" label="Bị đánh dấu sai" count={Number(tk?.sai ?? 0)} sub={`${Number(tk?.dung ?? 0)} câu được đánh dấu đúng`} />
        <StatTile icon={CircleDollarSign} tone="amber" label="Chi phí AI tháng này" count={Math.round(Number(tk?.usd ?? 0) * 100) / 100} sub="USD, ước tính theo bảng giá" />
      </div>

      <ThuNghiemForm
        projectId={project.id}
        nguoi={ch.nguoi}
        model={ch.model}
        dsModel={MODEL_HOI_AI.map((m) => ({ id: m.id, ten: `${m.ten} (${m.vao} / ${m.ra} USD mỗi triệu token)` }))}
        dsNguoi={doi.map((d) => ({ id: d.id, ten: d.displayName, vaiTro: ROLE_LABEL[d.role] ?? d.role }))}
      />

      <KhoClient
        projectId={project.id}
        coWeb={web?.id === project.id}
        ds={ds.map((d) => ({ ...d, duyetLuc: d.duyetLuc ? formatDateTime(d.duyetLuc) : null, anh: anhTheoMuc.get(d.id) ?? [] }))}
      />

      <section className="hc-panel space-y-2 p-3">
        <h2 className="font-heading text-sm font-semibold">Câu trả lời bị đánh dấu sai</h2>
        {saiGanDay.length === 0 ? (
          <p className="text-muted-foreground text-sm">Chưa có câu nào.</p>
        ) : (
          <ul className="space-y-2">
            {saiGanDay.map((s) => (
              <li key={s.id} className="border-b pb-2 text-sm last:border-0">
                <p className="font-medium">{s.cauHoi}</p>
                <p className="text-muted-foreground mt-0.5 whitespace-pre-wrap text-xs">{s.traLoi}</p>
                <p className="text-muted-foreground mt-0.5 text-[11px]">
                  {s.ten ?? "—"} · {formatDateTime(s.luc)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
