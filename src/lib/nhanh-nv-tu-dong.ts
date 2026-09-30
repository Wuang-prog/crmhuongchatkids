import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanSuBanHang } from "@/db/schema";
import { postV3, type NhanhCred } from "@/lib/nhanh";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";

// ════════════════════════════════════════════════════════════════════════════
// MÃ NV NHANH TỰ ĐỘNG CHO ĐỘI PAGE (01/10/2026 — chủ: "sao tên sale Page lại là nguồn
// Telesale"). Đơn Sale page / CSKH page lên từ CRM trước đây luôn mang NV "Telesale"
// (3666391) → trên Nhanh không biết đơn của ai. Nay: lấy TÊN NHANH của người đó trong bảng
// nhân sự (nhan_su_ban_hang.ten_nhanh — QL đã khai ở trang Sale & CSKH) khớp với danh sách
// nhân viên THẬT của cửa hàng (/business/user). Không khớp → null (chỗ gọi giữ mặc định).
// Đội TLsale KHÔNG dùng hàm này — họ dùng chung tài khoản "Telesale" theo luật 25/09.
// ════════════════════════════════════════════════════════════════════════════

const g = globalThis as unknown as { __nvNhanh?: Map<string, { luc: number; ds: Map<string, number> }> };
const nho = (g.__nvNhanh ??= new Map());

/** Tên đã chuẩn hoá → ID nhân viên Nhanh của một cửa hàng. Nhớ 1 giờ. */
async function nhanVienCuaHang(cred: NhanhCred): Promise<Map<string, number>> {
  const cu = nho.get(cred.businessId);
  if (cu && Date.now() - cu.luc < 3600_000) return cu.ds;
  const ds = new Map<string, number>();
  try {
    let next: unknown;
    for (let i = 0; i < 5; i++) {
      const j = (await postV3("/business/user", { paginator: { size: 100, ...(next ? { next } : {}) } }, cred)) as {
        code?: number;
        data?: unknown;
        paginator?: { next?: unknown };
      };
      if (j?.code !== 1) break;
      const rows = (Array.isArray(j.data) ? j.data : Object.values((j.data ?? {}) as object)) as Record<string, unknown>[];
      for (const u of rows) {
        const id = Number(u.id);
        const ten = chuanHoaTen(String(u.fullName ?? u.name ?? ""));
        // Trùng tên (hiếm) → giữ người đầu, không đoán.
        if (Number.isInteger(id) && id > 0 && ten && !ds.has(ten)) ds.set(ten, id);
      }
      next = j.paginator?.next;
      if (!next) break;
    }
  } catch (e) {
    console.error("[nv-nhanh] lấy danh sách nhân viên lỗi", (e as Error).message);
  }
  if (ds.size) nho.set(cred.businessId, { luc: Date.now(), ds });
  return ds;
}

/** ID nhân viên Nhanh của tài khoản CRM `userId` trong job — theo tên Nhanh đã khai. */
export async function maNvNhanhCuaNguoi(projectId: number, userId: number, cred: NhanhCred): Promise<number | null> {
  const dong = await db.query.nhanSuBanHang.findFirst({
    where: and(eq(nhanSuBanHang.projectId, projectId), eq(nhanSuBanHang.userId, userId)),
    columns: { tenNhanh: true, ten: true },
  });
  if (!dong) return null;
  const ds = await nhanVienCuaHang(cred);
  for (const t of [...dong.tenNhanh, dong.ten]) {
    const id = ds.get(chuanHoaTen(t));
    if (id) return id;
  }
  return null;
}
