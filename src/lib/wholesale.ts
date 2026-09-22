import "server-only";
import { eq, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { leads, wholesaleCustomers, type User } from "@/db/schema";
import { normPhone } from "@/lib/nhanh-sync-utils";

/**
 * KHÁCH SỈ — sếp giữ riêng, telesale không được gọi.
 *
 * Nguyên tắc: danh sách gốc là bảng `wholesale_customers` (theo SĐT), còn `leads.wholesale`
 * chỉ là CỜ đã tính sẵn để mọi màn hình lọc bằng 1 điều kiện WHERE. Hai thứ này phải luôn
 * khớp nhau — mọi đường thêm/xoá SĐT đều đi qua các hàm trong file này, đừng update tay
 * `leads.wholesale` ở chỗ khác.
 */

/**
 * SĐT của lead sau khi bỏ ký tự lạ và đưa 84… về 0… — khớp đúng cách normPhone làm ở JS.
 * Dùng trong SQL để so lead cũ (lưu đủ kiểu định dạng: +84…, có khoảng trắng, có dấu
 * chấm) với danh sách đã chuẩn hoá. So thô sẽ sót đúng những số cần giấu.
 */
const normalizedPhoneSql = sql`
  case
    when regexp_replace(${leads.phone}, '\\D', '', 'g') like '84%'
      then '0' || substring(regexp_replace(${leads.phone}, '\\D', '', 'g') from 3)
    when regexp_replace(${leads.phone}, '\\D', '', 'g') like '0%'
      then regexp_replace(${leads.phone}, '\\D', '', 'g')
    else '0' || regexp_replace(${leads.phone}, '\\D', '', 'g')
  end`;

/** Danh sách SĐT thành mệnh đề IN (…) — drizzle không nhận mảng cho vế trái là biểu thức. */
function phoneInList(phones: string[]): SQL {
  return sql.join(
    phones.map((p) => sql`${p}`),
    sql`, `,
  );
}

/** Chỉ admin nhìn thấy khách sỉ. */
export function canSeeWholesale(user: Pick<User, "role">): boolean {
  return user.role === "admin";
}

/**
 * Ẩn bản ghi BẢNG CON (đơn tái mua, vận đơn…) thuộc lead khách sỉ.
 * Dùng khi query không FROM leads: `hideWholesaleCond` không áp được, mà bỏ qua thì tên
 * + SĐT khách sỉ lọt ra qua /sales, /reports/resale và CSV. Alias `wl` để không đụng
 * bảng `leads` mà drizzle tự join trong relational query.
 */
export function hideWholesaleByLeadCond(
  user: Pick<User, "role">,
  leadIdCol: AnyPgColumn,
): SQL | undefined {
  if (canSeeWholesale(user)) return undefined;
  return sql`not exists (select 1 from leads wl where wl.id = ${leadIdCol} and wl.wholesale = true)`;
}

/**
 * Chặn THAO TÁC (gọi, đổi trạng thái, chia, lên đơn…) của người không phải admin lên
 * lead khách sỉ. Lọc ở màn hình mới chỉ giấu khỏi mắt; biết id là vẫn gọi thẳng API
 * được, nên mọi route đụng vào 1 lead cụ thể phải hỏi thêm hàm này.
 */
export function blockedWholesale(
  user: Pick<User, "role">,
  lead: { wholesale?: boolean | null },
): boolean {
  return Boolean(lead.wholesale) && !canSeeWholesale(user);
}

/**
 * Điều kiện WHERE cần thêm vào MỌI truy vấn lead của màn hình thao tác.
 * Trả `undefined` với admin (thấy tất cả) để gọi kèm and(...) cho gọn.
 */
export function hideWholesaleCond(user: Pick<User, "role">): SQL | undefined {
  return canSeeWholesale(user) ? undefined : eq(leads.wholesale, false);
}

/** Chuẩn hoá + loại trùng danh sách SĐT người dùng dán vào (mỗi dòng/dấu phẩy 1 số). */
export function parsePhoneList(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => normPhone(s))
        .filter((p) => p.length >= 10 && p.length <= 11),
    ),
  ];
}

