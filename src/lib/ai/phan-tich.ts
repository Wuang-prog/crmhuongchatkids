import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aiCauHinh,
  aiPhanTich,
  aiPhanTichHoiThoai,
  conversationMessages,
  conversations,
  users,
} from "@/db/schema";
import { aiTamTat, chiPhiUsd, chuCua, clientClaude, laLoiHetCredit, MODEL_AI } from "@/lib/ai/claude";
import {
  dungBanGhi,
  goiTheoKichThuoc,
  thoiGianPhanHoi,
  timTinHangLoat,
  trungVi,
  type TinBanGhi,
} from "@/lib/ai/ban-ghi";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { chuHoiThoai, dungTraCuu } from "@/lib/nhan-su-ban-hang";

// ════════════════════════════════════════════════════════════════════════════
// PHÂN TÍCH HỘI THOẠI BẰNG AI (28/09/2026 — chủ: "trợ lý AI đọc tất cả tin nhắn khách,
// phân tích cách trả lời, giọng điệu").
//
// Chạy NỀN theo đợt, cron /api/cron/ai-phan-tich đẩy từng bước (mỗi 5 phút):
//   cho       → dựng bản ghi các hội thoại CÓ TRAO ĐỔI HAI CHIỀU trong kỳ, gói ~25 hội thoại
//               /yêu cầu, gửi MỘT batch (Batches API: rẻ 50%, xong trong ≤ 24 giờ, thường
//               < 1 giờ) → dang_chay
//   dang_chay → batch xong thì lưu kết quả đọc từng hội thoại → tong_hop
//   tong_hop  → gom theo sale (thẻ Pancake), tính số liệu bằng máy (thời gian phản hồi, có
//               đơn thật không), rồi vài lượt AI tổng hợp: nhận xét từng sale + giọng điệu
//               shop + câu khách hay hỏi + kinh nghiệm chốt → xong
// Số liệu đếm được (số hội thoại, phút phản hồi, có đơn Nhanh thật) do MÁY tính; AI chỉ
// làm phần đọc hiểu (giọng điệu, cách trả lời, lý do mất khách).
// ════════════════════════════════════════════════════════════════════════════

export const SO_NGAY_PHAN_TICH = 30;

export type KetCuc = "chot_don" | "hen_lai" | "dang_tu_van" | "mat_khach" | "khong_ro";

export type DocHoiThoai = {
  id: number;
  chuDe: string;
  nhuCau: string;
  cauHoi: string[];
  cachTraLoiTot: string[];
  diemCanSua: string[];
  giongDieu: string;
  ketCuc: KetCuc;
  lyDo: string;
  diem: number;
};

export type NhanXetSale = {
  ten: string;
  soHoiThoai: number;
  soChotTheoAi: number;
  soCoDonThat: number;
  phutPhanHoiTrungVi: number | null;
  diemTrungBinh: number | null;
  nhanXet: string;
  diemManh: string[];
  diemYeu: string[];
  goiY: string[];
  cauMauHay: string[];
};

export type CauHoiThuongGap = {
  tieuDe: string;
  cauHoi: string;
  mucDo: "rat_nhieu" | "nhieu" | "thinh_thoang";
  cauTraLoiMau: string;
};

export type KetQuaPhanTich = {
  soHoiThoaiDoc: number;
  theoKetCuc: Record<KetCuc, number>;
  phutPhanHoiTrungVi: number | null;
  theoSale: NhanXetSale[];
  giongDieu: string;
  cauHoiThuongGap: CauHoiThuongGap[];
  kinhNghiemChot: string[];
  loiThuongGap: string[];
};

const KET_CUC: KetCuc[] = ["chot_don", "hen_lai", "dang_tu_van", "mat_khach", "khong_ro"];

// ── Schema JSON cho structured outputs ───────────────────────────────────────────
const chuoi = { type: "string" } as const;
const dsChuoi = { type: "array", items: { type: "string" } } as const;

