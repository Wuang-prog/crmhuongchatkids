"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { datNguonNhanSu, xoaNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { danhMucCuaHang, type MucNhanh } from "@/lib/nhanh-ket-noi";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Lưu cấu hình Nhanh cấp project (admin). Chỉ 1 dòng / project (unique projectId) → upsert.
 * - sourceDefault: nguồn đơn Nhanh (công ty chốt cố định "TLsale").
 * - staffName: tên mã NV Nhanh (để tra id); staffId: id NV thật (số, từ /api/user/index).
 */
export async function saveNhanhConfig(input: {
  projectId: number;
  sourceDefault: string;
  staffName: string;
  staffId: string;
  /** Nguồn cho đơn lên TỪ HỘP THƯ (luồng sale). Bỏ trống = dùng chung nguồn mặc định. */
  sourceInbox?: string;
  sourceInboxId?: string;
}): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") {
    return { ok: false, error: "Chỉ admin được sửa cấu hình Nhanh." };
  }
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId) || projectId <= 0) {
    return { ok: false, error: "Project không hợp lệ." };
  }
  const sourceDefault = input.sourceDefault.trim() || "TLsale";
  const staffName = input.staffName.trim() || "TLsale";
  const staffIdRaw = input.staffId.trim();
  if (staffIdRaw && !/^\d{1,15}$/.test(staffIdRaw)) {
    return { ok: false, error: "Mã NV Nhanh (id) chỉ gồm chữ số." };
  }
  const staffId = staffIdRaw || null;

  // Luồng HỘP THƯ: khai tên thì phải khai cả ID (v3 định danh nguồn bằng ID; gửi tên
  // lạ mà thiếu ID thì Nhanh im lặng xếp đơn vào nguồn cũ — lỗi không ai thấy).
  const sourceInbox = (input.sourceInbox ?? "").trim() || null;
  const sourceInboxIdRaw = (input.sourceInboxId ?? "").trim();
  if (sourceInboxIdRaw && !/^\d{1,9}$/.test(sourceInboxIdRaw)) {
    return { ok: false, error: "ID nguồn hộp thư chỉ gồm chữ số." };
  }
  if (sourceInbox && !sourceInboxIdRaw) {
    return {
      ok: false,
      error: "Khai nguồn hộp thư thì phải kèm ID nguồn trên Nhanh.",
    };
  }
  const sourceInboxId = sourceInbox ? Number(sourceInboxIdRaw) : null;
  // (25/09/2026) Không còn ô "Nguồn đơn CSKH" theo vai trò — cột source_cskh* còn trong
  // CSDL nhưng không ai đọc; CSKH khai đích danh ở nhanh_nguon_nhan_su.

  const existing = await db.query.nhanhSettings.findFirst({
    where: eq(nhanhSettings.projectId, projectId),
  });
  if (existing) {
    await db
      .update(nhanhSettings)
      .set({
        sourceDefault,
        sourceInbox,
        sourceInboxId,
        nhanhStaffName: staffName,
        nhanhStaffId: staffId,
        updatedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(nhanhSettings.projectId, projectId));
  } else {
    await db.insert(nhanhSettings).values({
      projectId,
      sourceDefault,
      sourceInbox,
      sourceInboxId,
      nhanhStaffName: staffName,
      nhanhStaffId: staffId,
      updatedBy: actor.id,
    });
  }
  revalidatePath("/projects");
  return { ok: true };
}

/**
 * GHI ĐÈ NGUỒN ĐƠN + MÃ NV NHANH CHO MỘT NGƯỜI (21/09/2026).
 *
 * Chủ chốt: đơn Thuỷ Tiên phải vào nguồn CSKH thay vì TLsale. Trước đây cô ấy phải vào
 * Nhanh sửa tay từng đơn sau khi tạo — đo 20/09 thấy 3 đơn bị sửa như vậy, và CRM không
 * hề biết nên báo cáo theo nguồn của chị QL hụt trong im lặng.
 *
 * `trafficSource` rỗng = XOÁ ghi đè, người đó quay về nguồn chung của job.
 */
