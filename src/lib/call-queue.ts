import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  lte,
  or,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { leads, type User } from "@/db/schema";
import { getMemberProjectIds } from "@/lib/api";
import { getProjectsForUser } from "@/lib/scope";
import {
  andAll,
  buildLeadConditions,
  filtersToQueryString,
  type LeadFilters,
} from "@/lib/lead-filters";
import { hideWholesaleCond } from "@/lib/wholesale";
import { dieuKienLocCham, type LocCham } from "@/lib/loc-cham-soc";

/**
 * MỤC 18 + 20 — HÀNG GỌI TUẦN TỰ.
 *
 * Vấn đề: gọi xong 1 số, bấm quay lại thì về đầu danh sách → muốn gọi số kế tiếp phải
 * lướt xuống tận cuối. Nay trang chi tiết lead có "← Trước · 7/80 · Tiếp →".
 *
 * Để thứ tự ở trang chi tiết KHỚP TUYỆT ĐỐI với danh sách người dùng vừa bấm vào, cả 2
 * nơi phải dùng CHUNG hàm này (không chép logic sắp xếp ra 2 chỗ rồi lệch nhau).
 */

export const CALL_LISTS = ["my-need", "my-all", "my-care"] as const;
export type CallListKey = (typeof CALL_LISTS)[number];

/** Số ID tối đa nạp cho thanh Trước/Tiếp — đủ lớn cho mọi hàng gọi thực tế. */
const NAV_MAX = 2000;

export function isCallListKey(v: unknown): v is CallListKey {
  return typeof v === "string" && (CALL_LISTS as readonly string[]).includes(v);
}

/** Nhãn hiển thị của từng hàng gọi (để nút quay lại nói rõ đang ở danh sách nào). */
export const CALL_LIST_LABEL: Record<CallListKey, string> = {
  "my-need": "Cần gọi",
  "my-all": "Tất cả lead của tôi",
  "my-care": "Khách chăm sóc",
};

/** Project user được xem (admin: mọi project thấy được; còn lại: project là member). */
async function scopeProjectIds(user: User): Promise<number[]> {
  return user.role === "admin"
    ? (await getProjectsForUser(user)).map((p) => p.id)
    : getMemberProjectIds(user.id);
}

/**
 * MỐC "ĐANG GỌI" BỊ BỎ QUÊN — 24 giờ.
 *
 * Audit 04/08/2026 trên dữ liệu thật: 34 lead `dang_goi` tuổi trung bình ~10 ngày (max
 * 19) KHÔNG hiện ở bất cứ đâu — `dang_goi` không phải `moi` nên rớt khỏi tab "Cần gọi",
 * cũng không có mốc hẹn nên rớt khỏi nhánh `hen_lai`. Sale bấm "đang gọi" rồi khách
 * không nghe máy là lead rơi vào hố đen, không ai thấy lại nữa.
 *
 * Từ nay: `dang_goi` mà KHÔNG được đụng tới quá 24 giờ (updated_at — mọi ghi chú/đổi
 * trạng thái/chia đều chạm cột này) coi như CẦN GỌI LẠI và quay lại hàng gọi.
 */
export const STALE_CALL_HOURS = 24;
export const STALE_CALL_MS = STALE_CALL_HOURS * 3_600_000;

/** Mốc thời điểm: `dang_goi` cũ hơn mốc này là bị bỏ quên. */
export function staleCallCutoff(now: number | Date = Date.now()): Date {
  const t = typeof now === "number" ? now : now.getTime();
  return new Date(t - STALE_CALL_MS);
}

/**
 * Điều kiện SQL "CẦN GỌI" — mới HOẶC hẹn đã tới giờ HOẶC đang gọi bỏ quên >24h.
 *
 * CLAUDE.md: con số "cần gọi" ở MỌI nơi phải dùng CÙNG một mốc. Badge sidebar, card
 * dashboard và tab "Cần gọi" của /my đều phải đi qua đây (hoặc qua `orderNeedCall`, là
 * cùng một luật viết bằng JS) — mỗi chỗ tự dựng điều kiện là số lệch nhau cạnh nhau.
 */
