"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { normPhone } from "@/lib/nhanh-sync-utils";
import { isValidVnPhone } from "@/lib/lead-quality";
import { deleteLeads } from "@/app/(app)/leads/delete-actions";
import { coDauVetTien } from "@/lib/khach-an-db";
import { tenKhachWeb, type DonWeb } from "@/lib/web-ket-noi";
import { docGhiChuDonWeb, docLienHe, laKqLienHe, nhanLienHe, themLanLienHe, tinhTongDonWeb } from "@/lib/don-web-thuan";

// ════════════════════════════════════════════════════════════════════════════
// ADMIN SỬA / XÓA ĐƠN WEBSITE (15/10/2026 — chủ: "cho admin quyền sửa và xóa đơn trong phần đơn
// website"). Cùng luật với sửa/xóa khách (khach-hang/[id]/sua-xoa-actions.ts): CHỈ admin, mỗi lần
// đổi ghi nhật ký khách + admin_audit (trước/sau).
//
// SỬA: tên, SĐT, địa chỉ, sản phẩm (tên/SL/giá), giảm, ship, thanh toán, mã giảm, hạng, quà →
//   tổng tính lại = Σ giá×SL − giảm + ship; lưu `source_meta.web_don` + `web_tong`, đồng bộ
//   name/phone/address/product/qty/value của hồ sơ. KHÔNG đụng đơn Nhanh.
// XÓA: hồ sơ CHƯA có dấu vết tiền → xóa hẳn (mỗi đơn web là một hồ sơ riêng); ĐÃ có đơn/tiền →
//   chỉ gỡ khỏi tab (`source_meta.web_xoa`), khách + đơn Nhanh + doanh thu giữ nguyên.
// ════════════════════════════════════════════════════════════════════════════

type KetQua = { ok: true; daXoaHan?: boolean } | { ok: false; loi: string };

async function chiAdmin() {
  const u = await requireUser();
  return u.role === "admin" ? u : null;
}

async function layDonWeb(leadId: number) {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, Number(leadId)) });
  const meta = (lead?.sourceMeta ?? {}) as Record<string, unknown>;
  if (!lead || meta.tu_web !== true) return null;
  let don = (meta.web_don as DonWeb | undefined) ?? null;
  if (!don) {
    const [gc] = await db
      .select({ c: leadActivities.content })
      .from(leadActivities)
      .where(and(eq(leadActivities.leadId, lead.id), eq(leadActivities.type, "note"), sql`${leadActivities.content} like '🌐%'`))
      .orderBy(leadActivities.createdAt)
      .limit(1);
    don = docGhiChuDonWeb(gc?.c ?? "", {
      ma: String(meta.web_ma ?? ""),
      loai: String(meta.web_loai ?? "quick"),
      luc: String(meta.web_luc ?? lead.createdAt.toISOString()),
      ten: lead.name,
      sdt: lead.phone,
      diaChi: lead.address ?? "",
    });
  }
  return { lead, meta, don };
}

const chuoi = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n) : 0;
};

export type SuaDonWebInput = Pick<DonWeb, "ten" | "sdt" | "diaChi" | "sanPham" | "giam" | "phiShip" | "thanhToan" | "maGiam" | "hang" | "qua">;

