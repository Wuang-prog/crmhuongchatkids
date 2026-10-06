"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, type User } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { canSeeWholesale, isWholesalePhone } from "@/lib/wholesale";
import { VAI_TRO_TAO_DON } from "./vai-tro";

// ════════════════════════════════════════════════════════════════════════════
// TẠO ĐƠN CHO KHÁCH MỚI (06/10/2026 — chủ: "Tab vận hành hãy cho tôi phần Tạo đơn hàng đối
// với khách hàng mới chưa từng mua hàng tại Hương Chất Kids").
//
// Bước 1 kiểm SĐT trong job (mọi hồ sơ cùng 9 số cuối):
//   · đã từng mua (đơn chưa huỷ/hoàn, hoặc đơn tái mua) → KHÔNG phải khách mới: chặn, đưa
//     link hồ sơ để lên đơn tái mua ở đó (giữ đúng lịch sử + người chăm);
//   · có hồ sơ chưa mua → dùng lại hồ sơ đó (không tạo trùng) nếu nó chưa thuộc người khác;
//   · chưa có → tạo hồ sơ mới, người tạo phụ trách, trạng thái "Chốt".
// Bước 2 mở thẳng form lên đơn Nhanh có sẵn ở trang khách (`/lead/<id>?lenDon=1`) — cùng
// danh mục SP, địa chỉ, hãng VC, nguồn đơn, kiểm quyền ở ship-actions.ts.
// Hồ sơ tạo ở đây mang `source_meta.tao_don_moi` + `nguoi_tao` — đội page (CSKH/Sale page)
// được lên đơn cho khách CHÍNH HỌ tạo dù khách chưa nhắn page (ship-actions.ts).
// ════════════════════════════════════════════════════════════════════════════

export type KetQuaKiem =
  | { loai: "moi"; phone: string }
  | { loai: "co_ho_so"; phone: string; leadId: number; ten: string; nguoiPhuTrach: string | null; cuaNguoiKhac: boolean }
  | { loai: "da_mua"; phone: string; leadId: number; ten: string; soDon: number; donCuoi: string | null }
  | { loai: "loi"; error: string };

type Dong = {
  id: number;
  name: string;
  assigned_to: number | null;
  resale_user_id: number | null;
  phu_trach: string | null;
  so_don: number;
  don_cuoi: string | null;
};

const laQuanLy = (vt: string | null) => vt === "admin" || vt === "project_admin" || vt === "ql";

async function kiemQuyen(user: User, projectId: number): Promise<string | null> {
  if (!(VAI_TRO_TAO_DON as readonly string[]).includes(user.role)) return null;
  return await getProjectRole(user, projectId);
}

async function docHoSo(projectId: number, phone: string): Promise<Dong[]> {
  const duoi = phone.replace(/\D/g, "").slice(-9);
  const r = await db.execute<Dong>(sql`
    select l.id, l.name, l.assigned_to, l.resale_user_id,
           coalesce(ur.display_name, ua.display_name) as phu_trach,
           ((select count(*) from shipping_orders s where s.lead_id = l.id and s.is_mock = false
               and s.status::text not in ('huy', 'tra_hang'))
            + (select count(*) from resale_orders r where r.lead_id = l.id))::int as so_don,
           greatest((select max(s.created_at) from shipping_orders s where s.lead_id = l.id and s.is_mock = false
                       and s.status::text not in ('huy', 'tra_hang')),
                    (select max(r.closed_at) from resale_orders r where r.lead_id = l.id)) as don_cuoi
    from leads l
    left join users ua on ua.id = l.assigned_to
    left join users ur on ur.id = l.resale_user_id
    where l.project_id = ${projectId}
      and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}
    order by l.created_at desc`);
  return r.rows;
}

export async function kiemTraSdt(projectId: number, rawPhone: string): Promise<KetQuaKiem> {
  const user = await requireUser();
  const vt = await kiemQuyen(user, projectId);
  if (!vt) return { loai: "loi", error: "Bạn không thuộc job này." };
  const phone = normalizePhone(rawPhone ?? "");
  if (!isValidPhone(phone)) return { loai: "loi", error: "Số điện thoại không hợp lệ." };
  if ((await isWholesalePhone(phone)) && !canSeeWholesale(user)) {
    return { loai: "loi", error: "Số này là khách sếp chăm riêng (khách sỉ) — không tạo đơn ở đây." };
  }
  const ds = await docHoSo(projectId, phone);
  const daMua = ds.filter((d) => Number(d.so_don) > 0);
  if (daMua.length > 0) {
    const cuoi = daMua.map((d) => d.don_cuoi).filter(Boolean).sort().at(-1) ?? null;
    return {
      loai: "da_mua",
      phone,
      leadId: daMua[0].id,
      ten: daMua[0].name,
      soDon: daMua.reduce((t, d) => t + Number(d.so_don), 0),
      donCuoi: cuoi ? new Date(cuoi).toISOString() : null,
    };
  }
  if (ds.length > 0) {
    const d = ds[0];
    const chu = d.resale_user_id ?? d.assigned_to;
    return {
      loai: "co_ho_so",
      phone,
      leadId: d.id,
      ten: d.name,
      nguoiPhuTrach: d.phu_trach,
      cuaNguoiKhac: chu != null && chu !== user.id && !laQuanLy(vt),
    };
  }
  return { loai: "moi", phone };
}

