"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { baoBuocTiep, baoNguoiGui, timDon, vaoDuocJob, type DonTim } from "@/lib/hoan-tien";
import {
  buocDuyet,
  duocDuyet,
  duocHuy,
  TRANG_THAI_HT,
  trangThaiDau,
  VAI_TRO_GUI_HT,
  type TrangThaiHt,
} from "@/lib/hoan-tien-thuan";

// Server action HOÀN TIỀN (10/10/2026) — xem lib/hoan-tien.ts.

type KQ = { ok: true } | { ok: false; error: string };

export async function timDonAction(projectId: number, ma: string): Promise<DonTim | null> {
  const user = await requireUser();
  if (!(await vaoDuocJob(user, projectId))) return null;
  return timDon(projectId, ma);
}

export async function guiYeuCau(input: {
  projectId: number;
  maDon: string;
  noiDung: string;
  sanPham: { ten: string; ma: string | null; sl: number }[];
  tongTien: number;
  lyDo: string;
}): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!(VAI_TRO_GUI_HT as readonly string[]).includes(user.role)) return { ok: false, error: "Vai trò của bạn không gửi yêu cầu hoàn tiền." };
  if (!(await vaoDuocJob(user, input.projectId))) return { ok: false, error: "Bạn không thuộc job này." };
  const maDon = input.maDon.trim().replace(/^#/, "").slice(0, 60);
  const noiDung = input.noiDung.trim().slice(0, 2000);
  const lyDo = input.lyDo.trim().slice(0, 1000);
  const tong = Math.round(Number(input.tongTien));
  if (!maDon) return { ok: false, error: "Nhập STT / mã đơn hàng." };
  if (!noiDung) return { ok: false, error: "Nhập nội dung." };
  if (!lyDo) return { ok: false, error: "Nhập lý do hoàn." };
  if (!Number.isFinite(tong) || tong <= 0) return { ok: false, error: "Tổng tiền hoàn phải lớn hơn 0." };
  const sp = (input.sanPham ?? [])
    .map((x) => ({ ten: String(x.ten ?? "").trim().slice(0, 200), ma: x.ma ? String(x.ma).slice(0, 60) : null, sl: Math.floor(Number(x.sl)) }))
    .filter((x) => x.ten && x.sl > 0)
    .slice(0, 50);
  const coHang = sp.length > 0;
  const don = await timDon(input.projectId, maDon);
  const tt = trangThaiDau(coHang);

  const r = await db.execute<{ id: number }>(sql`
    insert into hoan_tien (project_id, ma_don, shipping_order_id, lead_id, khach_ten, khach_sdt, noi_dung, san_pham,
                           co_hang_hoan, tong_tien, ly_do, trang_thai, tao_boi)
    values (${input.projectId}, ${maDon}, ${don?.id ?? null}, ${don?.leadId ?? null}, ${don?.khachTen ?? null}, ${don?.sdt ?? null},
            ${noiDung}, ${JSON.stringify(sp)}::jsonb, ${coHang}, ${tong}, ${lyDo}, ${tt}, ${user.id})
    returning id`);
  const id = Number(r.rows[0].id);
  if (don) {
    await db.insert(leadActivities).values({
      leadId: don.leadId,
      userId: user.id,
      type: "note",
      content: `Yêu cầu HOÀN TIỀN #${id} · đơn ${maDon} · ${tong.toLocaleString("vi-VN")}₫${coHang ? ` · hoàn hàng: ${sp.map((x) => `${x.ten} ×${x.sl}`).join(", ")}` : " · chỉ hoàn tiền"} · lý do: ${lyDo}`,
    });
  }
  void baoBuocTiep(input.projectId, id, tt, tong);
  revalidatePath("/hoan-tien");
  return { ok: true, id };
}

async function docYeuCau(id: number) {
  return (
    await db.execute<{
      id: number;
      project_id: number;
      trang_thai: TrangThaiHt;
      tao_boi: number;
      kho_luc: string | null;
      ke_toan_luc: string | null;
      tong_tien: string;
      lead_id: number | null;
      ma_don: string;
    }>(sql`select id, project_id, trang_thai, tao_boi, kho_luc, ke_toan_luc, tong_tien, lead_id, ma_don from hoan_tien where id = ${id}`)
  ).rows[0];
}

const COT_BUOC: Record<"kho" | "ke_toan" | "admin", [string, string, string]> = {
  kho: ["kho_boi", "kho_luc", "kho_ghi_chu"],
  ke_toan: ["ke_toan_boi", "ke_toan_luc", "ke_toan_ghi_chu"],
  admin: ["chi_boi", "chi_luc", "chi_ghi_chu"],
};