export async function suaDonWeb(leadId: number, input: SuaDonWebInput): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được sửa đơn website." };
  const g = await layDonWeb(leadId);
  if (!g) return { ok: false, loi: "Không thấy đơn website." };
  const { lead, meta, don: truoc } = g;

  const ten = chuoi(input.ten, 120);
  if (!ten) return { ok: false, loi: "Tên khách không được để trống." };
  const sdt = normPhone(input.sdt);
  if (!isValidVnPhone(sdt)) return { ok: false, loi: "Số điện thoại không hợp lệ (10 số, đầu 0)." };
  const sanPham = (Array.isArray(input.sanPham) ? input.sanPham : [])
    .map((x) => ({ ten: chuoi(x?.ten, 200), sl: Math.max(1, so(x?.sl)), gia: so(x?.gia) }))
    .filter((x) => x.ten)
    .slice(0, 50);
  const giam = so(input.giam);
  const phiShip = so(input.phiShip);
  const { tamTinh, tong } = tinhTongDonWeb({ sanPham, giam, phiShip });
  const sau: DonWeb = {
    ...truoc,
    ten,
    sdt,
    diaChi: chuoi(input.diaChi, 500),
    sanPham,
    tamTinh,
    giam,
    phiShip,
    tong,
    thanhToan: chuoi(input.thanhToan, 60),
    maGiam: chuoi(input.maGiam, 60),
    hang: chuoi(input.hang, 60),
    qua: chuoi(input.qua, 300),
  };

  const doi: string[] = [];
  if (ten !== truoc.ten) doi.push(`Tên: ${truoc.ten} → ${ten}`);
  if (sdt !== lead.phone) doi.push(`SĐT: ${lead.phone} → ${sdt}`);
  if (sau.diaChi !== (truoc.diaChi ?? "")) doi.push(`Địa chỉ → ${sau.diaChi || "(trống)"}`);
  const tomSp = (d: DonWeb) => d.sanPham.map((x) => `${x.ten} × ${x.sl} (${x.gia.toLocaleString("vi-VN")}đ)`).join("; ");
  if (tomSp(sau) !== tomSp(truoc)) doi.push(`Sản phẩm: ${tomSp(sau) || "(trống)"}`);
  if (giam !== truoc.giam) doi.push(`Giảm: ${truoc.giam.toLocaleString("vi-VN")}đ → ${giam.toLocaleString("vi-VN")}đ`);
  if (phiShip !== truoc.phiShip) doi.push(`Ship: ${truoc.phiShip.toLocaleString("vi-VN")}đ → ${phiShip.toLocaleString("vi-VN")}đ`);
  for (const [k, n] of [["thanhToan", "Thanh toán"], ["maGiam", "Mã giảm"], ["hang", "Hạng"], ["qua", "Quà"]] as const)
    if (sau[k] !== (truoc[k] ?? "")) doi.push(`${n} → ${sau[k] || "(trống)"}`);
  const tongCu = Number(meta.web_tong ?? truoc.tong) || 0;
  if (tong !== tongCu) doi.push(`TỔNG: ${tongCu.toLocaleString("vi-VN")}đ → ${tong.toLocaleString("vi-VN")}đ`);
  if (!doi.length) return { ok: true };

  const product = sanPham.map((x) => `${x.ten} × ${x.sl}`).join("; ").slice(0, 300) || lead.product;
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({
        // Giữ mã "WEB2026/000001" đầu tên khách (23/10/2026) khi admin sửa tên.
        name: typeof meta.web_stt === "string" ? tenKhachWeb(meta.web_stt, ten) : ten,
        phone: sdt,
        address: sau.diaChi || null,
        product,
        qty: sanPham.reduce((t, x) => t + x.sl, 0) || lead.qty,
        value: tong || lead.value,
        sourceMeta: { ...meta, web_don: sau, web_tong: tong },
      })
      .where(eq(leads.id, lead.id));
    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: a.id,
      type: "note",
      content: `Admin sửa đơn web ${sau.ma} — ${doi.join(" · ")}`,
    });
    await tx.insert(adminAudit).values({
      actorUserId: a.id,
      action: "sua_don_web",
      targetType: "lead",
      targetId: lead.id,
      detail: { truoc: { ...truoc, tong: tongCu }, sau },
    });
  });
  revalidatePath("/don-web");
  revalidatePath(`/lead/${lead.id}`);
  return { ok: true };
}

export async function xoaDonWeb(leadId: number, lyDoVao: string): Promise<KetQua> {
  const a = await chiAdmin();
  if (!a) return { ok: false, loi: "Chỉ admin được xóa đơn website." };
  const g = await layDonWeb(leadId);
  if (!g) return { ok: false, loi: "Không thấy đơn website." };
  const { lead, meta, don } = g;
  const lyDo = chuoi(lyDoVao, 300);

  if (!(await coDauVetTien(lead.id))) {
    const r = await deleteLeads({ leadIds: [lead.id] });
    if (!r.ok) return { ok: false, loi: r.error };
    await db.insert(adminAudit).values({
      actorUserId: a.id,
      action: "xoa_don_web",
      targetType: "lead",
      targetId: lead.id,
      detail: { xoaHan: true, lyDo, don, tong: meta.web_tong ?? don.tong },
    });
    revalidatePath("/don-web");
    return { ok: true, daXoaHan: true };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ sourceMeta: { ...meta, web_xoa: { luc: new Date().toISOString(), boi: a.id, lyDo } } })
      .where(eq(leads.id, lead.id));
    await tx.insert(leadActivities).values({
      leadId: lead.id,
      userId: a.id,
      type: "note",
      content: `Admin gỡ đơn web ${don.ma} khỏi tab Đơn website (khách đã có đơn — giữ khách & doanh thu)${lyDo ? ` — ${lyDo}` : ""}`,
    });
    await tx.insert(adminAudit).values({
      actorUserId: a.id,
      action: "xoa_don_web",
      targetType: "lead",
      targetId: lead.id,
      detail: { xoaHan: false, lyDo, don, tong: meta.web_tong ?? don.tong },
    });
  });
  revalidatePath("/don-web");
  return { ok: true, daXoaHan: false };
}

// ═════════════════════════════════════════════════
// HỦY ĐƠN WEB (10/11/2026 — chủ: "phần đơn web, thêm một mục hủy đơn", chọn admin + quản lý). Ghi
// `source_meta.web_huy` {luc, boi, ten, lyDo}: đơn sang mục "Đã hủy", không tính "Chưa xử lý", giá trị web,
// doanh thu đối tác. Khôi phục = bỏ trường đó. Không đổi trạng thái khách, KHÔNG đụng đơn Nhanh.
// ═════════════════════════════════════════════════