const SCHEMA_DOC = {
  type: "object",
  properties: {
    hoiThoai: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          chuDe: chuoi,
          nhuCau: chuoi,
          cauHoi: dsChuoi,
          cachTraLoiTot: dsChuoi,
          diemCanSua: dsChuoi,
          giongDieu: chuoi,
          ketCuc: { type: "string", enum: KET_CUC },
          lyDo: chuoi,
          diem: { type: "integer" },
        },
        required: [
          "id",
          "chuDe",
          "nhuCau",
          "cauHoi",
          "cachTraLoiTot",
          "diemCanSua",
          "giongDieu",
          "ketCuc",
          "lyDo",
          "diem",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["hoiThoai"],
  additionalProperties: false,
} as const;

const SCHEMA_SALE = {
  type: "object",
  properties: {
    nhanXet: chuoi,
    diemManh: dsChuoi,
    diemYeu: dsChuoi,
    goiY: dsChuoi,
    cauMauHay: dsChuoi,
  },
  required: ["nhanXet", "diemManh", "diemYeu", "goiY", "cauMauHay"],
  additionalProperties: false,
} as const;

const SCHEMA_TONG = {
  type: "object",
  properties: {
    giongDieu: chuoi,
    cauHoiThuongGap: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tieuDe: chuoi,
          cauHoi: chuoi,
          mucDo: { type: "string", enum: ["rat_nhieu", "nhieu", "thinh_thoang"] },
          cauTraLoiMau: chuoi,
        },
        required: ["tieuDe", "cauHoi", "mucDo", "cauTraLoiMau"],
        additionalProperties: false,
      },
    },
    kinhNghiemChot: dsChuoi,
    loiThuongGap: dsChuoi,
  },
  required: ["giongDieu", "cauHoiThuongGap", "kinhNghiemChot", "loiThuongGap"],
  additionalProperties: false,
} as const;

// ── Prompt ─────────────────────────────────────────────────────────────────────
const BOI_CANH = `Bạn là chuyên gia đào tạo bán hàng online của một shop Việt Nam bán sản phẩm dinh dưỡng cho mẹ và bé (canxi, vitamin D3K2, sữa, men vi sinh…) qua Facebook Messenger. Đội bán hàng gồm nhiều nhân viên trả lời tin nhắn khách (thường là các mẹ). Mục tiêu của shop: tư vấn đúng nhu cầu, giữ giọng thân thiện đáng tin, và chốt được đơn.`;

const HUONG_DAN_DOC = `${BOI_CANH}

Bạn sẽ nhận nhiều hội thoại. Mỗi hội thoại mở đầu bằng dòng "### HT <id>" kèm thông tin hệ thống ghi nhận (thẻ sale phụ trách, và "Kết quả thật": khách có lên đơn trên hệ thống sau hội thoại hay không — đây là sự thật, hãy dùng nó). Các dòng "[Tin gửi hàng loạt]" là tin quảng cáo shop gửi chung cho mọi khách, KHÔNG phải câu trả lời riêng — đừng chấm điểm chúng.

Với MỖI hội thoại, trả về đúng một mục trong "hoiThoai" (id là số sau "HT"):
- chuDe: khách nhắn về chuyện gì (vài từ).
- nhuCau: nhu cầu/tình huống thật của khách (ví dụ "bé 3 tuổi thấp còi, mẹ muốn tăng chiều cao").
- cauHoi: các câu khách hỏi, viết lại NGẮN GỌN và CHUNG (bỏ tên, SĐT, địa chỉ) để gom được với khách khác — ví dụ "Giá bao nhiêu?", "Bé mấy tuổi uống được?". Tối đa 4.
- cachTraLoiTot: những chỗ shop trả lời hay (trích ngắn hoặc mô tả), tối đa 3. Rỗng nếu không có.
- diemCanSua: những chỗ nên làm khác (trả lời chậm, bỏ sót câu hỏi, đưa giá quá sớm, thiếu hỏi thông tin bé, câu cộc lốc, không chốt…), tối đa 3.
- giongDieu: giọng điệu shop trong hội thoại (vài từ, ví dụ "thân mật, xưng em gọi mẹ, nhiều icon").
- ketCuc: chot_don (khách đồng ý mua / đã lên đơn) | hen_lai (khách hẹn sau) | dang_tu_van (còn đang trao đổi) | mat_khach (khách không mua / im lặng sau khi nghe giá / chê) | khong_ro.
- lyDo: vì sao ra kết cục đó (một câu).
- diem: chất lượng tư vấn của shop, 1–10.

Không bịa thông tin không có trong hội thoại. Viết tiếng Việt có dấu.`;