/** Duyệt bước hiện tại (kho nhận hàng / kế toán xác nhận / admin đã chi trả). */
export async function duyetYeuCau(id: number, ghiChu?: string): Promise<KQ> {
  const user = await requireUser();
  const y = await docYeuCau(id);
  if (!y || !(await vaoDuocJob(user, Number(y.project_id)))) return { ok: false, error: "Không tìm thấy yêu cầu." };
  const b = buocDuyet(y.trang_thai);
  if (!b || !duocDuyet(user.role, y.trang_thai)) return { ok: false, error: "Bạn không duyệt được bước này." };
  const [boi, luc, gc] = COT_BUOC[b.vaiTro];
  const n = await db.execute(sql`
    update hoan_tien set trang_thai = ${b.sau}, ${sql.raw(boi)} = ${user.id}, ${sql.raw(luc)} = now(),
      ${sql.raw(gc)} = ${ghiChu?.trim().slice(0, 500) || null}
    where id = ${id} and trang_thai = ${y.trang_thai}`);
  if (!n.rowCount) return { ok: false, error: "Yêu cầu vừa được người khác xử lý — tải lại trang." };
  const tien = Number(y.tong_tien);
  if (b.sau === "da_chi_tra") {
    void baoNguoiGui(Number(y.tao_boi), id, `Hoàn tiền #${id} đã chi trả`, `Đơn ${y.ma_don} · ${tien.toLocaleString("vi-VN")}₫ đã được chi trả.`);
    if (y.lead_id) {
      await db.insert(leadActivities).values({
        leadId: Number(y.lead_id),
        userId: user.id,
        type: "note",
        content: `HOÀN TIỀN #${id} đã chi trả ${tien.toLocaleString("vi-VN")}₫ (đơn ${y.ma_don}).`,
      });
    }
  } else void baoBuocTiep(Number(y.project_id), id, b.sau, tien);
  revalidatePath("/hoan-tien");
  return { ok: true };
}

export async function tuChoiYeuCau(id: number, lyDo: string): Promise<KQ> {
  const user = await requireUser();
  const y = await docYeuCau(id);
  if (!y || !(await vaoDuocJob(user, Number(y.project_id)))) return { ok: false, error: "Không tìm thấy yêu cầu." };
  if (!duocDuyet(user.role, y.trang_thai)) return { ok: false, error: "Bạn không xử lý được bước này." };
  const ly = lyDo.trim().slice(0, 500);
  if (!ly) return { ok: false, error: "Nhập lý do từ chối." };
  const n = await db.execute(sql`
    update hoan_tien set trang_thai = 'tu_choi', tu_choi_boi = ${user.id}, tu_choi_luc = now(),
      tu_choi_buoc = ${y.trang_thai}, tu_choi_ly_do = ${ly}
    where id = ${id} and trang_thai = ${y.trang_thai}`);
  if (!n.rowCount) return { ok: false, error: "Yêu cầu vừa được người khác xử lý — tải lại trang." };
  void baoNguoiGui(Number(y.tao_boi), id, `Hoàn tiền #${id} bị từ chối`, `Bước ${TRANG_THAI_HT[y.trang_thai].nhan.toLowerCase()}: ${ly}`);
  revalidatePath("/hoan-tien");
  return { ok: true };
}

export async function huyYeuCau(id: number): Promise<KQ> {
  const user = await requireUser();
  const y = await docYeuCau(id);
  if (!y) return { ok: false, error: "Không tìm thấy yêu cầu." };
  if (
    !duocHuy(
      { trangThai: y.trang_thai, taoBoi: Number(y.tao_boi), khoLuc: y.kho_luc, keToanLuc: y.ke_toan_luc },
      user.id,
    )
  )
    return { ok: false, error: "Chỉ người gửi huỷ được khi chưa ai duyệt." };
  await db.execute(sql`update hoan_tien set trang_thai = 'huy' where id = ${id}`);
  revalidatePath("/hoan-tien");
  return { ok: true };
}

/** Admin đưa "Đã chi trả" về "Chờ chi trả" (bấm nhầm). */
export async function veChoChiTra(id: number): Promise<KQ> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, error: "Chỉ admin." };
  const n = await db.execute(sql`
    update hoan_tien set trang_thai = 'cho_chi_tra', chi_boi = null, chi_luc = null, chi_ghi_chu = null
    where id = ${id} and trang_thai = 'da_chi_tra'`);
  if (!n.rowCount) return { ok: false, error: "Yêu cầu không ở trạng thái đã chi trả." };
  revalidatePath("/hoan-tien");
  return { ok: true };
}
