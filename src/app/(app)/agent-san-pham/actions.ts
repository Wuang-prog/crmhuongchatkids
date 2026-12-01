"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { adminAudit } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { luuAgent, xepHangAgent } from "@/lib/ai/agent-san-pham";

type KetQua = { ok: true; tinNhan?: string } | { ok: false; loi: string };
const DUONG = "/agent-san-pham";

/** Chạy agent cho các sản phẩm đã chọn — tốn tiền API nên CHỈ admin (như Kịch bản sale AI). */
export async function chayAgent(projectId: number, khoIds: number[], chiBanKem = false): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được chạy agent." };
  const ids = [...new Set((Array.isArray(khoIds) ? khoIds : []).map(Number).filter(Number.isInteger))].slice(0, 40);
  const r = await xepHangAgent(projectId, ids, u.id, chiBanKem === true);
  if (!r.ok) return r;
  await db.insert(adminAudit).values({ actorUserId: u.id, action: "chay_agent_san_pham", targetType: "project", targetId: projectId, detail: { khoIds: ids, chiBanKem: chiBanKem === true } });
  revalidatePath(DUONG);
  return { ok: true, tinNhan: `Đã xếp ${r.so} sản phẩm. Agent chạy nền, mỗi sản phẩm khoảng 1–2 phút; trang tự cập nhật.` };
}

/** Sửa / duyệt / ẩn kịch bản: admin, QL, quản trị job (như Kịch bản sale AI). */
export async function luuKichBanAgent(projectId: number, id: number, kichBan: string, trangThai: string): Promise<KetQua> {
  const u = await requireUser();
  const vt = await getProjectRole(u, projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") return { ok: false, loi: "Chỉ admin / quản lý job duyệt được." };
  if (trangThai !== "nhap" && trangThai !== "da_duyet" && trangThai !== "an") return { ok: false, loi: "Trạng thái không hợp lệ." };
  const loi = await luuAgent(projectId, id, String(kichBan ?? ""), trangThai, u.id);
  if (loi) return { ok: false, loi };
  revalidatePath(DUONG);
  return { ok: true, tinNhan: trangThai === "da_duyet" ? "Đã duyệt — SIMI bắt đầu dùng kịch bản này." : "Đã lưu." };
}
