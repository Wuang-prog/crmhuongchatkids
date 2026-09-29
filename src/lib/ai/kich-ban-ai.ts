import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { kichBanCham } from "@/db/schema";
import { chiPhiUsd, clientClaude, MODEL_AI } from "@/lib/ai/claude";
import { khoaHangLoat } from "@/lib/ai/ban-ghi";
import { MOC_KICH_BAN, type NoiDungMoc } from "@/lib/kich-ban-cham";

// ════════════════════════════════════════════════════════════════════════════
// AI SOẠN KỊCH BẢN CHĂM THEO SẢN PHẨM (28/09/2026 — chủ: "kịch bản câu hỏi theo sản phẩm
// hãy bảo AI đọc phân tích và đưa ra câu hỏi").
//
// Danh mục Nhanh KHÔNG có mô tả / hướng dẫn sử dụng (301 sản phẩm, 0 mô tả — đo 28/09).
// Nên AI đọc những gì CRM thật sự có:
//   1. tên sản phẩm bán chạy (gom nhóm biến thể: "Canxi Hàn", "Canxi hàn gói lẻ"…);
//   2. tin nhắn nhanh của shop (liều dùng, cách dùng đã soạn sẵn);
//   3. cách NHÂN VIÊN đã hướng dẫn khách (tin shop + ghi chú có nhắc sản phẩm);
//   4. tin KHÁCH nhắn trong 30 ngày sau khi nhận đúng sản phẩm đó (khó uống, táo bón…);
//   5. hướng dẫn sử dụng admin dán vào (nếu có) — nguồn ưu tiên.
// Kết quả lưu CHƯA DUYỆT: admin đọc, sửa, tick duyệt mới tới tay nhân viên.
// ════════════════════════════════════════════════════════════════════════════

export type NhomSanPham = { ten: string; tuKhoa: string[]; sanPham: string[]; soDon: number };

const BOI_CANH = `Bạn hỗ trợ đội chăm sóc khách hàng (CSKH) của một shop Việt Nam bán sản phẩm dinh dưỡng cho mẹ và bé (canxi, vitamin D3K2, gạc hươu, nước ép, men vi sinh, hồng sâm…) qua Facebook Messenger. Sau khi khách nhận hàng, CSKH hỏi thăm ở các mốc 3, 7, 15, 30, 45 và 60 ngày.`;

/** Top sản phẩm đã giao 90 ngày (tên trên đơn). */
async function topSanPham(projectId: number) {
  const r = await db.execute<{ ten: string; so_don: number }>(sql`
    select coalesce(p->>'name', p->>'productName') as ten, count(*)::int as so_don
    from shipping_orders s
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s.raw_response->'products') = 'array' then s.raw_response->'products' else '[]'::jsonb end) p
    where s.project_id = ${projectId} and s.status = 'da_giao' and s.is_mock = false
      and s.shipped_at > now() - interval '90 days'
    group by 1 having coalesce(p->>'name', p->>'productName') is not null
    order by 2 desc limit 60`);
  return r.rows;
}

const SCHEMA_NHOM = {
  type: "object",
  properties: {
    nhom: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ten: { type: "string" },
          tuKhoa: { type: "array", items: { type: "string" } },
          sanPham: { type: "array", items: { type: "string" } },
        },
        required: ["ten", "tuKhoa", "sanPham"],
        additionalProperties: false,
      },
    },
  },
  required: ["nhom"],
  additionalProperties: false,
} as const;

/**
 * Bước 1: AI gom sản phẩm bán chạy thành NHÓM cần kịch bản riêng (bỏ quà tặng, hàng
 * không phải để dùng). Bỏ nhóm đã có kịch bản khớp.
 */
