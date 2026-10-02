import "server-only";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhProducts } from "@/db/schema";
import { isNhanhV3Configured, postV3, type NhanhCred } from "@/lib/nhanh";
import { dsCuaHangRieng } from "@/lib/nhanh-cred";
import { xoaCacheSanPham } from "@/lib/nhanh-catalog";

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

/** Kho Hương Chất (cửa hàng CHUNG) — tồn kho lấy theo đúng kho này. Cửa hàng riêng dùng
 *  kho đã chọn khi kết nối (nhanh_settings.nhanh_depot_id). */
const DEPOT_CHUNG = 216221;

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

function tonKho(p: NhanhProductRow, depotId: number | null): number | null {
  const depot = depotId ? p.inventory?.depots?.find((d) => d.id === depotId) : undefined;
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
export async function dongBoSanPhamNhanh(): Promise<KetQuaDongBoSP & { cuaHang?: Record<string, KetQuaDongBoSP> }> {
  // 30/09/2026 — NHIỀU CỬA HÀNG: cửa hàng chung (biến môi trường, business_id '') + mọi
  // cửa hàng riêng đã kết nối (vd HC COS). Mỗi cửa hàng một danh mục, không lẫn mã.
  const cuaHang: Record<string, KetQuaDongBoSP> = {};
  if (isNhanhV3Configured()) cuaHang["chung"] = await dongBoMotCuaHang("", undefined, DEPOT_CHUNG);
  for (const ch of await dsCuaHangRieng()) {
    cuaHang[ch.businessId] = await dongBoMotCuaHang(ch.businessId, ch, ch.depotId);
  }
  const ds = Object.values(cuaHang);
  if (ds.length === 0) {
    return { ok: false, soTrang: 0, soSanPham: 0, soTatDi: 0, loi: "Chưa cấu hình Nhanh v3" };
  }
  return {
    ok: ds.every((x) => x.ok),
    soTrang: ds.reduce((t, x) => t + x.soTrang, 0),
    soSanPham: ds.reduce((t, x) => t + x.soSanPham, 0),
    soTatDi: ds.reduce((t, x) => t + x.soTatDi, 0),
    loi: ds.map((x) => x.loi).filter(Boolean).join(" | ") || undefined,
    cuaHang,
  };
}

async function dongBoMotCuaHang(
  businessId: string,
  cred: NhanhCred | undefined,
  depotId: number | null,
): Promise<KetQuaDongBoSP> {

  const MAX_TRANG = 60;
  const SIZE = 100;
  let next: unknown = null;
  let soTrang = 0;
  const thayId: number[] = [];

  for (; soTrang < MAX_TRANG; soTrang++) {
    const j = (await postV3("/product/list", {
      filters: {},
      paginator: { size: SIZE, ...(next ? { next } : {}) },
    }, cred)) as {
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
        businessId,
        nhanhId: p.id!,
        code: p.code ?? null,
        name: String(p.name),
        weight: typeof p.shipping?.weight === "number" ? p.shipping.weight : null,
        price: typeof p.prices?.retail === "number" ? p.prices.retail : null,
        remain: tonKho(p, depotId),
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
          target: [nhanhProducts.businessId, nhanhProducts.nhanhId],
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
      .where(
        and(
          eq(nhanhProducts.businessId, businessId),
          notInArray(nhanhProducts.nhanhId, thayId),
          eq(nhanhProducts.active, true),
        ),
      )
      .returning({ id: nhanhProducts.id });
    soTatDi = r.length;
  }

  return { ok: true, soTrang, soSanPham: thayId.length, soTatDi };
}

/**
 * ĐỒNG BỘ NGAY, CÓ CHỐNG GỌI DỒN (02/10/2026 — chủ: "update SP mới trên Nhanh thì tự cập
 * nhật lên CRM không? nhiều mã SP mới liên quan đến đơn chốt của sale"). Dùng cho: cron 15
 * phút, nút "Cập nhật mã mới" trong ô chọn SP, webhook sản phẩm của Nhanh.
 *   · đang chạy → dùng chung lượt đang chạy (10 sale bấm cùng lúc = 1 lượt gọi Nhanh);
 *   · vừa xong chưa đủ `toiThieuMs` → bỏ qua (danh mục vừa mới, khỏi gọi lại);
 *   · xong → xoá bản nhớ 5 phút của ô chọn SP để mã mới hiện ra ngay.
 * Một lượt ≈ 6 giây, ~12 lần gọi Nhanh (đo 02/10/2026: 302 + 796 SP).
 */
type KetQuaNgay = Awaited<ReturnType<typeof dongBoSanPhamNhanh>> & { boQua?: false };
const gDb = globalThis as { __spDongBo?: { luc: number; dangChay: Promise<KetQuaNgay> | null } };

export async function dongBoSanPhamNgay(toiThieuMs = 60_000): Promise<KetQuaNgay | { boQua: true; luc: number }> {
  const st = (gDb.__spDongBo ??= { luc: 0, dangChay: null });
  if (st.dangChay) return st.dangChay;
  if (Date.now() - st.luc < toiThieuMs) return { boQua: true, luc: st.luc };
  st.dangChay = dongBoSanPhamNhanh()
    .then((kq) => ({ ...kq, boQua: false as const }))
    .finally(() => {
      st.luc = Date.now();
      st.dangChay = null;
      xoaCacheSanPham();
    });
  return st.dangChay;
}

/**
 * Cho WEBHOOK sản phẩm của Nhanh: đồng bộ ngay; nếu vừa đồng bộ dưới 1 phút thì HẸN một lượt
 * bù ngay khi hết 1 phút — sửa 5 mã liền tay vẫn lên đủ cả 5, mà chỉ tốn 2 lượt gọi Nhanh.
 */
const gHen = globalThis as { __spHenBu?: ReturnType<typeof setTimeout> | null };
export async function dongBoSanPhamTuWebhook(): Promise<void> {
  const kq = await dongBoSanPhamNgay(60_000);
  if ("boQua" in kq && kq.boQua && !gHen.__spHenBu) {
    const cho = Math.max(1_000, kq.luc + 60_000 - Date.now());
    gHen.__spHenBu = setTimeout(() => {
      gHen.__spHenBu = null;
      void dongBoSanPhamNgay(0).catch((e) => console.error("[sp webhook] đồng bộ bù lỗi:", e));
    }, cho);
  }
}
