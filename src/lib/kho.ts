import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhProducts, projects } from "@/db/schema";
import { postV3 } from "@/lib/nhanh";
import { laChuCuaHang, layCauHinhNhanh } from "@/lib/nhanh-cred";
import { dongSpSql, maDongSql, slDongSql } from "@/lib/tien-hang-don";
import { docGiaVon, docTonKho, type TonKho } from "@/lib/kho-thuan";

// ════════════════════════════════════════════════════════════════════════════
// TAB KHO (19/10/2026 — chủ: "thêm cho tôi tab Kho trong CRM tương tự với kho trên Nhanh").
// CHỈ ĐỌC Nhanh, không tạo/sửa gì bên Nhanh.
//   · TỒN KHO: danh mục `nhanh_products` (cron sync-nhanh-products 15 phút) — số cấp KHO của
//     job (inventory.depots[]): tồn / đang giao / tạm giữ / lỗi / đang chuyển / có thể bán, giá
//     vốn bình quân; + bán 30 ngày (đơn Nhanh trong CRM + đơn sàn `don_san` của CHÍNH job).
//   · XUẤT NHẬP KHO: Nhanh v3 `bill/list`. Đo 19/10/2026: API chỉ trả PHIẾU LÀM TAY trên Nhanh
//     (nhập hàng hoàn, nhập NCC, chuyển kho…) — phiếu xuất của đơn hàng KHÔNG có (lọc type=2,
//     modes=[1] ra 0); bộ lọc fromDate/toDate cũng ra 0 → gọi không lọc (Nhanh mặc định 31 ngày
//     gần nhất), lọc ngày phía CRM. Cache 5 phút / cửa hàng.
// 19/10/2026 — chủ: "JOB nào của JOB đấy không được chung". Job DÙNG CHUNG cửa hàng của job khác
// (HC3DO bật cờ dùng chung cửa hàng HCMAB) KHÔNG có kho: không hiện tồn/phiếu của HCMAB. Bán 30
// ngày chỉ đếm đơn của CHÍNH job.
// ════════════════════════════════════════════════════════════════════════════

/** Kho cửa hàng chung (như lib/nhanh-product-sync.ts DEPOT_CHUNG). */
const DEPOT_CHUNG = 216221;

export type DongTon = TonKho & {
  id: number;
  nhanhId: number;
  code: string | null;
  name: string;
  giaBan: number | null;
  giaVon: number;
  ban30: number;
};

type CuaHangJob = { khoa: string; depotId: number | null; cred: Parameters<typeof postV3>[2] };

/** "chung" = job dùng chung cửa hàng Nhanh của job khác → không có kho riêng. */
export type KhongCoKho = { khongCoKho: "chua_cam" | "chung" };

async function cuaHangCuaJob(projectId: number): Promise<CuaHangJob | KhongCoKho> {
  const c = await layCauHinhNhanh(projectId);
  if (!c) return { khongCoKho: "chua_cam" };
  const p = await db.query.projects.findFirst({ where: eq(projects.id, projectId), columns: { slug: true } });
  if (!laChuCuaHang(p?.slug ?? "", c)) return { khongCoKho: "chung" };
  return {
    khoa: c.dungChung ? "" : c.businessId,
    depotId: c.depotId ?? (c.dungChung ? DEPOT_CHUNG : null),
    cred: c.dungChung ? undefined : { appId: c.appId, businessId: c.businessId, token: c.token },
  };
}

export async function tonKhoJob(projectId: number): Promise<{ ds: DongTon[]; depotId: number | null; capNhat: string | null } | KhongCoKho> {
  const ch = await cuaHangCuaJob(projectId);
  if ("khongCoKho" in ch) return ch;
  const [sp, ban] = await Promise.all([
    db
      .select({
        id: nhanhProducts.id,
        nhanhId: nhanhProducts.nhanhId,
        code: nhanhProducts.code,
        name: nhanhProducts.name,
        price: nhanhProducts.price,
        raw: nhanhProducts.raw,
        syncedAt: nhanhProducts.syncedAt,
      })
      .from(nhanhProducts)
      .where(and(eq(nhanhProducts.businessId, ch.khoa), eq(nhanhProducts.active, true))),
    db.execute<{ id: string; sl: string }>(sql`
          select id, sum(sl) as sl from (
            select ${maDongSql("p")} as id, ${slDongSql("p")} as sl
            from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p
            where s.project_id = ${projectId} and s.is_mock = false
              and s.status not in ('huy', 'tra_hang') and s.created_at >= now() - interval '30 days'
            union all
            select p->>'id', coalesce((p->>'sl')::numeric, 0)
            from don_san d, jsonb_array_elements(d.san_pham) p
            where d.project_id = ${projectId}
              and d.trang_thai not in ('huy', 'tra_hang') and d.tao_luc >= now() - interval '30 days'
          ) x where id is not null group by id`),
  ]);
  const banTheo = new Map(ban.rows.map((r) => [String(r.id), Number(r.sl) || 0]));
  let capNhat: Date | null = null;
  const ds = sp.map((r) => {
    if (!capNhat || r.syncedAt > capNhat) capNhat = r.syncedAt;
    return {
      id: r.id,
      nhanhId: r.nhanhId,
      code: r.code,
      name: r.name,
      giaBan: r.price == null ? null : Number(r.price),
      giaVon: docGiaVon(r.raw),
      ban30: banTheo.get(String(r.nhanhId)) ?? 0,
      ...docTonKho(r.raw, ch.depotId),
    };
  });
  return { ds, depotId: ch.depotId, capNhat: capNhat ? (capNhat as Date).toISOString() : null };
}