export async function aiGomNhomSanPham(projectId: number): Promise<{ nhom: NhomSanPham[]; usd: number }> {
  const [sp, daCo] = await Promise.all([
    topSanPham(projectId),
    db.select({ ten: kichBanCham.ten, tuKhoa: kichBanCham.tuKhoa }).from(kichBanCham).where(sql`${kichBanCham.projectId} = ${projectId}`),
  ]);
  if (sp.length === 0) return { nhom: [], usd: 0 };
  const client = await clientClaude();
  const m = await client.beta.messages.create({
    model: MODEL_AI,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `${BOI_CANH}

Bạn nhận danh sách tên sản phẩm trên đơn đã giao (kèm số đơn). Hãy gom thành các NHÓM cần kịch bản chăm sóc riêng (cùng một loại sản phẩm, cách dùng giống nhau — gộp các biến thể như "gói lẻ", "(KM)", mã vị). Bỏ quà tặng / đồ chơi / hàng không dùng để ăn uống. Tối đa 12 nhóm, nhóm bán nhiều trước.
Mỗi nhóm: ten (ngắn, dễ hiểu), tuKhoa (2–5 từ khoá xuất hiện trong tên sản phẩm để máy tự khớp, viết thường, có dấu như trong tên; từ khoá phải đủ riêng để không khớp nhầm nhóm khác), sanPham (các tên sản phẩm thuộc nhóm, chép nguyên văn).`,
    messages: [
      {
        role: "user",
        content: `SẢN PHẨM (số đơn · tên)\n${sp.map((x) => `${x.so_don} · ${x.ten}`).join("\n")}\n\nKỊCH BẢN ĐÃ CÓ (không cần tạo lại nhóm trùng)\n${daCo.map((k) => `- ${k.ten}: ${k.tuKhoa.join(", ")}`).join("\n") || "(chưa có)"}`,
      },
    ],
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA_NHOM } },
  });
  if (m.stop_reason === "refusal") throw new Error("AI từ chối gom nhóm.");
  let text = "";
  for (const b of m.content) if (b.type === "text") text += b.text;
  const j = JSON.parse(text) as { nhom: Omit<NhomSanPham, "soDon">[] };
  const soDonTheoTen = new Map(sp.map((x) => [x.ten, Number(x.so_don)]));
  const nhom = (j.nhom ?? [])
    .map((n) => ({
      ...n,
      tuKhoa: n.tuKhoa.map((t) => t.trim().toLowerCase()).filter(Boolean),
      soDon: n.sanPham.reduce((t, s) => t + (soDonTheoTen.get(s) ?? 0), 0),
    }))
    .filter((n) => n.tuKhoa.length > 0)
    .sort((a, b) => b.soDon - a.soDon);
  return { nhom, usd: chiPhiUsd(m.usage, false) };
}

const SCHEMA_KICH_BAN = {
  type: "object",
  properties: {
    theoMoc: {
      type: "object",
      properties: Object.fromEntries(
        MOC_KICH_BAN.map((m) => [
          String(m),
          {
            type: "object",
            properties: {
              cauHoi: { type: "array", items: { type: "string" } },
              tinNhan: { type: "string" },
            },
            required: ["cauHoi", "tinNhan"],
            additionalProperties: false,
          },
        ]),
      ),
      required: MOC_KICH_BAN.map(String),
      additionalProperties: false,
    },
    canDuyet: { type: "array", items: { type: "string" } },
  },
  required: ["theoMoc", "canDuyet"],
  additionalProperties: false,
} as const;

/** Mẫu LIKE cho từ khoá (ILIKE %kw%). */
const mau = (tuKhoa: string[]) => sql.join(tuKhoa.map((t) => sql`${`%${t}%`}`), sql`, `);