export type TaoKhachInput = {
  projectId: number;
  name: string;
  phone: string;
  address?: string;
  note?: string;
};

/** Tạo (hoặc nhận lại hồ sơ chưa mua) rồi trả leadId để mở form lên đơn. */
export async function taoKhachDeLenDon(input: TaoKhachInput): Promise<{ ok: true; leadId: number } | { ok: false; error: string }> {
  const user = await requireUser();
  const vt = await kiemQuyen(user, input.projectId);
  if (!vt) return { ok: false, error: "Bạn không thuộc job này." };
  const ten = input.name.trim();
  if (!ten) return { ok: false, error: "Nhập tên khách." };

  // Kiểm lại ở máy chủ — không tin bước 1 của trình duyệt.
  const kq = await kiemTraSdt(input.projectId, input.phone);
  if (kq.loai === "loi") return { ok: false, error: kq.error };
  if (kq.loai === "da_mua") {
    return { ok: false, error: `Khách đã từng mua ${kq.soDon} đơn — không phải khách mới. Mở hồ sơ khách để lên đơn tái mua.` };
  }
  const now = new Date();
  const laCham = user.role === "resale";

  if (kq.loai === "co_ho_so") {
    if (kq.cuaNguoiKhac) {
      return { ok: false, error: `Khách đang do ${kq.nguoiPhuTrach ?? "người khác"} phụ trách — nhờ họ hoặc QL lên đơn.` };
    }
    const cu = await db.query.leads.findFirst({ where: eq(leads.id, kq.leadId) });
    if (!cu) return { ok: false, error: "Không tìm thấy hồ sơ khách." };
    const nhanVe = cu.assignedTo == null && cu.resaleUserId == null && !laQuanLy(vt);
    await db
      .update(leads)
      .set({
        ...(cu.status !== "chot" && cu.status !== "len_don" ? { status: "chot" as const, closedAt: cu.closedAt ?? now } : {}),
        ...(nhanVe ? { assignedTo: user.id, assignedAt: now, ...(laCham ? { resaleUserId: user.id, resaleAssignedAt: now } : {}) } : {}),
        ...(input.address?.trim() && !cu.address ? { address: input.address.trim() } : {}),
        sourceMeta: { ...((cu.sourceMeta as Record<string, unknown> | null) ?? {}), tao_don_moi: true, nguoi_tao_don: user.id },
        updatedAt: now,
      })
      .where(eq(leads.id, cu.id));
    await db.insert(leadActivities).values({
      leadId: cu.id,
      userId: user.id,
      type: "doi_trang_thai",
      content: `Tạo đơn khách mới (chưa từng mua) — dùng lại hồ sơ có sẵn${nhanVe ? ", nhận về mình" : ""}${
        cu.status !== "chot" && cu.status !== "len_don" ? ` · "${cu.status}" → "chot"` : ""
      }${input.note?.trim() ? ` · ${input.note.trim()}` : ""}`,
    });
    revalidatePath(`/lead/${cu.id}`);
    return { ok: true, leadId: cu.id };
  }

  const [tao] = await db
    .insert(leads)
    .values({
      projectId: input.projectId,
      name: ten,
      phone: kq.phone,
      address: input.address?.trim() || null,
      note: input.note?.trim() || null,
      status: "chot",
      closedAt: now,
      wholesale: await isWholesalePhone(kq.phone),
      assignedTo: user.id,
      assignedAt: now,
      ...(laCham ? { resaleUserId: user.id, resaleAssignedAt: now } : {}),
      sourceMeta: {
        thu_cong: true,
        nguon: "tao_don",
        nguon_nhan: "Tạo đơn khách mới",
        tao_don_moi: true,
        nguoi_tao: user.id,
        nguoi_tao_don: user.id,
        nguoi_tao_ten: user.displayName,
      },
    })
    .returning({ id: leads.id });
  await db.insert(leadActivities).values({
    leadId: tao.id,
    userId: user.id,
    type: "tao",
    content: `Tạo đơn khách mới (chưa từng mua)${input.note?.trim() ? ` · ${input.note.trim()}` : ""}`,
  });
  revalidatePath("/leads");
  return { ok: true, leadId: tao.id };
}
