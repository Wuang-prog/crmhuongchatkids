import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { Inbox, UserRoundX } from "lucide-react";
import { db } from "@/db";
import { conversations, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  getNguoiNhanChia,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { findDuplicateSuspects, isValidVnPhone } from "@/lib/lead-quality";
import { khongTuHopThuCond, tuHopThuCond } from "@/lib/nguon-inbox";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { QueueClient } from "./queue-client";
import { NoProject } from "@/components/no-project";
import { xemToanBoDon } from "@/lib/pham-vi-don";
import { locKhachLamViec } from "@/lib/khach-an";
import { tomTatMuaTheoSdt } from "@/lib/lich-su-mua";

export const metadata = { title: "Hàng chờ chưa chia · Hương Chất Kids - CRM" };

const PAGE_SIZE = 24;

/**
 * LEAD MẤT CHỦ — nhóm thứ 2 của trang hàng chờ.
 *
 * Audit 04/08/2026: 5 lead (id 300-304) `assigned_to IS NULL` + status `hen_lai` từ
 * 14/07 nằm kẹt cứng — KHÔNG hiện ở `/queue` (vì không phải `cho_chia`), KHÔNG hiện ở
 * `/my` của ai (vì không có chủ). Không màn hình nào trong CRM đưa chúng ra ánh sáng.
 *
 * PHẠM VI: chỉ lead còn trong LUỒNG GỌI (`moi`/`dang_goi`/`hen_lai`). Cố ý KHÔNG gom
 * `chot`/`len_don` không chủ: prod đang có 4.187 lead như vậy — toàn bộ là đơn import
 * từ Nhanh, chúng đã đóng và thuộc HÀNG CHỜ RESALE (`/resale`), không phải việc cần
 * chia để gọi. Gom vào đây thì 5 lead thật sự kẹt sẽ chìm nghỉm giữa 4 nghìn dòng.
 */
const ORPHAN_STATUSES = ["moi", "dang_goi", "hen_lai"] as const;
const ORPHAN_LIMIT = 100;

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; nguon?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);

  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const xemHet = xemToanBoDon(user);
  const page = Math.max(1, Number(sp.page) || 1);
  // HAI TAB (15/09/2026): "Lead quảng cáo" (mặc định) và "Số từ page" — số Pancake bắt
  // được trong hội thoại, CRM tự tạo. Sếp muốn kéo TOÀN BỘ số trên page về để resale;
  // để chung một danh sách thì hàng nghìn số cũ đè lên lead quảng cáo vừa về.
  const tabPage = sp.nguon === "page";
  const whereChung = and(
    eq(leads.projectId, project.id),
    eq(leads.status, "cho_chia"),
    locKhachLamViec(user),
  );
  const where = and(whereChung, tabPage ? tuHopThuCond() : khongTuHopThuCond());
  const [demQc, demPage] = await Promise.all([
    db
      .select({ n: count() })
      .from(leads)
      .where(and(whereChung, khongTuHopThuCond())),
    db
      .select({ n: count() })
      .from(leads)
      .where(and(whereChung, tuHopThuCond())),
  ]);
  const soQc = Number(demQc[0]?.n ?? 0);
  const soPage = Number(demPage[0]?.n ?? 0);

  // Lead MẤT CHỦ: không ai phụ trách nhưng vẫn đang trong luồng gọi (xem ORPHAN_STATUSES).
  const orphanWhere = and(
    eq(leads.projectId, project.id),
    isNull(leads.assignedTo),
    inArray(leads.status, [...ORPHAN_STATUSES]),
    locKhachLamViec(user),
  );

  const [rows, [{ total }], nguoiNhan, orphanRows, [{ total: orphanTotal }]] =
    await Promise.all([
      db.query.leads.findMany({
        where,
        orderBy: desc(leads.createdAt),
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      }),
      db.select({ total: count() }).from(leads).where(where),
      getNguoiNhanChia(project.id),
      db.query.leads.findMany({
        where: orphanWhere,
        orderBy: desc(leads.createdAt),
        limit: ORPHAN_LIMIT,
      }),
      db.select({ total: count() }).from(leads).where(orphanWhere),
    ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // Người nhận số = cả đội bán (29/11/2026, getNguoiNhanChia) — kèm nhãn vai trò trong ô chọn.
  const NHAN_VAI_TRO: Record<string, string> = {
    sale: "Telesale",
    resale: "CSKH",
    sale_page: "Sale page",
    cskh: "CSKH page",
  };
  const telesales = nguoiNhan.map((t) => ({
    id: t.id,
    displayName: `${t.displayName} · ${NHAN_VAI_TRO[t.vaiTro] ?? t.vaiTro}`,
  }));

  // NHẮN TIN CHO KHÁCH ngay ở hàng chờ (25/09/2026 — chủ: "thêm lựa chọn nhắn tin cho
  // khách"). Khách đã nhắn page → mở ĐÚNG hội thoại mới nhất của khách trong Hộp thư.
  // Một truy vấn cho cả trang (chỉ mục conversations_lead_idx), không dò từng thẻ.
  const idsTrang = [...rows, ...orphanRows].map((l) => l.id);
  const hoiThoaiTheoLead = new Map<number, number>();
  if (idsTrang.length > 0) {
    const ht = await db
      .selectDistinctOn([conversations.leadId], {
        leadId: conversations.leadId,
        id: conversations.id,
      })
      .from(conversations)
      .where(
        and(
          inArray(conversations.leadId, idsTrang),
          eq(conversations.projectId, project.id),
        ),
      )
      .orderBy(conversations.leadId, desc(conversations.tinCuoiAt));
    for (const h of ht) if (h.leadId != null) hoiThoaiTheoLead.set(h.leadId, h.id);
  }

  // LỊCH SỬ MUA trên thẻ (05/10/2026 — chủ: "số lấy từ page chat chưa hiện lịch sử mua").
  // Người chia data không được xem lịch sử mua (lib/pham-vi-don.ts) → chỉ khi xemHet.
  const muaTheoSdt = xemHet
    ? await tomTatMuaTheoSdt(project.id, [...rows, ...orphanRows].map((l) => l.phone))
    : new Map();
  const muaCua = (phone: string) => muaTheoSdt.get(phone.replace(/\D/g, "").slice(-9)) ?? null;

  const dupMap = findDuplicateSuspects(
    rows.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );
  const orphanDupMap = findDuplicateSuspects(
    orphanRows.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={Inbox}
        title="Hàng chờ chưa chia"
        description={`${project.name} · ${total.toLocaleString("vi-VN")} ${tabPage ? "số từ page" : "lead"} đang chờ`}
      />
      <div className="mb-3 flex flex-wrap gap-1.5 text-xs lg:flex-none">
        <Link
          href="/queue"
          className={
            "rounded-md border px-2.5 py-1.5 font-medium " +
            (!tabPage
              ? "border-primary bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:bg-muted/50")
          }
        >
          Lead quảng cáo / landing ({soQc.toLocaleString("vi-VN")})
        </Link>
        <Link
          href="/queue?nguon=page"
          title="Số điện thoại Pancake bắt được trong hội thoại của page, CRM tự lưu — chia cho sale gọi hoặc để resale"
          className={
            "rounded-md border px-2.5 py-1.5 font-medium " +
            (tabPage
              ? "border-primary bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:bg-muted/50")
          }
        >
          Số từ page chat ({soPage.toLocaleString("vi-VN")})
        </Link>
      </div>
      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        <QueueClient
          leads={rows.map((l) => ({
            id: l.id,
            name: l.name,
            phone: l.phone,
            product: l.product,
            qty: l.qty,
            value: xemHet ? l.value : null, // chia data: chỉ tên + SĐT (28/09/2026)
            createdAt: l.createdAt.toISOString(),
            returning: Boolean(
              (l.sourceMeta as Record<string, unknown> | null)?.returning,
            ),
            nhan: l.nhan ?? [],
            invalidPhone: !isValidVnPhone(l.phone),
            dupOf: dupMap.get(l.id) ?? null,
            hoiThoaiId: hoiThoaiTheoLead.get(l.id) ?? null,
            mua: muaCua(l.phone),
          }))}
          telesales={telesales}
          currentUser={{ id: user.id, displayName: user.displayName }}
        />
        {/* Phân trang nằm NGAY dưới danh sách nó phân trang — nếu để dưới cùng thì người
          dùng tưởng nó phân trang cả nhóm "lead mất chủ" bên dưới. */}
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={(p) =>
            tabPage ? `/queue?nguon=page&page=${p}` : `/queue?page=${p}`
          }
        />

        {/* Nhóm LEAD MẤT CHỦ — chỉ hiện khi CÓ. Chia được y như hàng chờ thường (cùng
          route /api/leads/assign; route đó chỉ chặn lead đã chốt, còn moi/dang_goi/
          hen_lai thì gán chủ mới bình thường và giữ nguyên trạng thái). */}
        {orphanRows.length > 0 && (
          <div className="border-status-bo/30 mt-5 rounded-xl border border-dashed p-3">
            <div className="mb-3 flex items-start gap-2.5">
              <span className="bg-status-bo/12 text-status-bo flex size-9 shrink-0 items-center justify-center rounded-lg">
                <UserRoundX className="size-4.5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="font-heading text-sm font-semibold">
                  Lead không có người phụ trách ({orphanTotal})
                </h2>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  Đang dở luồng gọi nhưng không thuộc về ai — không nằm trong
                  hàng chờ, cũng không nằm ở &quot;Lead của tôi&quot; của bất kỳ
                  sale nào. Chia lại để có người gọi tiếp.
                  {orphanTotal > ORPHAN_LIMIT &&
                    ` Đang hiện ${ORPHAN_LIMIT}/${orphanTotal} lead mới nhất.`}
                </p>
              </div>
            </div>
            <QueueClient
              leads={orphanRows.map((l) => ({
                id: l.id,
                name: l.name,
                phone: l.phone,
                product: l.product,
                qty: l.qty,
                value: xemHet ? l.value : null, // chia data: chỉ tên + SĐT (28/09/2026)
                createdAt: l.createdAt.toISOString(),
                status: l.status,
                returning: Boolean(
                  (l.sourceMeta as Record<string, unknown> | null)?.returning,
                ),
                invalidPhone: !isValidVnPhone(l.phone),
                dupOf: orphanDupMap.get(l.id) ?? null,
                hoiThoaiId: hoiThoaiTheoLead.get(l.id) ?? null,
                mua: muaCua(l.phone),
              }))}
              telesales={telesales}
              currentUser={{ id: user.id, displayName: user.displayName }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