/** Gom bằng chứng thật về một nhóm sản phẩm để AI đọc. */
async function bangChung(projectId: number, tuKhoa: string[]) {
  const pat = mau(tuKhoa);
  const [mauTin, tinShop, tinKhach, ghiChu] = await Promise.all([
    db.execute<{ tieu_de: string; noi_dung: string }>(sql`
      select tieu_de, noi_dung from tin_nhan_nhanh
      where project_id = ${projectId} and (tieu_de ilike any(array[${pat}]) or noi_dung ilike any(array[${pat}]))
      limit 25`),
    db.execute<{ noi_dung: string }>(sql`
      select m.noi_dung from conversation_messages m join conversations c on c.id = m.conversation_id
      where c.project_id = ${projectId} and not m.tu_khach and m.gui_luc > now() - interval '90 days'
        and m.noi_dung ilike any(array[${pat}]) and length(m.noi_dung) between 15 and 800
      order by m.gui_luc desc limit 400`),
    // Tin KHÁCH trong 30 ngày sau khi NHẬN đúng sản phẩm này — phản hồi dùng thật.
    db.execute<{ noi_dung: string }>(sql`
      with don as (
        select distinct s.lead_id, s.shipped_at from shipping_orders s
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(s.raw_response->'products') = 'array' then s.raw_response->'products' else '[]'::jsonb end) p
        where s.project_id = ${projectId} and s.status = 'da_giao' and s.shipped_at > now() - interval '120 days'
          and coalesce(p->>'name', p->>'productName') ilike any(array[${pat}])
        limit 600)
      select m.noi_dung from don d
      join conversations c on c.lead_id = d.lead_id
      join conversation_messages m on m.conversation_id = c.id
      where m.tu_khach and m.gui_luc between d.shipped_at and d.shipped_at + interval '30 days'
        and length(coalesce(m.noi_dung, '')) >= 6
      order by m.gui_luc desc limit 250`),
    db.execute<{ content: string }>(sql`
      select a.content from lead_activities a join leads l on l.id = a.lead_id
      where l.project_id = ${projectId} and a.user_id is not null and a.type in ('note', 'cham_soc')
        and a.content ilike any(array[${pat}]) and a.created_at > now() - interval '120 days'
      order by a.created_at desc limit 80`),
  ]);
  // Bỏ tin shop gửi hàng loạt (CTKM) — không phải hướng dẫn riêng.
  const dem = new Map<string, number>();
  for (const t of tinShop.rows) dem.set(khoaHangLoat(t.noi_dung), (dem.get(khoaHangLoat(t.noi_dung)) ?? 0) + 1);
  const shop = [...new Set(tinShop.rows.map((t) => t.noi_dung.replace(/\s+/g, " ").trim()))]
    .filter((t) => (dem.get(khoaHangLoat(t)) ?? 0) < 5)
    .slice(0, 60);
  return {
    mauTin: mauTin.rows,
    shop,
    khach: [...new Set(tinKhach.rows.map((t) => t.noi_dung.replace(/\s+/g, " ").trim()))].slice(0, 200),
    ghiChu: [...new Set(ghiChu.rows.map((g) => g.content.replace(/\s+/g, " ").trim()))].slice(0, 60),
  };
}

/**
 * Bước 2: AI soạn kịch bản D3/D7/D15/D30/D45/D60 cho một nhóm → lưu CHƯA DUYỆT. Trả id kịch bản.
 * `huongDan` = hướng dẫn sử dụng admin dán (nguồn ưu tiên, đã duyệt).
 */