export function needCallCond(now: Date = new Date()): SQL {
  return or(
    eq(leads.status, "moi"),
    and(
      eq(leads.status, "hen_lai"),
      isNotNull(leads.henLaiAt),
      lte(leads.henLaiAt, now),
    ),
    and(
      eq(leads.status, "dang_goi"),
      lte(leads.updatedAt, staleCallCutoff(now)),
    ),
  )!;
}

/**
 * Lọc + sắp xếp "Cần gọi" — GIỮ ĐÚNG luật của màn /my (bản JS của `needCallCond`):
 * lead mới HOẶC hẹn đã tới giờ HOẶC `dang_goi` bỏ quên >24h. Việc QUÁ HẠN (hẹn tới giờ,
 * đang gọi bỏ quên) lên trước theo mốc quá hạn, rồi tới lead mới cũ nhất.
 */
export function orderNeedCall<
  T extends {
    status: string;
    henLaiAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    starred?: boolean;
  },
>(rows: T[], now: number): T[] {
  const staleBefore = now - STALE_CALL_MS;
  // Mốc "đến hạn" của 1 lead: hẹn → giờ hẹn; đang gọi bỏ quên → lần chạm cuối (bỏ quên
  // lâu nhất lên trước); lead mới → now + createdAt để LUÔN xếp sau nhóm quá hạn.
  const key = (l: T) =>
    l.status === "hen_lai"
      ? l.henLaiAt!.getTime()
      : l.status === "dang_goi"
        ? l.updatedAt.getTime()
        : now + l.createdAt.getTime();
  return rows
    .filter(
      (l) =>
        l.status === "moi" ||
        (l.status === "hen_lai" && l.henLaiAt && l.henLaiAt.getTime() <= now) ||
        (l.status === "dang_goi" && l.updatedAt.getTime() <= staleBefore),
    )
    .sort((a, b) => {
      // Lead ƯU TIÊN (sao) luôn lên đầu, rồi tới thứ tự hẹn/mới như cũ.
      if (Boolean(a.starred) !== Boolean(b.starred)) return a.starred ? -1 : 1;
      return key(a) - key(b);
    });
}

/** Danh sách ID theo ĐÚNG thứ tự hiển thị của 1 hàng gọi. */
export async function getCallQueueIds(
  user: User,
  key: CallListKey,
  now = Date.now(),
  loc?: LocCham,
): Promise<number[]> {
  const memberIds = await scopeProjectIds(user);
  if (memberIds.length === 0) return [];

  if (key === "my-care") {
    /**
     * PHẢI KHỚP TỪNG ĐIỀU KIỆN với danh sách "Khách chăm sóc" ở /my (tab care):
     *
     * - KHÔNG lọc trạng thái nữa: từ 07/09/2026 danh sách đó nhận cả khách `moi` (QL
     *   giao tay, CSKH tự thêm). Giữ `chot/len_don` ở đây làm hai bên đếm khác nhau.
     * - Có `loc`: áp ĐÚNG bộ lọc đang xem (lib/loc-cham-soc.ts). Trước 24/09/2026 hàng
     *   này bỏ qua bộ lọc nên chị QL lọc ra 97 khách mà thanh vẫn chạy "1/644" và bấm
     *   Tiếp thì nhảy sang khách ngoài bộ lọc.
     */
    const rows = await db.query.leads.findMany({
      columns: { id: true },
      where: and(
        eq(leads.resaleUserId, user.id),
        inArray(leads.projectId, memberIds),
        // Khách sỉ không nằm trong hàng gọi — nếu lọt vào, "Tiếp" nhảy tới lead bị
        // canViewLead chặn → redirect về trang chủ, mất chỗ. Khớp bộ lọc ở /my.
        hideWholesaleCond(user),
        ...(loc ? dieuKienLocCham(loc) : []),
      ),
      orderBy: desc(leads.closedAt),
      limit: NAV_MAX, // resale có thể giữ hàng nghìn khách — phủ hết cho nút Trước/Tiếp
    });
    return rows.map((r) => r.id);
  }

  const rows = await db.query.leads.findMany({
    columns: {
      id: true,
      status: true,
      henLaiAt: true,
      createdAt: true,
      // updatedAt: mốc "lần chạm cuối" — orderNeedCall cần để bắt `dang_goi` bỏ quên.
      updatedAt: true,
      starred: true,
    },
    where: and(
      eq(leads.assignedTo, user.id),
      inArray(leads.projectId, memberIds),
      hideWholesaleCond(user),
    ),
    // Lead ưu tiên (sao) lên đầu — khớp thứ tự hiển thị ở /my (tab Tất cả).
    orderBy: [desc(leads.starred), desc(leads.updatedAt)],
    limit: 500,
  });
  if (key === "my-all") return rows.map((r) => r.id);
  return orderNeedCall(rows, now).map((r) => r.id);
}