/**
 * Thêm SĐT vào danh sách khách sỉ + gắn cờ cho mọi lead trùng số (mọi project).
 * Idempotent: số đã có thì bỏ qua, không nhân bản.
 */
export async function addWholesalePhones(
  phones: string[],
  opts: { name?: string | null; note?: string | null; userId: number },
): Promise<{ added: number; leadsFlagged: number; skipped: number }> {
  if (phones.length === 0) return { added: 0, leadsFlagged: 0, skipped: 0 };

  let added = 0;
  let leadsFlagged = 0;

  await db.transaction(async (tx) => {
    const rows = await tx
      .insert(wholesaleCustomers)
      .values(
        phones.map((phone) => ({
          phone,
          name: opts.name ?? null,
          note: opts.note ?? null,
          createdBy: opts.userId,
        })),
      )
      .onConflictDoNothing({ target: wholesaleCustomers.phone })
      .returning({ phone: wholesaleCustomers.phone });
    added = rows.length;

    // Gắn cờ cho MỌI lead trùng số ở mọi project (kể cả lead đã đóng) — khách sỉ thì
    // toàn bộ lịch sử của họ cũng phải khuất mắt telesale.
    const flagged = await tx
      .update(leads)
      .set({ wholesale: true })
      .where(sql`${normalizedPhoneSql} in (${phoneInList(phones)})`)
      .returning({ id: leads.id });
    leadsFlagged = flagged.length;
  });

  return { added, leadsFlagged, skipped: phones.length - added };
}

/** Bỏ SĐT khỏi danh sách khách sỉ + gỡ cờ trên lead trùng số. */
export async function removeWholesalePhone(
  phone: string,
): Promise<{ removed: boolean; leadsUnflagged: number }> {
  const p = normPhone(phone);
  if (!p) return { removed: false, leadsUnflagged: 0 };

  let removed = false;
  let leadsUnflagged = 0;
  await db.transaction(async (tx) => {
    const del = await tx
      .delete(wholesaleCustomers)
      .where(eq(wholesaleCustomers.phone, p))
      .returning({ id: wholesaleCustomers.id });
    removed = del.length > 0;

    const rows = await tx
      .update(leads)
      .set({ wholesale: false })
      .where(sql`${normalizedPhoneSql} = ${p}`)
      .returning({ id: leads.id });
    leadsUnflagged = rows.length;
  });
  return { removed, leadsUnflagged };
}

/** Lead mới (webhook/import) có phải khách sỉ không — gọi trước khi insert. */
export async function isWholesalePhone(phone: string): Promise<boolean> {
  const p = normPhone(phone);
  if (!p) return false;
  const hit = await db.query.wholesaleCustomers.findFirst({
    where: eq(wholesaleCustomers.phone, p),
    columns: { id: true },
  });
  return Boolean(hit);
}

/** Lọc trước 1 loạt SĐT — cho import hàng loạt khỏi hỏi DB từng dòng. */
export async function wholesalePhoneSet(
  phones: string[],
): Promise<Set<string>> {
  const list = [...new Set(phones.map(normPhone).filter(Boolean))];
  if (list.length === 0) return new Set();
  const rows = await db
    .select({ phone: wholesaleCustomers.phone })
    .from(wholesaleCustomers)
    .where(inArray(wholesaleCustomers.phone, list));
  return new Set(rows.map((r) => r.phone));
}

/** Sửa tên gọi / ghi chú của một khách sỉ (không đụng SĐT hay cờ ẩn). */
export async function suaThongTinKhachSi(
  id: number,
  data: { name: string | null; note: string | null },
): Promise<boolean> {
  const r = await db
    .update(wholesaleCustomers)
    .set({ name: data.name, note: data.note })
    .where(eq(wholesaleCustomers.id, id))
    .returning({ id: wholesaleCustomers.id });
  return r.length > 0;
}
