import { desc, eq } from "drizzle-orm";
import { Bot, MessagesSquare, Timer, Trophy } from "lucide-react";
import { db } from "@/db";
import { aiCauHinh, aiPhanTich } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { duoiKeyAi, trangThaiCreditAi } from "@/lib/ai/claude";
import type { KetCuc, KetQuaPhanTich } from "@/lib/ai/phan-tich";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { NoProject } from "@/components/no-project";
import { formatDateTime } from "@/lib/format";
import { GiongDieuForm, KeyForm, NutPhanTich, NutThemTinNhanh } from "./ai-client";

export const metadata = { title: "Trợ lý AI · Hương Chất Kids - CRM" };

const TRANG_THAI: Record<string, string> = {
  cho: "Đang xếp hàng gửi AI",
  dang_chay: "AI đang đọc hội thoại",
  tong_hop: "Đang tổng hợp báo cáo",
  xong: "Xong",
  loi: "Lỗi",
};
const KET_CUC: Record<KetCuc, string> = {
  chot_don: "Chốt đơn",
  hen_lai: "Hẹn lại",
  dang_tu_van: "Đang tư vấn",
  mat_khach: "Mất khách",
  khong_ro: "Chưa rõ",
};
const MUC_DO: Record<string, string> = { rat_nhieu: "Rất nhiều", nhieu: "Nhiều", thinh_thoang: "Thỉnh thoảng" };

/**
 * TRỢ LÝ AI (28/09/2026) — chỉ admin: nhận xét từng nhân viên nằm cùng phạm vi với báo cáo
 * doanh số (lib/pham-vi-don.ts), và key API là tiền của công ty.
 */
