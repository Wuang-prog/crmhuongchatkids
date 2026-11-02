"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, nhanhProducts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser } from "@/lib/scope";
import { cuaHangCuaJob, jobCungCuaHang } from "@/lib/kho";
import { layMocKho, resetKho, themNhapLo, themNhapTay, xoaNhapTay } from "@/lib/kho-crm";
import { ghiGiaVonSua } from "@/lib/gia-von";
import { LY_DO_NHAP_TAY, type LyDoNhapTay } from "@/lib/kho-ly-do";
import { ghiNhanHoan } from "@/lib/kho-hoan";
import { ghiMoThung } from "@/lib/kho-mo-thung";

// ════════════════════════════════════════════════════════════════════════════
// SỔ TỒN KHO CRM (19/10/2026, lib/kho-crm.ts). Reset về 0: CHỈ admin. Nhập kho tay: admin / QL /
// kho. Xoá dòng nhập tay: admin. Không ghi gì sang Nhanh. Mọi thao tác ghi admin_audit.
// ════════════════════════════════════════════════════════════════════════════

type KetQua = { ok: true } | { ok: false; loi: string };

async function quyen(projectId: number, vaiTro: string[]) {
  const u = await requireUser();
  if (!vaiTro.includes(u.role)) return null;
  const ds = await getProjectsForUser(u);
  if (!ds.some((p) => p.id === Number(projectId))) return null;
  const ch = await cuaHangCuaJob(Number(projectId));
  return ch ? { u, ch } : null;
}

export async function resetTonKho(projectId: number): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được reset tồn kho." };
  const jobIds = await jobCungCuaHang(q.ch.khoa);
  const truoc = await layMocKho(q.ch.khoa);
  await resetKho(q.ch.khoa, jobIds, q.u.id);
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "reset_ton_kho",
    targetType: "project",
    targetId: Number(projectId),
    detail: { cuaHang: q.ch.khoa || "chung", jobIds, mocCu: truoc?.mocLuc ?? null },
  });
  revalidatePath("/kho");
  return { ok: true };
}

export async function nhapKhoTay(input: { projectId: number; nhanhId: number; sl: number; ghiChu: string }): Promise<KetQua> {
  const q = await quyen(input.projectId, ["admin", "ql", "kho"]);
  if (!q) return { ok: false, loi: "Bạn không có quyền nhập kho job này." };
  if (!(await layMocKho(q.ch.khoa))) return { ok: false, loi: "Cửa hàng chưa reset tồn kho — admin bấm “Reset tồn về 0” trước." };
  const sl = Math.trunc(Number(input.sl));
  if (!Number.isFinite(sl) || sl === 0 || Math.abs(sl) > 100_000) return { ok: false, loi: "Số lượng không hợp lệ." };
  if (sl < 0 && q.u.role !== "admin") return { ok: false, loi: "Chỉ admin được điều chỉnh giảm." };
  const sp = await db.query.nhanhProducts.findFirst({
    where: and(eq(nhanhProducts.businessId, q.ch.khoa), eq(nhanhProducts.nhanhId, Number(input.nhanhId))),
    columns: { name: true },
  });
  if (!sp) return { ok: false, loi: "Không thấy sản phẩm trong danh mục cửa hàng." };
  const ghiChu = (input.ghiChu ?? "").trim().slice(0, 300);
  await themNhapTay(q.ch.khoa, Number(input.nhanhId), sl, ghiChu, q.u.id);
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "nhap_kho_tay",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: { cuaHang: q.ch.khoa || "chung", nhanhId: Number(input.nhanhId), ten: sp.name, sl, ghiChu },
  });
  revalidatePath("/kho");
  return { ok: true };
}

/**
 * PHIẾU NHẬP TAY NHIỀU DÒNG (02/11/2026 — chủ: "thêm cho tôi phần nhập tay"). Admin / QL / kho; lý do xuất
 * (số âm) chỉ admin. Tối đa 100 dòng, mã trùng gộp lại. Ghi 1 lô kho_nhap loai 'tay' (nguon_id tay:<lô>:<i>) trong
 * một câu lệnh — xoá từng dòng được như nhập tay cũ. Không ghi sang Nhanh. admin_audit ghi cả phiếu.
 */
