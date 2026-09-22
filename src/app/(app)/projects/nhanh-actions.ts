"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { datNguonNhanSu, xoaNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";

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
  /** Nguồn cho đơn do nhân sự CSKH lập. Bỏ trống = "CSKH". */
  sourceCskh?: string;
  sourceCskhId?: string;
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

  // Luồng CSKH: luôn có giá trị (khác luồng hộp thư vốn cho phép để trống).
  const sourceCskh = (input.sourceCskh ?? "").trim() || "CSKH";
  const cskhIdRaw = (input.sourceCskhId ?? "").trim();
  if (cskhIdRaw && !/^\d{1,9}$/.test(cskhIdRaw)) {
    return { ok: false, error: "ID nguồn CSKH chỉ gồm chữ số." };
  }
  const sourceCskhId = cskhIdRaw ? Number(cskhIdRaw) : 9;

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
        sourceCskh,
        sourceCskhId,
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
      sourceCskh,
      sourceCskhId,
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