// ── Truy vấn dữ liệu kỳ ─────────────────────────────────────────────────────────
type HoiThoaiKy = {
  id: number;
  nhan: string[] | null;
  tin: TinBanGhi[];
  coDonThat: boolean;
};

async function docHoiThoaiKy(projectId: number, tu: Date, den: Date): Promise<{
  ds: HoiThoaiKy[];
  hangLoat: Set<string>;
}> {
  const rows = await db
    .select({
      conversationId: conversationMessages.conversationId,
      tuKhach: conversationMessages.tuKhach,
      noiDung: conversationMessages.noiDung,
      coDinhKem: sql<boolean>`${conversationMessages.dinhKem} is not null`,
      guiLuc: conversationMessages.guiLuc,
      nhanVien: users.displayName,
    })
    .from(conversationMessages)
    .innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
    .leftJoin(users, eq(users.id, conversationMessages.guiBoi))
    .where(
      and(
        eq(conversations.projectId, projectId),
        gte(conversationMessages.guiLuc, tu),
        lte(conversationMessages.guiLuc, den),
      ),
    );
  const hangLoat = timTinHangLoat(rows);

  const theoHt = new Map<number, TinBanGhi[]>();
  for (const r of rows) {
    let a = theoHt.get(r.conversationId);
    if (!a) theoHt.set(r.conversationId, (a = []));
    a.push(r);
  }
  // Chỉ hội thoại có TRAO ĐỔI HAI CHIỀU (khách nhắn + shop trả lời riêng, không tính tin
  // hàng loạt) — hội thoại chỉ có tin quảng cáo thì không có gì để học.
  const ids = [...theoHt.entries()]
    .filter(([, tin]) => tin.some((t) => t.tuKhach) && thoiGianPhanHoi(tin, hangLoat).length > 0)
    .map(([id]) => id);
  if (ids.length === 0) return { ds: [], hangLoat };

  const meta = await db
    .select({
      id: conversations.id,
      nhan: conversations.nhan,
      // Có đơn Nhanh thật (không huỷ) cho khách này từ đầu kỳ — sự thật để AI học "cách nói
      // nào ra đơn", không để AI tự đoán.
      coDon: sql<boolean>`exists (
        select 1 from shipping_orders s
        where s.lead_id = ${conversations.leadId} and s.is_mock = false
          and s.nhanh_order_id is not null and s.created_at >= ${tu}
          and s.status::text not in ('huy'))`,
    })
    .from(conversations)
    .where(inArray(conversations.id, ids));
  const ds = meta.map((m) => ({
    id: m.id,
    nhan: m.nhan,
    tin: theoHt.get(m.id)!,
    coDonThat: Boolean(m.coDon),
  }));
  return { ds, hangLoat };
}

function dauHoiThoai(h: HoiThoaiKy): string {
  const the = (h.nhan ?? []).join(", ") || "chưa gắn";
  return `### HT ${h.id} · thẻ: ${the} · Kết quả thật: ${h.coDonThat ? "CÓ lên đơn sau hội thoại" : "chưa có đơn"}`;
}

