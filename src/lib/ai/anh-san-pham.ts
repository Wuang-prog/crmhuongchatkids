import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { khoKienThuc, khoKienThucAnh } from "@/db/schema";
import { GIONG_TOI_THIEU, moiMucMotAnh, moTaTon, xepTheoVector, type LoaiAnh, type TheSanPham } from "@/lib/ai/hoi-ai-thuan";

// ════════════════════════════════════════════════════════════════════════════
// SIMI SO HÌNH (09/11/2026 — chủ: chỉ gợi ý sản phẩm trong Kho kiến thức, Nhanh chỉ để check tồn).
// Dịch vụ `simi-hinh` (systemd, 127.0.0.1:3010, /srv/apps/simi-hinh, mô hình mở ONNX) biến ảnh thành vector.
// Chỉ so với ảnh của mục Kho kiến thức ĐÃ DUYỆT. Mô hình so hình dáng, KHÔNG đọc chữ: kết quả luôn là gợi ý.
// ════════════════════════════════════════════════════════════════════════════

const DICH_VU = "http://127.0.0.1:3010/vector";
const UNG_VIEN_TOI_DA = 5;
const SO_LAN_LOI_TOI_DA = 3;
/** Đủ chỗ để lọc lại khi nhiều ảnh cùng một mục kho đứng đầu. */
const LAY_TRUOC_KHI_LOC = 40;

/** Dịch vụ so hình không chạy: không tính là lỗi của ảnh, lần sau làm lại. */
export class DichVuHinhLoi extends Error {}

/** Trả null nếu ảnh hỏng; ném DichVuHinhLoi nếu dịch vụ không trả lời. */
async function vectorCua(anh: Uint8Array): Promise<number[] | null> {
  let r: Response;
  try {
    r = await fetch(DICH_VU, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: anh as BodyInit,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new DichVuHinhLoi("Không gọi được dịch vụ so hình.");
  }
  if (r.status === 422) return null;
  if (!r.ok) throw new DichVuHinhLoi(`Dịch vụ so hình trả ${r.status}.`);
  const j = (await r.json()) as { vector?: number[] };
  return j.vector?.length ? j.vector : null;
}

/** Tính vector một ảnh Kho kiến thức, ngay sau khi tải lên hoặc khi cron chạy lại. */
export async function docVectorAnhKho(id: number): Promise<boolean> {
  const a = await db.query.khoKienThucAnh.findFirst({ where: eq(khoKienThucAnh.id, id), columns: { duLieu: true } });
  if (!a) return false;
  const v = await vectorCua(new Uint8Array(Buffer.from(a.duLieu, "base64")));
  await db.execute(sql`
    update kho_kien_thuc_anh set
      vector = ${v ? `{${v.join(",")}}` : null}::real[],
      so_lan_loi = so_lan_loi + ${v ? 0 : 1}
    where id = ${id}`);
  return Boolean(v);
}

export async function docVectorAnhKhoConThieu(soLuong: number): Promise<number> {
  const ds = await db.execute<{ id: number }>(sql`
    select id from kho_kien_thuc_anh
    where vector is null and so_lan_loi < ${SO_LAN_LOI_TOI_DA} and tao_luc < now() - interval '2 minutes'
    limit ${soLuong}`);
  let n = 0;
  for (const d of ds.rows) if (await docVectorAnhKho(d.id)) n++;
  return n;
}

async function chonUngVien(base64: string) {
  const q = await vectorCua(new Uint8Array(Buffer.from(base64, "base64")));
  if (!q) return [];
  const anhKho = await db
    .select({ anhId: khoKienThucAnh.id, khoId: khoKienThucAnh.khoId, ten: khoKienThuc.ten, vector: khoKienThucAnh.vector })
    .from(khoKienThucAnh)
    .innerJoin(khoKienThuc, eq(khoKienThuc.id, khoKienThucAnh.khoId))
    .where(and(eq(khoKienThuc.trangThai, "da_duyet"), isNotNull(khoKienThucAnh.vector)));
  const gop = anhKho.map((x) => ({ ...x, vector: x.vector ?? [] }));
  return moiMucMotAnh(xepTheoVector(gop, q, GIONG_TOI_THIEU, LAY_TRUOC_KHI_LOC), UNG_VIEN_TOI_DA);
}

type UngVien = Awaited<ReturnType<typeof chonUngVien>>[number];

const thanhThe = (x: UngVien): TheSanPham => ({
  ten: x.ten,
  ma: null,
  giaNhanh: null,
  tinhTrangTon: moTaTon(null),
  anh: `/api/kho-kien-thuc/anh/${x.anhId}`,
});

/** Dự phòng không AI: chỉ cần thẻ để nhân viên chọn. */
export async function timTheoAnh(base64: string): Promise<TheSanPham[]> {
  return (await chonUngVien(base64)).map(thanhThe);
}

/** Có AI: kèm dữ liệu ảnh để model so trực tiếp với ảnh nhân viên gửi. */
export async function ungVienCoAnh(base64: string): Promise<{ the: TheSanPham; anh: { media_type: LoaiAnh; data: string } | null }[]> {
  const chon = await chonUngVien(base64);
  const banh = chon.length
    ? await db
        .select({ id: khoKienThucAnh.id, duLieu: khoKienThucAnh.duLieu })
        .from(khoKienThucAnh)
        .where(inArray(khoKienThucAnh.id, chon.map((x) => x.anhId)))
    : [];
  const duLieu = new Map(banh.map((b) => [b.id, b.duLieu]));
  return chon.map((x) => {
    const data = duLieu.get(x.anhId);
    return { the: thanhThe(x), anh: data ? { media_type: "image/jpeg" as const, data } : null };
  });
}