export async function nhapKhoTayPhieu(input: {
  projectId: number;
  lyDo: LyDoNhapTay;
  ghiChu: string;
  dong: { nhanhId: number; sl: number }[];
}): Promise<{ ok: true; soDong: number; tong: number } | { ok: false; loi: string }> {
  const q = await quyen(input.projectId, ["admin", "ql", "kho"]);
  if (!q) return { ok: false, loi: "Bạn không có quyền nhập kho job này." };
  if (!(await layMocKho(q.ch.khoa))) return { ok: false, loi: "Cửa hàng chưa reset tồn kho — admin bấm “Reset tồn về 0” trước." };
  if (!Object.hasOwn(LY_DO_NHAP_TAY, input.lyDo)) return { ok: false, loi: "Chọn lý do." };
  const ld = LY_DO_NHAP_TAY[input.lyDo];
  if (ld.am && q.u.role !== "admin") return { ok: false, loi: "Chỉ admin được xuất / giảm tồn." };
  const gop = new Map<number, number>();
  for (const d of input.dong ?? []) {
    const pid = Math.trunc(Number(d.nhanhId));
    const sl = Math.trunc(Number(d.sl));
    if (!pid || !Number.isFinite(sl) || sl <= 0 || sl > 100_000) return { ok: false, loi: "Số lượng mỗi dòng phải từ 1 đến 100.000." };
    gop.set(pid, (gop.get(pid) ?? 0) + sl);
  }
  if (!gop.size) return { ok: false, loi: "Thêm ít nhất 1 sản phẩm." };
  if (gop.size > 100) return { ok: false, loi: "Tối đa 100 sản phẩm mỗi phiếu." };
  const ds = await db.query.nhanhProducts.findMany({
    where: and(eq(nhanhProducts.businessId, q.ch.khoa), inArray(nhanhProducts.nhanhId, [...gop.keys()])),
    columns: { nhanhId: true, name: true, code: true },
  });
  if (ds.length !== gop.size) return { ok: false, loi: "Có sản phẩm không thuộc danh mục cửa hàng — tải lại trang rồi thử lại." };
  const gc = (input.ghiChu ?? "").trim().slice(0, 250);
  const nhan = `${ld.ten}${gc ? ` — ${gc}` : ""}`;
  const dau = ld.am ? -1 : 1;
  const lo = crypto.randomUUID();
  const ghi = await themNhapLo(
    q.ch.khoa,
    [...gop].map(([pid, sl]) => ({ pid, sl: dau * sl, ghiChu: nhan })),
    q.u.id,
    lo,
    "tay",
  );
  const tong = [...gop.values()].reduce((t, x) => t + x, 0) * dau;
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "nhap_kho_tay_phieu",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: {
      cuaHang: q.ch.khoa || "chung",
      lo,
      lyDo: input.lyDo,
      ghiChu: gc,
      dong: ds.map((s) => ({ nhanhId: s.nhanhId, ma: s.code, ten: s.name, sl: dau * (gop.get(s.nhanhId) ?? 0) })),
    },
  });
  revalidatePath("/kho");
  return { ok: true, soDong: ghi, tong };
}

export async function xoaNhapKhoTay(projectId: number, id: number): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được xoá dòng nhập kho." };
  if (!(await xoaNhapTay(q.ch.khoa, Number(id)))) return { ok: false, loi: "Không thấy dòng nhập tay." };
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "xoa_nhap_kho_tay",
    targetType: "project",
    targetId: Number(projectId),
    detail: { cuaHang: q.ch.khoa || "chung", id: Number(id) },
  });
  revalidatePath("/kho");
  return { ok: true };
}

/**
 * SỬA GIÁ VỐN (30/10/2026 — chủ: "cho phép tk admin điều chỉnh giá vốn; chỉ admin được thấy"). CHỈ admin.
 * `giaVon` null = bỏ giá sửa tay, quay về giá vốn Nhanh. Không ghi gì sang Nhanh. Ghi admin_audit giá cũ → mới.
 */