export async function saveNguonNhanSu(input: {
  projectId: number;
  userId: number;
  trafficSource: string;
  trafficSourceId: string;
  nhanhSaleId: string;
}): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") {
    return { ok: false, error: "Chỉ admin được sửa cấu hình Nhanh." };
  }
  const projectId = Number(input.projectId);
  const userId = Number(input.userId);
  if (!Number.isInteger(projectId) || !Number.isInteger(userId)) {
    return { ok: false, error: "Dữ liệu không hợp lệ." };
  }

  const source = input.trafficSource.trim();
  if (!source) {
    await xoaNguonNhanSu(projectId, userId);
    revalidatePath("/projects");
    return { ok: true };
  }
  if (source.length > 50) {
    return { ok: false, error: "Tên nguồn quá dài." };
  }
  const soIdRaw = input.trafficSourceId.trim();
  const saleIdRaw = input.nhanhSaleId.trim();
  if (soIdRaw && !/^\d{1,9}$/.test(soIdRaw)) {
    return { ok: false, error: "ID nguồn Nhanh chỉ gồm chữ số." };
  }
  if (saleIdRaw && !/^\d{1,15}$/.test(saleIdRaw)) {
    return { ok: false, error: "Mã NV Nhanh chỉ gồm chữ số." };
  }
  // ID nguồn BẮT BUỘC khi đổi nguồn: v3 định danh nguồn bằng ID, gửi tên lạ mà thiếu ID
  // thì Nhanh im lặng xếp đơn vào nguồn cũ — đúng loại lỗi không ai thấy.
  if (!soIdRaw) {
    return {
      ok: false,
      error: "Cần ID nguồn trên Nhanh (vd CSKH = 9, TLsale = 31).",
    };
  }

  await datNguonNhanSu({
    projectId,
    userId,
    trafficSource: source,
    trafficSourceId: Number(soIdRaw),
    nhanhSaleId: saleIdRaw ? Number(saleIdRaw) : null,
    actorId: actor.id,
  });
  revalidatePath("/projects");
  return { ok: true };
}

// ── CỬA HÀNG NHANH RIÊNG (30/09/2026 — HC COS) ───────────────────────────────
// Kết nối qua OAuth ở /api/nhanh/ket-noi. Sau khi nối, admin chọn kho / nguồn / NV mặc
// định từ danh sách THẬT của cửa hàng đó (ID mỗi cửa hàng một khác — không dùng ID HCMAB).

async function cuaHangRiengCuaJob(projectId: number) {
  const c = await layCauHinhNhanh(projectId);
  return c && !c.dungChung ? c : null;
}

export async function taiDanhMucNhanhRieng(projectId: number): Promise<
  | { ok: true; kho: MucNhanh[]; nguon: MucNhanh[]; nhanVien: MucNhanh[]; loi?: string }
  | { ok: false; error: string }
> {
  const actor = await requireUser();
  if (actor.role !== "admin") return { ok: false, error: "Chỉ admin." };
  const c = await cuaHangRiengCuaJob(Number(projectId));
  if (!c) return { ok: false, error: "Job chưa kết nối cửa hàng Nhanh riêng." };
  return { ok: true, ...(await danhMucCuaHang(c)) };
}