export default async function AiTroLyPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao />;

  const [cauHinh, duoiKey, dsDot] = await Promise.all([
    db.query.aiCauHinh.findFirst({ where: eq(aiCauHinh.id, 1) }),
    duoiKeyAi(),
    db
      .select()
      .from(aiPhanTich)
      .where(eq(aiPhanTich.projectId, project.id))
      .orderBy(desc(aiPhanTich.id))
      .limit(8),
  ]);
  const dotXong = dsDot.find((d) => d.trangThai === "xong" && d.ketQua);
  const kq = (dotXong?.ketQua ?? null) as KetQuaPhanTich | null;
  const dangDo = dsDot.find((d) => ["cho", "dang_chay", "tong_hop"].includes(d.trangThai));

  const credit = await trangThaiCreditAi();
  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Bot}
        title="Trợ lý AI"
        description={`${project.name} · đọc hội thoại khách, phân tích cách trả lời, gợi ý câu trả lời trong Hộp thư`}
      />
      {credit.hetCreditLuc && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Đã hết credit API Anthropic từ {credit.hetCreditLuc.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}. Các tính năng AI đang tạm tắt, SIMI chuyển sang tìm trong kho. Nạp credit xong AI tự bật lại trong khoảng 30 phút.
        </p>
      )}

      <section className="hc-panel space-y-3 p-4">
        <KeyForm duoiKey={duoiKey} />
        <p className="text-muted-foreground text-xs">
          Dùng Claude của Anthropic. Nội dung tin nhắn được gửi sang Anthropic để xử lý (Anthropic không dùng dữ liệu API để huấn luyện). Key lưu mã hoá trên máy chủ, không hiện lại.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {dangDo ? (
            <p className="text-sm">
              <b>{TRANG_THAI[dangDo.trangThai]}</b> — đợt #{dangDo.id} ({dangDo.soHoiThoai.toLocaleString("vi-VN")} hội thoại, bắt đầu {formatDateTime(dangDo.taoLuc)}). Trang tự có kết quả khi xong; thường 1–2 giờ.
            </p>
          ) : (
            <NutPhanTich projectId={project.id} coKey={Boolean(duoiKey)} />
          )}
        </div>
        {dsDot.length > 0 && (
          <ul className="text-muted-foreground space-y-0.5 text-xs">
            {dsDot.map((d) => (
              <li key={d.id}>
                Đợt #{d.id} · {formatDateTime(d.taoLuc)} · {TRANG_THAI[d.trangThai] ?? d.trangThai}
                {d.soHoiThoai ? ` · ${d.soHoiThoai.toLocaleString("vi-VN")} hội thoại` : ""}
                {Number(d.chiPhiUsd) > 0 ? ` · ${Number(d.chiPhiUsd).toFixed(2)} USD` : ""}
                {d.loi ? ` · ${d.loi}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hc-panel space-y-2 p-4">
        <h2 className="font-heading text-base font-semibold">Giọng điệu của shop (dùng cho gợi ý trả lời)</h2>
        <p className="text-muted-foreground text-xs">
          Nhân viên bấm ✨ ở ô soạn tin trong Hộp thư → AI soạn 2–3 câu theo giọng này, dùng giá/chính sách trong tin nhắn nhanh. Không tự gửi cho khách.
        </p>
        <GiongDieuForm hienTai={cauHinh?.giongDieu ?? null} banMoi={kq?.giongDieu ?? null} />
      </section>

      {kq && dotXong && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={MessagesSquare} label="Hội thoại AI đã đọc" count={kq.soHoiThoaiDoc} sub={`${formatDateTime(dotXong.tuNgay)} → ${formatDateTime(dotXong.denNgay)}`} />
            <StatTile icon={Trophy} tone="green" label="Chốt đơn (AI đánh giá)" count={kq.theoKetCuc.chot_don} sub={`${kq.theoKetCuc.mat_khach} mất khách · ${kq.theoKetCuc.hen_lai} hẹn lại`} />
            <StatTile icon={Timer} label="Phản hồi trung vị" value={kq.phutPhanHoiTrungVi == null ? "—" : `${kq.phutPhanHoiTrungVi.toFixed(0)} phút`} sub="từ lúc khách nhắn tới lúc shop trả lời" />
            <StatTile icon={Bot} label="Chi phí đợt này" value={`${Number(dotXong.chiPhiUsd).toFixed(2)} USD`} sub={`${(dotXong.tokenVao / 1e6).toFixed(1)}M token vào`} />
          </div>

          <section className="hc-panel p-4">
            <h2 className="font-heading mb-2 text-base font-semibold">Từng nhân viên (theo thẻ Pancake)</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-muted-foreground text-[11px] uppercase">
                  <tr className="text-left">
                    <th className="py-1.5 pr-2">Nhân viên</th>
                    <th className="px-2 text-right">Hội thoại</th>
                    <th className="px-2 text-right">Chốt (AI)</th>
                    <th className="px-2 text-right">Có đơn thật</th>
                    <th className="px-2 text-right">Phản hồi</th>
                    <th className="px-2 text-right">Điểm TB</th>
                  </tr>
                </thead>
                <tbody>
                  {kq.theoSale.map((s) => (
                    <tr key={s.ten} className="border-border/60 border-t">
                      <td className="py-1.5 pr-2 font-medium">{s.ten}</td>
                      <td className="px-2 text-right tabular-nums">{s.soHoiThoai}</td>
                      <td className="px-2 text-right tabular-nums">{s.soChotTheoAi}</td>
                      <td className="px-2 text-right tabular-nums">{s.soCoDonThat}</td>
                      <td className="px-2 text-right tabular-nums">{s.phutPhanHoiTrungVi == null ? "—" : `${s.phutPhanHoiTrungVi.toFixed(0)}′`}</td>
                      <td className="px-2 text-right tabular-nums">{s.diemTrungBinh ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {kq.theoSale
                .filter((s) => s.nhanXet)
                .map((s) => (
                  <article key={s.ten} className="border-border/70 rounded-lg border p-3 text-sm">
                    <h3 className="font-semibold">{s.ten}</h3>
                    <p className="text-muted-foreground mt-1">{s.nhanXet}</p>
                    <DanhSach tieuDe="Điểm mạnh" ds={s.diemManh} />
                    <DanhSach tieuDe="Cần sửa" ds={s.diemYeu} />
                    <DanhSach tieuDe="Việc nên làm ngay" ds={s.goiY} />
                    <DanhSach tieuDe="Câu nói hay để cả đội học" ds={s.cauMauHay} />
                  </article>
                ))}
            </div>
          </section>

          <section className="grid gap-3 lg:grid-cols-2">
            <div className="hc-panel p-4 text-sm">
              <h2 className="font-heading text-base font-semibold">Điều làm khách chốt đơn</h2>
              <DanhSach ds={kq.kinhNghiemChot} />
            </div>
            <div className="hc-panel p-4 text-sm">
              <h2 className="font-heading text-base font-semibold">Lỗi hay làm mất khách</h2>
              <DanhSach ds={kq.loiThuongGap} />
            </div>
          </section>

          <section className="hc-panel p-4">
            <h2 className="font-heading text-base font-semibold">Câu khách hay hỏi ({kq.cauHoiThuongGap.length})</h2>
            <p className="text-muted-foreground mb-2 text-xs">
              Câu trả lời mẫu viết theo giọng shop; chỗ [giá] / [thông tin] là AI không được bịa — sửa trước khi dùng. Bấm để đưa vào tin nhắn nhanh của cả đội.
            </p>
            <ul className="space-y-2">
              {kq.cauHoiThuongGap.map((c, i) => (
                <li key={i} className="border-border/70 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>{c.cauHoi}</b>
                    <span className="bg-muted rounded px-1.5 py-0.5 text-[11px]">{MUC_DO[c.mucDo] ?? c.mucDo}</span>
                    <span className="text-muted-foreground font-mono text-[11px]">/{c.tieuDe}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap">{c.cauTraLoiMau}</p>
                  <div className="mt-2">
                    <NutThemTinNhanh projectId={project.id} tieuDe={c.tieuDe} noiDung={c.cauTraLoiMau} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <p className="text-muted-foreground text-xs">
            Kết cục các hội thoại: {Object.entries(kq.theoKetCuc).map(([k, n]) => `${KET_CUC[k as KetCuc]} ${n}`).join(" · ")}. Số hội thoại, phút phản hồi, &quot;có đơn thật&quot; do hệ thống đếm; nhận xét và &quot;chốt (AI)&quot; là AI đọc hiểu — nên xem như gợi ý kèm cặp, không phải chấm lương.
          </p>
        </>
      )}
    </div>
  );
}

function DanhSach({ tieuDe, ds }: { tieuDe?: string; ds: string[] }) {
  if (!ds?.length) return null;
  return (
    <div className="mt-2">
      {tieuDe && <p className="text-muted-foreground text-[11px] font-semibold uppercase">{tieuDe}</p>}
      <ul className="mt-0.5 list-disc space-y-0.5 pl-5">
        {ds.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}