export type CallNav = {
  key: CallListKey | "leads";
  label: string;
  index: number; // 1-based, để hiện "7/80"
  total: number;
  prevId: number | null;
  nextId: number | null;
  /** Query string bộ lọc (danh sách lead) — mang theo để prev/next giữ đúng danh sách. */
  qs?: string;
};

/**
 * Thanh Trước/Tiếp cho màn DANH SÁCH LEAD (/leads). Dựng lại đúng danh sách QL/admin
 * đang xem bằng CHÍNH buildLeadConditions + orderBy của trang đó — để "Tiếp" ra đúng
 * lead kế trong danh sách đã lọc/sắp xếp, không lệch. Không phụ thuộc role sale như 3
 * hàng gọi ở /my.
 */
export async function getLeadListNav(
  user: User,
  projectId: number,
  filters: LeadFilters,
  leadId: number,
): Promise<CallNav | null> {
  // Chỉ admin/ql mới có màn /leads. Sale/resale tự thêm ?from=leads vào URL sẽ thấy
  // "7/1.234" (tổng lead cả job) + Trước/Tiếp trỏ sang lead người khác — rò số liệu
  // ngoài phạm vi. Trả null để họ dùng đúng hàng gọi của mình (my-need/my-all/my-care).
  if (user.role !== "admin" && user.role !== "ql") return null;
  const conds = buildLeadConditions(projectId, filters, user);
  const orderBy =
    filters.sort === "oldest"
      ? asc(leads.createdAt)
      : filters.sort === "value"
        ? desc(leads.value)
        : desc(leads.createdAt);
  const rows = await db.query.leads.findMany({
    columns: { id: true },
    where: andAll(conds),
    orderBy,
    limit: NAV_MAX,
  });
  const ids = rows.map((r) => r.id);
  const i = ids.indexOf(leadId);
  if (i === -1) return null;
  return {
    key: "leads",
    label: "Danh sách lead",
    index: i + 1,
    total: ids.length,
    prevId: i > 0 ? ids[i - 1] : null,
    nextId: i < ids.length - 1 ? ids[i + 1] : null,
    qs: filtersToQueryString(filters),
  };
}

/** Vị trí + lead trước/kế của 1 lead trong hàng gọi. null nếu lead không còn trong hàng. */
export async function getCallNav(
  user: User,
  key: CallListKey,
  leadId: number,
  /** Bộ lọc màn "Khách chăm sóc" đang áp (chỉ dùng cho hàng my-care). */
  cham?: { loc: LocCham; qs: string },
): Promise<CallNav | null> {
  const ids = await getCallQueueIds(
    user,
    key,
    Date.now(),
    key === "my-care" ? cham?.loc : undefined,
  );
  const i = ids.indexOf(leadId);
  if (i === -1) return null;
  return {
    key,
    label: CALL_LIST_LABEL[key],
    index: i + 1,
    total: ids.length,
    prevId: i > 0 ? ids[i - 1] : null,
    nextId: i < ids.length - 1 ? ids[i + 1] : null,
    // Mang bộ lọc sang lead kế + nút quay lại danh sách → vẫn đúng tập đang xem.
    qs: key === "my-care" && cham?.qs ? cham.qs : undefined,
  };
}