export async function suaGiaVon(input: { projectId: number; nhanhId: number; giaVon: number | null }): Promise<KetQua> {
  const q = await quyen(input.projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được sửa giá vốn." };
  const nhanhId = Math.trunc(Number(input.nhanhId));
  const sp = await db.query.nhanhProducts.findFirst({
    where: and(eq(nhanhProducts.businessId, q.ch.khoa), eq(nhanhProducts.nhanhId, nhanhId)),
    columns: { name: true, code: true },
  });
  if (!sp) return { ok: false, loi: "Không thấy sản phẩm trong cửa hàng của job này." };
  let giaVon: number | null = null;
  if (input.giaVon != null) {
    giaVon = Math.round(Number(input.giaVon));
    if (!Number.isFinite(giaVon) || giaVon < 0 || giaVon > 1_000_000_000) return { ok: false, loi: "Giá vốn phải từ 0 đến 1 tỷ đồng." };
  }
  const cu = await ghiGiaVonSua(q.ch.khoa, nhanhId, giaVon, q.u.id);
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "sua_gia_von",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: { cuaHang: q.ch.khoa || "chung", nhanhId, ma: sp.code, ten: sp.name, cu, moi: giaVon },
  });
  revalidatePath("/kho");
  return { ok: true };
}

/**
 * NHẬN HÀNG HOÀN (02/11/2026 — chủ duyệt: hàng hoàn về phải được kho xác nhận mới cộng tồn). Admin / QL / kho.
 * Từng sản phẩm: nhập lại kho (cộng tồn) / lỗi (không cộng) — thiếu = phần còn lại. lib/kho-hoan.ts.
 */
export async function nhanHangHoan(input: {
  projectId: number;
  nguon: "don" | "san";
  donId: number;
  dong: { pid: number; nhap: number; loi: number }[];
  ghiChu: string;
}): Promise<{ ok: true; tongNhap: number; tongLoi: number; tongThieu: number } | { ok: false; loi: string }> {
  const q = await quyen(input.projectId, ["admin", "ql", "kho"]);
  if (!q) return { ok: false, loi: "Bạn không có quyền nhận hàng hoàn của job này." };
  if (!(await layMocKho(q.ch.khoa))) return { ok: false, loi: "Cửa hàng chưa reset tồn kho." };
  const nguon = input.nguon === "san" ? "san" : "don";
  const r = await ghiNhanHoan(q.ch.khoa, nguon, Math.trunc(Number(input.donId)), Array.isArray(input.dong) ? input.dong.slice(0, 200) : [], String(input.ghiChu ?? ""), q.u.id);
  if (!r.ok) return r;
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "nhan_hang_hoan",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: { cuaHang: q.ch.khoa || "chung", nguon, donId: Number(input.donId), nhap: r.tongNhap, loi: r.tongLoi, thieu: r.tongThieu },
  });
  revalidatePath("/kho");
  return r;
}

/**
 * MỞ THÙNG BÁN GÓI LẺ (02/11/2026): −n thùng, +n × số gói (lib/kho-mo-thung.ts). Admin / QL / kho. Cặp chưa cài số
 * gói / thùng thì người mở nhập; đổi số đã cài chỉ admin. Ghi admin_audit.
 */
export async function moThung(input: { projectId: number; thungId: number; soThung: number; soGoi: number | null; ghiChu: string }): Promise<
  { ok: true; tongGoi: number; goiMa: string } | { ok: false; loi: string }
> {
  const q = await quyen(input.projectId, ["admin", "ql", "kho"]);
  if (!q) return { ok: false, loi: "Bạn không có quyền mở thùng ở job này." };
  if (!(await layMocKho(q.ch.khoa))) return { ok: false, loi: "Cửa hàng chưa reset tồn kho." };
  const soGoi = input.soGoi == null || String(input.soGoi) === "" ? null : Number(input.soGoi);
  const r = await ghiMoThung(q.ch.khoa, Math.trunc(Number(input.thungId)), Number(input.soThung), soGoi, q.u.role === "admin", String(input.ghiChu ?? ""), q.u.id);
  if (!r.ok) return r;
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "mo_thung",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: { cuaHang: q.ch.khoa || "chung", thung: r.cap.thungMa, goi: r.cap.goiMa, soThung: Number(input.soThung), soGoi: r.soGoi, tongGoi: r.tongGoi },
  });
  revalidatePath("/kho");
  return { ok: true, tongGoi: r.tongGoi, goiMa: r.cap.goiMa };
}
