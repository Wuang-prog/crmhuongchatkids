import "server-only";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhProducts } from "@/db/schema";
import { isNhanhV3Configured, postV3 } from "@/lib/nhanh";

// ════════════════════════════════════════════════════════════════════════════
// ĐỒNG BỘ DANH MỤC SẢN PHẨM TỪ NHANH  (/v3.0/product/list)
//
// VÌ SAO CẦN: lúc lên đơn, v3 bắt buộc `products[].id` là id SP THẬT trên Nhanh.
// Thiếu id → Nhanh TỰ ĐẺ một sản phẩm mới từ tên chữ của đơn: không mã, khối lượng
// 0, không nằm trong danh mục. Kho phải mở từng đơn sửa tay (05/08/2026 — đội vận
// hành báo đúng lỗi này; kiểm chứng: SP id 334 "dk3 | 1 lọ 30ml × 2" trên Nhanh sinh
// ra đúng giây CRM đẩy đơn 03/08).
//
// Bản chụp danh mục cũ nằm im từ 22/07 và thiếu hẳn những mã mới mở bán, nên sale
// không tìm được mã đúng → lại bỏ qua bước chọn mã. Đồng bộ định kỳ cắt vòng lặp đó.
//
// CHỈ ĐỌC từ Nhanh. Không tạo/sửa gì bên Nhanh.
// ════════════════════════════════════════════════════════════════════════════

/** Kho Hương Chất — tồn kho lấy theo đúng kho này (Nhanh có thể có nhiều kho). */
const DEPOT_ID = 216221;

type NhanhProductRow = {
  id?: number;
  code?: string;
  name?: string;
  status?: number;
  prices?: { retail?: number };
  shipping?: { weight?: number };
  inventory?: {
    remain?: number;
    depots?: { id?: number; remain?: number }[];
  };
};

function tonKho(p: NhanhProductRow): number | null {
  const depot = p.inventory?.depots?.find((d) => d.id === DEPOT_ID);
  const v = depot?.remain ?? p.inventory?.remain;
  return typeof v === "number" ? v : null;
}

export type KetQuaDongBoSP = {
  ok: boolean;
  soTrang: number;
  soSanPham: number;
  soTatDi: number;
  loi?: string;
};

/**
 * Kéo toàn bộ danh mục về `nhanh_products`.
 *
 * Phân trang bằng CON TRỎ (`paginator.next`), không phải số trang — v3 trả con trỏ là
 * id nhỏ nhất của trang vừa lấy. Có chốt chặn `MAX_TRANG` để một ngày nào đó Nhanh đổi
 * kiểu trả con trỏ thì vòng lặp dừng, chứ không quay vô hạn nuốt hết quota API.
 */
export async function dongBoSanPhamNhanh(): Promise<KetQuaDongBoSP> {
  if (!isNhanhV3Configured()) {
    return { ok: false, soTrang: 0, soSanPham: 0, soTatDi: 0, loi: "Chưa cấu hình Nhanh v3" };
  }

  const MAX_TRANG = 60;
  const SIZE = 100;
  let next: unknown = null;
  let soTrang = 0;
  const thayId: number[] = [];

  for (; soTrang < MAX_TRANG; soTrang++) {
    const j = (await postV3("/product/list", {
      filters: {},
      paginator: { size: SIZE, ...(next ? { next } : {}) },
    })) as {
      code?: number;
      messages?: unknown;
      paginator?: { next?: unknown };
      data?: NhanhProductRow[];
    } | null;

    if (!j || j.code !== 1 || !Array.isArray(j.data)) {
      const msg = j?.messages ? JSON.stringify(j.messages) : "không rõ nguyên nhân";
      // Lỗi giữa chừng: GIỮ NGUYÊN những gì đã ghi được (danh mục cũ vẫn dùng được),
      // chỉ báo ra để biết mà xử lý — thà thiếu vài mã còn hơn xoá trắng picker.
      return {
        ok: false,
        soTrang,
        soSanPham: thayId.length,
        soTatDi: 0,
        loi: `Nhanh trả lỗi ở trang ${soTrang + 1}: ${msg}`,
      };
    }

    const rows = j.data
      .filter((p) => typeof p.id === "number" && p.name)
      .map((p) => ({
        nhanhId: p.id!,
        code: p.code ?? null,
        name: String(p.name),
        weight: typeof p.shipping?.weight === "number" ? p.shipping.weight : null,
        price: typeof p.prices?.retail === "number" ? p.prices.retail : null,
        remain: tonKho(p),
        // status 1 = đang kinh doanh. Mã ngừng bán vẫn giữ lại trong bảng (đơn cũ còn
        // trỏ tới) nhưng cờ active=false để không hiện ra picker lúc lên đơn mới.
        active: p.status === 1,
        raw: p as unknown,
        syncedAt: new Date(),
      }));

    if (rows.length) {
      await db
        .insert(nhanhProducts)
        .values(rows)
        .onConflictDoUpdate({
          target: nhanhProducts.nhanhId,
          set: {
            code: sql`excluded.code`,
            name: sql`excluded.name`,
            weight: sql`excluded.weight`,
            price: sql`excluded.price`,
            remain: sql`excluded.remain`,
            active: sql`excluded.active`,
            raw: sql`excluded.raw`,
            syncedAt: sql`excluded.synced_at`,
          },
        });
      thayId.push(...rows.map((r) => r.nhanhId));
    }

    next = j.paginator?.next ?? null;
    if (!next || j.data.length < SIZE) {
      soTrang++;
      break;
    }
  }

  // Mã KHÔNG còn xuất hiện trong danh mục Nhanh (đã xoá bên đó) → ẩn khỏi picker.
  // Chỉ làm khi đã duyệt hết danh mục (`thayId` đủ lớn) để một lần gọi lỗi nửa chừng
  // không quét sạch picker của sale.
  let soTatDi = 0;
  if (thayId.length > 0) {
    // 21/08/2026 — TRƯỚC ĐÂY CÂU NÀY LUÔN LỖI, và lỗi bị nuốt mất.
    // Viết `sql\`... <> all(${thayId})\`` khiến drizzle trải MẢNG JS thành từng tham số
    // rời `all(($2, $3, ... $286))`, Postgres báo "op ANY/ALL (array) requires array on
    // right side". Cron gọi bằng `curl -sf` nên nuốt luôn nội dung lỗi → danh mục sản
    // phẩm đứng im nhiều đêm mà không ai biết. Dùng notInArray để drizzle tự bind mảng.
    const r = await db
      .update(nhanhProducts)
      .set({ active: false })
      .where(and(notInArray(nhanhProducts.nhanhId, thayId), eq(nhanhProducts.active, true)))
      .returning({ id: nhanhProducts.id });
    soTatDi = r.length;
  }

  return { ok: true, soTrang, soSanPham: thayId.length, soTatDi };
}