/** Ước tính trước khi chạy: số hội thoại, số yêu cầu, chi phí (USD) — để admin quyết. */
export async function uocTinhPhanTich(projectId: number): Promise<{
  soHoiThoai: number;
  soYeuCau: number;
  chiPhiUsd: number;
}> {
  const den = new Date();
  const tu = new Date(den.getTime() - SO_NGAY_PHAN_TICH * 86_400_000);
  const { ds, hangLoat } = await docHoiThoaiKy(projectId, tu, den);
  let kyTu = 0;
  for (const h of ds) kyTu += dungBanGhi(h.tin, hangLoat).length + 120;
  const goi = goiTheoKichThuoc(ds.map((h) => ({ banGhi: dungBanGhi(h.tin, hangLoat) })));
  // Tiếng Việt ~2,5 ký tự/token; lời dặn ~900 token/yêu cầu (phần lớn được cache); đầu ra
  // ~260 token/hội thoại + suy nghĩ. Cộng ~15 lượt tổng hợp (~40k vào, 4k ra mỗi lượt).
  const tokenVao = kyTu / 2.5 + goi.length * 900;
  const tokenRa = ds.length * 400;
  const batch = (tokenVao * 2.5 + tokenRa * 12.5) / 1_000_000;
  const tongHop = (15 * 40_000 * 5 + 15 * 4_000 * 25) / 1_000_000;
  return {
    soHoiThoai: ds.length,
    soYeuCau: goi.length,
    chiPhiUsd: Math.round((batch + tongHop) * 100) / 100,
  };
}

/** Tạo đợt mới (trạng thái "cho") — cron sẽ gửi batch. */
export async function taoDotPhanTich(projectId: number, userId: number): Promise<number> {
  const den = new Date();
  const tu = new Date(den.getTime() - SO_NGAY_PHAN_TICH * 86_400_000);
  const [r] = await db
    .insert(aiPhanTich)
    .values({ projectId, tuNgay: tu, denNgay: den, taoBoi: userId })
    .returning({ id: aiPhanTich.id });
  return r.id;
}

// ── Bước 1: gửi batch ──────────────────────────────────────────────────────────
async function guiBatch(dot: typeof aiPhanTich.$inferSelect): Promise<void> {
  const { ds, hangLoat } = await docHoiThoaiKy(dot.projectId, dot.tuNgay, dot.denNgay);
  if (ds.length === 0) {
    await db
      .update(aiPhanTich)
      .set({ trangThai: "loi", loi: "Không có hội thoại hai chiều nào trong kỳ." })
      .where(eq(aiPhanTich.id, dot.id));
    return;
  }
  const goi = goiTheoKichThuoc(
    ds.map((h) => ({ id: h.id, banGhi: `${dauHoiThoai(h)}\n${dungBanGhi(h.tin, hangLoat)}` })),
  );
  const client = await clientClaude();
  const batch = await client.messages.batches.create({
    requests: goi.map((g, i) => ({
      custom_id: `d${dot.id}-g${i}`,
      params: {
        model: MODEL_AI,
        max_tokens: 16000,
        // Lời dặn giống hệt nhau ở mọi yêu cầu → cache, chỉ trả 10% cho phần đọc lại.
        system: [{ type: "text", text: HUONG_DAN_DOC, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: g.map((x) => x.banGhi).join("\n\n") }],
        // Việc trích xuất có khuôn: suy nghĩ ít là đủ, đỡ tốn token ra.
        output_config: {
          effort: "low",
          format: { type: "json_schema", schema: SCHEMA_DOC },
        },
      },
    })),
  });
  await db
    .update(aiPhanTich)
    .set({
      trangThai: "dang_chay",
      batchId: batch.id,
      soHoiThoai: ds.length,
      soYeuCau: goi.length,
    })
    .where(eq(aiPhanTich.id, dot.id));
}

// ── Bước 2: nhận kết quả batch ─────────────────────────────────────────────────
function hopLeDoc(x: unknown): x is DocHoiThoai {
  const o = x as DocHoiThoai;
  return (
    !!o &&
    Number.isInteger(o.id) &&
    typeof o.chuDe === "string" &&
    Array.isArray(o.cauHoi) &&
    KET_CUC.includes(o.ketCuc)
  );
}