export async function luuCuaHangRieng(input: {
  projectId: number;
  depotId: number | null;
  sourceId: number | null;
  sourceName: string;
  staffId: number | null;
  staffName: string;
}): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") return { ok: false, error: "Chỉ admin." };
  const projectId = Number(input.projectId);
  const c = await cuaHangRiengCuaJob(projectId);
  if (!c) return { ok: false, error: "Job chưa kết nối cửa hàng Nhanh riêng." };
  const so = (v: number | null) => (v != null && Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
  // Chỉ nhận ID nằm trong danh sách thật của cửa hàng — không tin số trình duyệt gửi.
  const dm = await danhMucCuaHang(c);
  const kho = so(input.depotId);
  const nguon = so(input.sourceId);
  const nv = so(input.staffId);
  if (kho && dm.kho.length && !dm.kho.some((x) => x.id === kho)) return { ok: false, error: "Kho không thuộc cửa hàng này." };
  if (nguon && dm.nguon.length && !dm.nguon.some((x) => x.id === nguon)) return { ok: false, error: "Nguồn không thuộc cửa hàng này." };
  if (nv && dm.nhanVien.length && !dm.nhanVien.some((x) => x.id === nv)) return { ok: false, error: "Nhân viên không thuộc cửa hàng này." };
  await db
    .update(nhanhSettings)
    .set({
      nhanhDepotId: kho,
      sourceDefaultId: nguon,
      sourceDefault: nguon ? input.sourceName.trim().slice(0, 100) : "",
      nhanhStaffId: nv ? String(nv) : null,
      nhanhStaffName: nv ? input.staffName.trim().slice(0, 100) : "",
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(nhanhSettings.projectId, projectId));
  revalidatePath("/projects");
  return { ok: true };
}

/** Gỡ cửa hàng riêng khỏi job (token xoá khỏi CRM; bên Nhanh tự hết hạn). */
export async function ngatNhanhRieng(projectId: number): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") return { ok: false, error: "Chỉ admin." };
  await db
    .update(nhanhSettings)
    .set({
      nhanhAppId: null,
      nhanhBusinessId: null,
      nhanhTokenCipher: null,
      nhanhTokenHetHan: null,
      nhanhDepotId: null,
      sourceDefaultId: null,
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(nhanhSettings.projectId, Number(projectId)));
  revalidatePath("/projects");
  return { ok: true };
}

/**
 * APP NHANH RIÊNG CỦA JOB (01/10/2026 — HC COS: tài khoản Nhanh riêng → app riêng tạo ở
 * open.nhanh.vn bằng tài khoản đó). Khoá bí mật + token webhook MÃ HOÁ; để trống ô nào =
 * giữ giá trị cũ. Đổi sang App ID khác → token cũ vô hiệu, phải "Kết nối" lại.
 */
export async function luuAppNhanhRieng(input: {
  projectId: number;
  appId: string;
  secretKey: string;
  webhookToken: string;
}): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") return { ok: false, error: "Chỉ admin." };
  const projectId = Number(input.projectId);
  const appId = input.appId.trim();
  if (!/^\d{1,12}$/.test(appId)) return { ok: false, error: "App ID là dãy số (xem ở open.nhanh.vn → Danh sách app)." };
  const secret = input.secretKey.trim();
  const webhook = input.webhookToken.trim();
  const cu = await db.query.nhanhSettings.findFirst({ where: eq(nhanhSettings.projectId, projectId) });
  if (cu?.nhanhDungChung) return { ok: false, error: "Job này đang dùng chung cửa hàng HC Kids." };
  if (!secret && !cu?.nhanhAppSecretCipher) return { ok: false, error: "Nhập Secret key của app." };
  const doiApp = !!cu?.nhanhAppId && cu.nhanhAppId !== appId;
  const giaTri = {
    nhanhAppId: appId,
    ...(secret ? { nhanhAppSecretCipher: encryptSecret(secret) } : {}),
    ...(webhook ? { webhookTokenCipher: encryptSecret(webhook) } : {}),
    // Đổi app → token cửa hàng thuộc app cũ, bỏ để bắt kết nối lại cho đúng app.
    ...(doiApp ? { nhanhTokenCipher: null, nhanhBusinessId: null, nhanhTokenHetHan: null } : {}),
    updatedBy: actor.id,
    updatedAt: new Date(),
  };
  if (cu) await db.update(nhanhSettings).set(giaTri).where(eq(nhanhSettings.projectId, projectId));
  else await db.insert(nhanhSettings).values({ projectId, ...giaTri, sourceDefault: "", nhanhStaffName: "" });
  revalidatePath("/projects");
  return { ok: true };
}