export async function aiSoanKichBan(opts: {
  projectId: number;
  ten: string;
  tuKhoa: string[];
  sanPham: string[];
  huongDan?: string;
}): Promise<{ id: number; canDuyet: string[]; usd: number }> {
  const bc = await bangChung(opts.projectId, opts.tuKhoa);
  const client = await clientClaude();
  const stream = client.beta.messages.stream({
    model: MODEL_AI,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `${BOI_CANH}

Nhiệm vụ: soạn KỊCH BẢN CHĂM SÓC SAU GIAO cho một nhóm sản phẩm, cho 6 mốc 3 / 7 / 15 / 30 / 45 / 60 ngày sau khi khách nhận hàng. Đọc kỹ dữ liệu thật được cung cấp: hướng dẫn sử dụng (nếu có — ưu tiên tuyệt đối), tin nhắn nhanh của shop, cách nhân viên đã hướng dẫn khách, và những gì KHÁCH đã nhắn sau khi nhận hàng (thắc mắc, khó khăn, phản ứng hay gặp).

Mỗi mốc gồm:
- cauHoi: 2–4 câu hỏi CSKH cần hỏi, đúng trọng tâm của mốc đó với nhóm sản phẩm này:
  · 3 ngày: đã nhận/đã bắt đầu dùng chưa, dùng đúng cách chưa, có cần gửi lại hướng dẫn không;
  · 7 ngày: bé có dễ uống/dễ dùng không, có biểu hiện gì cần trao đổi (đúng những điều khách thật hay hỏi), có dùng đều không;
  · 15 ngày: cảm nhận, sự thuận tiện, vướng mắc, sắp hết chưa (nhắc nhẹ đợt tiếp, không ép mua);
  · 30 ngày: đánh giá sau 1 tháng (ăn, ngủ, tiêu hoá… đúng nhóm sản phẩm), hàng sắp hết — gợi ý dùng tiếp liệu trình;
  · 45 ngày: đã dùng hết chưa, nhắc tái mua nhẹ nhàng, nhắc ưu đãi hạng thành viên nếu có (không bịa % giảm);
  · 60 ngày: tổng kết 2 tháng, mời liệu trình dài hơn hoặc sản phẩm đi kèm hợp lý, xin phản hồi / đánh giá.
- tinNhan: MỘT tin nhắn mẫu (2–4 câu) CSKH có thể gửi luôn, giọng thân mật lễ phép (xưng "em", gọi "chị"/"mẹ"), dùng {ten} cho tên khách.

RÀNG BUỘC:
- KHÔNG bịa công dụng, không hứa hiệu quả y khoa, không chẩn đoán. Nếu khách có biểu hiện bất thường → khuyên dừng và hỏi ý kiến bác sĩ.
- KHÔNG bịa liều dùng / cách dùng. Chỉ nêu liều khi có trong hướng dẫn sử dụng hoặc tin nhắn nhanh; không có thì viết "[liều dùng]" để admin điền.
- canDuyet: liệt kê những điểm admin CẦN KIỂM TRA trước khi duyệt (thông tin lấy từ tin nhắn nhân viên chưa chắc chính thức, chỗ để trống, v.v.).
Tiếng Việt có dấu.`,
    messages: [
      {
        role: "user",
        content: [
          `NHÓM: ${opts.ten}`,
          `SẢN PHẨM: ${opts.sanPham.join("; ")}`,
          `HƯỚNG DẪN SỬ DỤNG ĐÃ DUYỆT (admin dán):\n${opts.huongDan?.trim() || "(không có)"}`,
          `TIN NHẮN NHANH CỦA SHOP liên quan:\n${bc.mauTin.map((m) => `- [${m.tieu_de}] ${m.noi_dung.replace(/\s+/g, " ").slice(0, 500)}`).join("\n") || "(không có)"}`,
          `NHÂN VIÊN ĐÃ NHẮN/HƯỚNG DẪN KHÁCH (trích):\n${bc.shop.map((t) => `- ${t.slice(0, 300)}`).join("\n") || "(không có)"}`,
          `GHI CHÚ CỦA NHÂN VIÊN (trích):\n${bc.ghiChu.map((t) => `- ${t.slice(0, 300)}`).join("\n") || "(không có)"}`,
          `KHÁCH NHẮN TRONG 30 NGÀY SAU KHI NHẬN HÀNG (trích):\n${bc.khach.map((t) => `- ${t.slice(0, 250)}`).join("\n") || "(không có)"}`,
        ].join("\n\n"),
      },
    ],
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA_KICH_BAN } },
  });
  const m = await stream.finalMessage();
  if (m.stop_reason === "refusal") throw new Error("AI từ chối soạn kịch bản cho nhóm này.");
  if (m.stop_reason === "max_tokens") throw new Error("AI viết quá dài — thử lại.");
  let text = "";
  for (const b of m.content) if (b.type === "text") text += b.text;
  const j = JSON.parse(text) as { theoMoc: Record<string, NoiDungMoc>; canDuyet: string[] };

  const [r] = await db
    .insert(kichBanCham)
    .values({
      projectId: opts.projectId,
      ten: `${opts.ten} (AI soạn)`,
      tuKhoa: opts.tuKhoa,
      thuTu: 50,
      theoMoc: j.theoMoc,
      // CHƯA DUYỆT — admin đọc, sửa, tick duyệt mới tới tay nhân viên.
      daDuyet: false,
    })
    .returning({ id: kichBanCham.id });
  return { id: r.id, canDuyet: j.canDuyet ?? [], usd: chiPhiUsd(m.usage, false) };
}