async function nhanBatch(dot: typeof aiPhanTich.$inferSelect): Promise<void> {
  const client = await clientClaude();
  const b = await client.messages.batches.retrieve(dot.batchId!);
  if (b.processing_status !== "ended") return;

  let vao = 0;
  let ra = 0;
  let usd = 0;
  let loi = 0;
  const ketQua: { conversationId: number; ketQua: DocHoiThoai }[] = [];
  for await (const r of await client.messages.batches.results(dot.batchId!)) {
    if (r.result.type !== "succeeded") {
      loi++;
      continue;
    }
    const m = r.result.message;
    vao += m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0);
    ra += m.usage.output_tokens;
    usd += chiPhiUsd(m.usage, true);
    if (m.stop_reason !== "end_turn") {
      loi++;
      continue;
    }
    try {
      const j = JSON.parse(chuCua(m.content)) as { hoiThoai?: unknown[] };
      for (const x of j.hoiThoai ?? []) {
        if (hopLeDoc(x)) ketQua.push({ conversationId: x.id, ketQua: x });
      }
    } catch {
      loi++;
    }
  }
  // Chỉ nhận id hội thoại có thật (AI có thể đọc nhầm số).
  const idThat = new Set(
    (
      await db
        .select({ id: conversations.id })
        .from(conversations)
        .where(inArray(conversations.id, [...new Set(ketQua.map((k) => k.conversationId))].concat([-1])))
    ).map((r) => r.id),
  );
  const hop = ketQua.filter((k) => idThat.has(k.conversationId));
  for (let i = 0; i < hop.length; i += 500) {
    await db
      .insert(aiPhanTichHoiThoai)
      .values(hop.slice(i, i + 500).map((k) => ({ phanTichId: dot.id, ...k })))
      .onConflictDoNothing();
  }
  await db
    .update(aiPhanTich)
    .set({
      trangThai: "tong_hop",
      tokenVao: sql`${aiPhanTich.tokenVao} + ${vao}`,
      tokenRa: sql`${aiPhanTich.tokenRa} + ${ra}`,
      chiPhiUsd: sql`${aiPhanTich.chiPhiUsd} + ${usd}`,
      loi: loi ? `${loi} yêu cầu lỗi / không đọc được (đã bỏ qua)` : null,
    })
    .where(eq(aiPhanTich.id, dot.id));
}

// ── Bước 3: tổng hợp ───────────────────────────────────────────────────────────
/** Gọi Claude một lượt, trả JSON đã parse (stream vì đầu vào dài). */
async function goiTongHop<T>(
  client: Anthropic,
  heThong: string,
  noiDung: string,
  schema: Record<string, unknown>,
): Promise<{ data: T; usd: number; vao: number; ra: number }> {
  const stream = client.beta.messages.stream({
    model: MODEL_AI,
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    // Bị từ chối nhầm vì bộ lọc an toàn thì Anthropic tự chạy lại bằng model dự phòng.
    fallbacks: "default",
    system: heThong,
    messages: [{ role: "user", content: noiDung }],
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
  });
  const m = await stream.finalMessage();
  if (m.stop_reason === "refusal") throw new Error("AI từ chối tổng hợp (refusal).");
  if (m.stop_reason === "max_tokens") throw new Error("AI viết quá dài (max_tokens).");
  let text = "";
  for (const b of m.content) if (b.type === "text") text += b.text;
  return {
    data: JSON.parse(text) as T,
    usd: chiPhiUsd(m.usage, false),
    vao: m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0),
    ra: m.usage.output_tokens,
  };
}

function tomTat(d: DocHoiThoai): string {
  return JSON.stringify({
    ketCuc: d.ketCuc,
    diem: d.diem,
    nhuCau: d.nhuCau,
    tot: d.cachTraLoiTot,
    sua: d.diemCanSua,
    giong: d.giongDieu,
    lyDo: d.lyDo,
  });
}