async function quanLyDonWeb(leadId: number) {
  const u = await requireUser();
  const g = await layDonWeb(leadId);
  if (!g) return { loi: "Không thấy đơn website." as const };
  const vt = await getProjectRole(u, g.lead.projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") return { loi: "Chỉ admin và quản lý được hủy đơn website." as const };
  return { u, ...g };
}

export async function huyDonWeb(leadId: number, lyDoVao: string): Promise<KetQua> {
  const q = await quanLyDonWeb(leadId);
  if ("loi" in q) return { ok: false, loi: q.loi! };
  const lyDo = chuoi(lyDoVao, 300);
  if (!lyDo) return { ok: false, loi: "Chọn hoặc ghi lý do hủy." };
  if (q.meta.web_huy) return { ok: true };
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ sourceMeta: { ...q.meta, web_huy: { luc: new Date().toISOString(), boi: q.u.id, ten: q.u.displayName, lyDo } } })
      .where(eq(leads.id, q.lead.id));
    // Ghi ở hồ sơ chính: khách cũ thì đơn web là dòng phụ, người chăm xem hồ sơ chính.
    await tx.insert(leadActivities).values({
      leadId: q.lead.gopVao ?? q.lead.id,
      userId: q.u.id,
      type: "note",
      content: `Hủy đơn web ${q.don.ma} — ${lyDo}`,
    });
  });
  revalidatePath("/don-web");
  return { ok: true };
}

export async function khoiPhucDonWeb(leadId: number): Promise<KetQua> {
  const q = await quanLyDonWeb(leadId);
  if ("loi" in q) return { ok: false, loi: q.loi! };
  if (!q.meta.web_huy) return { ok: true };
  const conLai = { ...q.meta };
  delete conLai.web_huy;
  await db.transaction(async (tx) => {
    await tx.update(leads).set({ sourceMeta: conLai }).where(eq(leads.id, q.lead.id));
    await tx.insert(leadActivities).values({
      leadId: q.lead.gopVao ?? q.lead.id,
      userId: q.u.id,
      type: "note",
      content: `Khôi phục đơn web ${q.don.ma} (bỏ hủy).`,
    });
  });
  revalidatePath("/don-web");
  return { ok: true };
}

// ═════════════════════════════════════════════════
// GHI KẾT QUẢ GỌI (12/11/2026 — chủ: "từng đơn cho thêm các note: KNM, Thuê bao, Xác nhận và có bộ lọc"). Ai vào được tab Đơn website
// (admin / quản lý) đều ghi được. `kq = null` = bỏ lần ghi gần nhất (bấm nhầm). Mỗi lần ghi một dòng nhật ký ở hồ sơ chính.
// ═════════════════════════════════════════════════

export async function ghiLienHeDonWeb(leadId: number, kq: string | null): Promise<KetQua> {
  const u = await requireUser();
  const g = await layDonWeb(leadId);
  if (!g) return { ok: false, loi: "Không thấy đơn website." };
  const vt = await getProjectRole(u, g.lead.projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") return { ok: false, loi: "Bạn không có quyền ghi đơn website này." };
  if (kq !== null && !laKqLienHe(kq)) return { ok: false, loi: "Kết quả không hợp lệ." };
  const cu = docLienHe(g.meta.web_lien_he);
  let moi: ReturnType<typeof docLienHe>;
  let noiDung: string;
  if (kq === null) {
    if (!cu) return { ok: true };
    const truoc = cu.lichSu.slice(0, -1);
    moi = truoc.reduce<ReturnType<typeof docLienHe>>((a, l) => themLanLienHe(a, l), null);
    noiDung = `Đơn web ${g.don.ma}: bỏ ghi "${nhanLienHe(cu)}" (ghi nhầm).`;
  } else {
    moi = themLanLienHe(cu, { kq, luc: new Date().toISOString(), ten: u.displayName });
    noiDung = `Đơn web ${g.don.ma}: ${kq === "xac_nhan" ? "khách đã xác nhận đơn" : `gọi khách — ${nhanLienHe(moi)}`}`;
  }
  await db.transaction(async (tx) => {
    // Chỉ đổi khoá web_lien_he (jsonb_set) — không ghi đè cả source_meta, tránh mất thay đổi người khác vừa lưu.
    await tx
      .update(leads)
      .set({ sourceMeta: moi ? sql`jsonb_set(coalesce(${leads.sourceMeta}, '{}'::jsonb), '{web_lien_he}', ${JSON.stringify(moi)}::jsonb)` : sql`${leads.sourceMeta} - 'web_lien_he'` })
      .where(eq(leads.id, g.lead.id));
    await tx.insert(leadActivities).values({ leadId: g.lead.gopVao ?? g.lead.id, userId: u.id, type: "note", content: noiDung });
  });
  revalidatePath("/don-web");
  return { ok: true };
}

