import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// TÓM TẮT ĐƠN HÀNG THEO KHÁCH — cho các DANH SÁCH (chăm sóc, hàng chờ).
//
// Chị QL báo 26/08/2026: "CRM đang tích hợp được SĐT của khách + tổng số tiền, chưa
// có chi tiết từng đơn hàng của từng khách."
//
// Đúng: trang chi tiết khách đã hiện đủ từng dòng sản phẩm, nhưng các màn DANH SÁCH —
// nơi CSKH thật sự làm việc — chỉ có tên, SĐT và một con số tiền. Gọi chăm mà không
// biết khách đã mua mấy lần, mua gì, lần cuối bao giờ thì không tư vấn được.
//
// HAI DẠNG DỮ LIỆU: đơn nhập đợt cũ dùng `productName`/`productCode`, đơn v3 dùng
// `name`/`code`. Phải đọc cả hai, nếu không khách mua từ 2025 sẽ trống trơn.
// ════════════════════════════════════════════════════════════════════════════

export type TomTatDon = {
  soDon: number;
  /** Ngày đơn gần nhất (ISO) — biết khách im lặng bao lâu. */
  ganNhat: string | null;
  tongCod: number;
  /** Tên sản phẩm đã mua, tối đa 4 loại — đủ để mở lời khi gọi. */
  sanPham: string[];
};

export async function tomTatDonTheoLead(
  leadIds: number[],
): Promise<Map<number, TomTatDon>> {
  const ra = new Map<number, TomTatDon>();
  if (leadIds.length === 0) return ra;

  const r = await db.execute<{
    lead_id: number;
    so_don: number;
    gan_nhat: string | null;
    tong_cod: string | number | null;
    san_pham: string[] | null;
  }>(sql`
    select s.lead_id,
           count(distinct s.id)::int as so_don,
           max(s.created_at) as gan_nhat,
           coalesce(sum(distinct s.cod_amount), 0) as tong_cod,
           (array_agg(distinct ten) filter (where ten is not null))[1:4] as san_pham
    from shipping_orders s
    left join lateral (
      select coalesce(p ->> 'name', p ->> 'productName') as ten
      from jsonb_array_elements(
        case when jsonb_typeof(s.raw_response -> 'products') = 'array'
             then s.raw_response -> 'products' else '[]'::jsonb end
      ) p
    ) sp on true
    where s.lead_id in (${sql.join(
      leadIds.map((i) => sql`${i}`),
      sql`, `,
    )})
    group by s.lead_id
  `);

  for (const x of r.rows) {
    ra.set(Number(x.lead_id), {
      soDon: Number(x.so_don),
      ganNhat: x.gan_nhat ? new Date(x.gan_nhat).toISOString() : null,
      tongCod: Number(x.tong_cod ?? 0),
      sanPham: (x.san_pham ?? []).filter(Boolean),
    });
  }
  return ra;
}