/** Lấy mẫu đều, ưu tiên hội thoại chốt đơn (học cái đã bán được). */
function layMau(ds: DocHoiThoai[], toiDa: number): DocHoiThoai[] {
  if (ds.length <= toiDa) return ds;
  const chot = ds.filter((d) => d.ketCuc === "chot_don");
  const khac = ds.filter((d) => d.ketCuc !== "chot_don");
  const nChot = Math.min(chot.length, Math.floor(toiDa / 2));
  const buoc = (a: DocHoiThoai[], n: number) =>
    Array.from({ length: n }, (_, i) => a[Math.floor((i * a.length) / n)]);
  return [...buoc(chot, nChot), ...buoc(khac, Math.min(khac.length, toiDa - nChot))];
}

async function tongHop(dot: typeof aiPhanTich.$inferSelect): Promise<void> {
  const rows = await db
    .select({ id: aiPhanTichHoiThoai.conversationId, kq: aiPhanTichHoiThoai.ketQua })
    .from(aiPhanTichHoiThoai)
    .where(eq(aiPhanTichHoiThoai.phanTichId, dot.id));
  const doc = new Map(rows.map((r) => [r.id, r.kq as DocHoiThoai]));

  // Số liệu MÁY tính: thẻ sale, phút phản hồi, có đơn thật.
  const { ds, hangLoat } = await docHoiThoaiKy(dot.projectId, dot.tuNgay, dot.denNgay);
  const tra = dungTraCuu(await docNhanSuBanHang(dot.projectId));
  const nhanSu = await docNhanSuBanHang(dot.projectId);
  const tenTheoId = new Map(nhanSu.map((n) => [n.id, n.ten]));

  type Nhom = { ten: string; doc: DocHoiThoai[]; phut: number[]; coDon: number };
  const theoSale = new Map<string, Nhom>();
  const phutTatCa: number[] = [];
  const theoKetCuc = Object.fromEntries(KET_CUC.map((k) => [k, 0])) as Record<KetCuc, number>;
  for (const h of ds) {
    const d = doc.get(h.id);
    if (!d) continue;
    theoKetCuc[d.ketCuc]++;
    const phut = thoiGianPhanHoi(h.tin, hangLoat);
    phutTatCa.push(...phut);
    const chu = chuHoiThoai(tra, h.nhan);
    const ten = chu.length ? chu.map((id) => tenTheoId.get(id) ?? "?").join(" + ") : "(chưa gắn thẻ sale)";
    let n = theoSale.get(ten);
    if (!n) theoSale.set(ten, (n = { ten, doc: [], phut: [], coDon: 0 }));
    n.doc.push(d);
    n.phut.push(...phut);
    if (h.coDonThat) n.coDon++;
  }

  const client = await clientClaude();
  let usd = 0;
  let vao = 0;
  let ra = 0;

  // Nhận xét TỪNG SALE (≥ 5 hội thoại mới đủ để nhận xét).
  const nhanXet: NhanXetSale[] = [];
  for (const n of [...theoSale.values()].sort((a, b) => b.doc.length - a.doc.length)) {
    const soChot = n.doc.filter((d) => d.ketCuc === "chot_don").length;
    const diemTb = n.doc.length
      ? Math.round((n.doc.reduce((t, d) => t + d.diem, 0) / n.doc.length) * 10) / 10
      : null;
    const coBan: NhanXetSale = {
      ten: n.ten,
      soHoiThoai: n.doc.length,
      soChotTheoAi: soChot,
      soCoDonThat: n.coDon,
      phutPhanHoiTrungVi: trungVi(n.phut),
      diemTrungBinh: diemTb,
      nhanXet: "",
      diemManh: [],
      diemYeu: [],
      goiY: [],
      cauMauHay: [],
    };
    if (n.doc.length >= 5) {
      const r = await goiTongHop<Omit<NhanXetSale, "ten" | "soHoiThoai" | "soChotTheoAi" | "soCoDonThat" | "phutPhanHoiTrungVi" | "diemTrungBinh">>(
        client,
        `${BOI_CANH}\n\nBạn nhận các bản tóm tắt hội thoại (JSON, mỗi dòng một hội thoại) của MỘT nhân viên bán hàng, kèm số liệu máy đếm. Hãy viết nhận xét để quản lý kèm cặp người này: nhanXet (3–5 câu tổng quát, nói thẳng), diemManh (tối đa 5), diemYeu (tối đa 5, cụ thể, có ví dụ tình huống), goiY (tối đa 5 việc làm ngay), cauMauHay (tối đa 5 câu/cách nói hay của chính người này để cả đội học). Công bằng, dựa trên dữ liệu, không bịa. Tiếng Việt có dấu.`,
        `Nhân viên: ${n.ten}\nSố hội thoại: ${n.doc.length} · AI đánh giá chốt: ${soChot} · có đơn Nhanh thật: ${n.coDon} · phút phản hồi trung vị: ${coBan.phutPhanHoiTrungVi?.toFixed(1) ?? "?"} · điểm tư vấn TB: ${diemTb ?? "?"}\n\n${layMau(n.doc, 300).map(tomTat).join("\n")}`,
        SCHEMA_SALE,
      );
      Object.assign(coBan, r.data);
      usd += r.usd;
      vao += r.vao;
      ra += r.ra;
    }
    nhanXet.push(coBan);
  }

  // Câu hỏi khách: gom trùng bằng máy trước, đưa AI danh sách kèm số lần.
  const demCau = new Map<string, { cau: string; n: number }>();
  for (const d of doc.values())
    for (const c of d.cauHoi) {
      const k = c.normalize("NFC").toLowerCase().replace(/[?.!\s]+/g, " ").trim();
      if (!k) continue;
      const x = demCau.get(k) ?? { cau: c, n: 0 };
      x.n++;
      demCau.set(k, x);
    }
  const cauHay = [...demCau.values()].sort((a, b) => b.n - a.n).slice(0, 250);

  // Mẫu câu nhanh đang có — AI viết câu trả lời mẫu KHÔNG được bịa giá: chỉ dùng giá có ở
  // đây hoặc để chỗ trống [giá].
  const mauCo = await db.execute<{ tieu_de: string; noi_dung: string }>(sql`
    select tieu_de, noi_dung from tin_nhan_nhanh where project_id = ${dot.projectId}
    order by so_lan_dung desc limit 60`);

  const tong = await goiTongHop<{
    giongDieu: string;
    cauHoiThuongGap: CauHoiThuongGap[];
    kinhNghiemChot: string[];
    loiThuongGap: string[];
  }>(
    client,
    `${BOI_CANH}\n\nBạn nhận: (1) tóm tắt nhiều hội thoại của cả đội (JSON mỗi dòng, ưu tiên hội thoại đã chốt đơn), (2) danh sách câu khách hỏi đã gom kèm số lần, (3) mẫu tin nhắn nhanh shop đang dùng. Hãy viết:
- giongDieu: HƯỚNG DẪN GIỌNG ĐIỆU của shop để một trợ lý AI dùng khi soạn câu trả lời gợi ý cho nhân viên: cách xưng hô, độ dài câu, cách dùng icon, cách hỏi thông tin bé, cách báo giá, cách chốt, những điều KHÔNG làm. Viết dạng gạch đầu dòng, 250–450 chữ, rút ra từ những hội thoại BÁN ĐƯỢC HÀNG.
- cauHoiThuongGap: 10–25 câu khách hỏi nhiều nhất (gộp các câu cùng ý), mỗi câu có tieuDe (2–4 chữ, làm phím tắt), cauHoi, mucDo, cauTraLoiMau (câu trả lời mẫu theo đúng giọng shop, có thể dùng {ten} để chèn tên khách; KHÔNG bịa giá/chính sách — chỉ dùng giá có trong mẫu tin nhắn nhanh, không có thì ghi [giá]).
- kinhNghiemChot: 5–10 điều làm cho khách chốt đơn (rút từ dữ liệu).
- loiThuongGap: 5–10 lỗi làm mất khách hay gặp.
Tiếng Việt có dấu.`,
    `(1) TÓM TẮT HỘI THOẠI\n${layMau([...doc.values()], 600).map(tomTat).join("\n")}\n\n(2) CÂU KHÁCH HỎI (số lần)\n${cauHay.map((c) => `${c.n} × ${c.cau}`).join("\n")}\n\n(3) MẪU TIN NHẮN NHANH ĐANG DÙNG\n${mauCo.rows.map((m) => `- ${m.tieu_de}: ${m.noi_dung.replace(/\s+/g, " ").slice(0, 300)}`).join("\n") || "(chưa có)"}`,
    SCHEMA_TONG,
  );
  usd += tong.usd;
  vao += tong.vao;
  ra += tong.ra;

  const ketQua: KetQuaPhanTich = {
    soHoiThoaiDoc: doc.size,
    theoKetCuc,
    phutPhanHoiTrungVi: trungVi(phutTatCa),
    theoSale: nhanXet,
    ...tong.data,
  };
  await db
    .update(aiPhanTich)
    .set({
      trangThai: "xong",
      ketQua,
      xongLuc: new Date(),
      tokenVao: sql`${aiPhanTich.tokenVao} + ${vao}`,
      tokenRa: sql`${aiPhanTich.tokenRa} + ${ra}`,
      chiPhiUsd: sql`${aiPhanTich.chiPhiUsd} + ${usd}`,
    })
    .where(eq(aiPhanTich.id, dot.id));
  // Lần đầu: dùng luôn giọng điệu vừa rút ra cho gợi ý trả lời (admin sửa được).
  await db
    .insert(aiCauHinh)
    .values({ id: 1, giongDieu: tong.data.giongDieu })
    .onConflictDoUpdate({
      target: aiCauHinh.id,
      set: { giongDieu: sql`coalesce(${aiCauHinh.giongDieu}, excluded.giong_dieu)` },
    });
}