export type PhieuKho = {
  id: number;
  ngay: string;
  luc: string | null;
  type: number;
  mode: number;
  depotId: number;
  nguoiTao: string | null;
  doiTac: string | null;
  ghiChu: string | null;
  tien: number;
  sanPham: { id: number; code: string | null; name: string; sl: number; gia: number; tien: number }[];
};

type BillRaw = {
  id?: number;
  date?: string;
  type?: number;
  mode?: number;
  depotId?: number;
  created?: { name?: string; createdAt?: number };
  customer?: { name?: string };
  supplier?: { id?: number; name?: string };
  description?: string;
  payment?: { amount?: number };
  products?: { id?: number; code?: string; name?: string; quantity?: number; price?: number; amount?: number }[];
};

const cachePhieu = new Map<string, { at: number; ds: PhieuKho[]; loi?: string }>();

/** Phiếu xuất nhập kho Nhanh (31 ngày gần nhất — giới hạn của Nhanh), mới nhất trước. */
export async function phieuKhoJob(projectId: number): Promise<{ ds: PhieuKho[]; loi?: string } | KhongCoKho> {
  const ch = await cuaHangCuaJob(projectId);
  if ("khongCoKho" in ch) return ch;
  const c = cachePhieu.get(ch.khoa);
  if (c && Date.now() - c.at < 5 * 60_000) return c;
  const ds: PhieuKho[] = [];
  let loi: string | undefined;
  let next: unknown;
  try {
    // Chặn 10 trang × 100 phiếu để một ngày Nhanh đổi con trỏ cũng không quay vô hạn.
    for (let i = 0; i < 10; i++) {
      const j = (await postV3("/bill/list", { paginator: { size: 100, ...(next ? { next } : {}) } }, ch.cred)) as {
        code?: number;
        messages?: unknown;
        data?: BillRaw[];
        paginator?: { next?: unknown };
      } | null;
      if (!j || j.code !== 1) {
        loi = `Nhanh không trả phiếu kho (${JSON.stringify(j?.messages ?? "không phản hồi").slice(0, 160)})`;
        break;
      }
      for (const b of j.data ?? []) {
        if (ch.depotId && b.depotId && b.depotId !== ch.depotId) continue;
        ds.push({
          id: Number(b.id),
          ngay: String(b.date ?? ""),
          luc: b.created?.createdAt ? new Date(b.created.createdAt * 1000).toISOString() : null,
          type: Number(b.type) || 0,
          mode: Number(b.mode) || 0,
          depotId: Number(b.depotId) || 0,
          nguoiTao: b.created?.name || null,
          doiTac: b.supplier?.name || b.customer?.name || null,
          ghiChu: b.description?.trim() || null,
          tien: Number(b.payment?.amount) || 0,
          sanPham: (b.products ?? []).map((p) => ({
            id: Number(p.id) || 0,
            code: p.code || null,
            name: p.name || "?",
            sl: Number(p.quantity) || 0,
            gia: Number(p.price) || 0,
            tien: Number(p.amount) || 0,
          })),
        });
      }
      next = j.paginator?.next;
      if (!next || !(j.data ?? []).length) break;
    }
  } catch (e) {
    loi = `Không gọi được Nhanh: ${e instanceof Error ? e.message : String(e)}`;
  }
  ds.sort((a, b) => b.ngay.localeCompare(a.ngay) || b.id - a.id);
  const kq = { at: Date.now(), ds, loi };
  if (!loi) cachePhieu.set(ch.khoa, kq);
  return kq;
}