/** Cron: đẩy mọi đợt đang dở thêm một bước. Lỗi của đợt nào ghi vào đợt đó. */
export async function dayCacDotPhanTich(): Promise<{ id: number; truoc: string; sau: string }[]> {
  const dot = await db
    .select()
    .from(aiPhanTich)
    .where(inArray(aiPhanTich.trangThai, ["cho", "dang_chay", "tong_hop"]))
    .orderBy(desc(aiPhanTich.id));
  const ra: { id: number; truoc: string; sau: string }[] = [];
  if (await aiTamTat()) return ra;
  for (const d of dot) {
    try {
      if (d.trangThai === "cho") await guiBatch(d);
      else if (d.trangThai === "dang_chay") await nhanBatch(d);
      else if (d.trangThai === "tong_hop") await tongHop(d);
    } catch (e) {
      // Hết credit: giữ nguyên đợt, có credit lại thì cron chạy tiếp, không đánh dấu hỏng.
      if (laLoiHetCredit(e)) break;
      await db
        .update(aiPhanTich)
        .set({
          trangThai: "loi",
          loi: (e instanceof Error ? e.message : String(e)).slice(0, 500),
        })
        .where(eq(aiPhanTich.id, d.id));
    }
    const sau = await db.query.aiPhanTich.findFirst({
      where: eq(aiPhanTich.id, d.id),
      columns: { trangThai: true },
    });
    ra.push({ id: d.id, truoc: d.trangThai, sau: sau?.trangThai ?? "?" });
  }
  return ra;
}

/** Đợt đã xong gần nhất của job (cho trang Trợ lý AI và giọng điệu mặc định). */
export async function dotXongGanNhat(projectId: number) {
  return db.query.aiPhanTich.findFirst({
    where: and(
      eq(aiPhanTich.projectId, projectId),
      eq(aiPhanTich.trangThai, "xong"),
      isNotNull(aiPhanTich.ketQua),
    ),
    orderBy: desc(aiPhanTich.id),
  });
}
