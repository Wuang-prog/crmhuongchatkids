import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { linkHopThuFacebook } from "@/lib/lien-ket-hoi-thoai";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { aiTamTat, chuCua, clientClaude, laLoiHetCredit } from "@/lib/ai/claude";
import { cauHinhHoiAi } from "@/lib/ai/hoi-ai";
import { chiPhiHoiAi } from "@/lib/ai/hoi-ai-thuan";
import { dungBanGhi, timTinHangLoat, type TinBanGhi } from "@/lib/ai/ban-ghi";
import { cheSoDai } from "@/lib/ai/de-xuat-thuan";
import { docDinhKem } from "@/lib/media-tin";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { cteMapThe, THE_CHUAN } from "@/lib/the-pancake-nguoi";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { xemZaloOA } from "@/lib/quyen-zalo-oa";
import { homNayVn } from "@/lib/ky-loc";
import { cuaSoNhan, docKetQuaAi, laTiemNang, NGUONG_CAO, NGUONG_TIEM_NANG, thongBaoTiemNang, TINH_TRANG, type CuaSoNhan } from "@/lib/inbox-tiem-nang-thuan";

// ════════════════════════════════════════════════════════════════════════════
// KHÁCH INBOX CÓ KHẢ NĂNG RA ĐƠN (03/12/2026 — chủ: "rà soát lại tất cả những inbox trên hộp thư xem khách
// nào có khả năng ra đơn thì đưa vào phần tăng doanh thu cùng SIMI. Nhắc các bạn sale phải chăm lại các khách đó").
//
// · MÁY chọn hội thoại: khách có nhắn trong 30 ngày, KHÔNG có đơn (cùng SĐT) lên từ lúc khách bắt đầu nhắn,
//   hội thoại đã lặng ≥ 2 giờ, chưa đọc hoặc khách đã nhắn thêm từ lần đọc trước.
// · SIMI (model cấu hình SIMI) đọc 40 tin gần nhất, đã che dãy số dài (SĐT) và rút gọn tin gửi hàng loạt; chấm
//   điểm + lý do + câu nhắn gợi ý. Chạy trong cron ai-phan-tich (5 phút/lần, ~4 phút mỗi lượt).
// · Tự đổi trạng thái: có đơn → ra_don; nhân viên nhắn / gọi / ghi chú sau lúc SIMI đọc → da_cham.
// · Nhắc: mỗi người mỗi ngày một thông báo đẩy (8–20h) khi còn khách tiềm năng chưa chăm; khách chưa ai nhận
//   → admin + QL job.
// ════════════════════════════════════════════════════════════════════════════

const SO_TIN = 40;
const MOI_YEU_CAU = 8;
const SONG_SONG = 4;
const DAI_BAN_GHI = 5000;

const s9 = (a: string) => sql.raw(`right(regexp_replace(coalesce(${a}.phone, ''), '[^0-9]', '', 'g'), 9)`);

/** Có đơn (cùng SĐT trong job, không huỷ) lên từ mốc `tu` — alias hội thoại `c`. */
const coDonTu = (tu: SQL) => sql`exists (
  select 1 from leads l join leads l2 on l2.project_id = l.project_id and ${s9("l2")} = ${s9("l")}
    join shipping_orders o on o.lead_id = l2.id
  where l.id = c.lead_id and coalesce(l.phone, '') <> '' and o.is_mock = false
    and o.status::text <> 'huy' and o.created_at >= ${tu})`;

/** Hội thoại cần SIMI đọc (mới nhất trước). */
async function hoiThoaiCanDoc(projectId: number, gioiHan: number): Promise<{ id: number; cuoiKh: Date }[]> {
  const r = await db.execute<{ id: number; cuoi_kh: string }>(sql`
    with m as (
      select m.conversation_id as cid,
             max(m.gui_luc) filter (where m.tu_khach) as cuoi_kh,
             min(m.gui_luc) filter (where m.tu_khach) as dau_kh,
             max(m.gui_luc) as cuoi
      from conversations c join conversation_messages m on m.conversation_id = c.id
      where c.project_id = ${projectId} and c.tin_cuoi_at > now() - interval '30 days'
        and m.gui_luc > now() - interval '30 days'
      group by 1
    )
    select c.id, m.cuoi_kh
    from m join conversations c on c.id = m.cid
    left join inbox_tiem_nang t on t.conversation_id = c.id
    where m.cuoi_kh is not null and m.cuoi < now() - interval '2 hours'
      and (t.conversation_id is null or t.tin_khach_cuoi_at < m.cuoi_kh)
      and not ${coDonTu(sql`m.dau_kh - interval '1 day'`)}
    order by m.cuoi_kh desc
    limit ${gioiHan}`);
  return r.rows.map((x) => ({ id: Number(x.id), cuoiKh: new Date(x.cuoi_kh) }));
}

function chuDinhKem(raw: unknown): string {
  const phan: string[] = [];
  for (const k of docDinhKem(raw)) {
    if (k.kieu === "anh") phan.push(k.video ? "[video]" : "[ảnh]");
    else if (k.kieu === "the") phan.push(`[${k.nhan}${k.tieuDe ? `: ${k.tieuDe}` : ""}${k.mo ? ` — ${k.mo.slice(0, 160)}` : ""}]`);
    else if (k.kieu === "chu") phan.push(`[${k.noiDung.slice(0, 120)}]`);
  }
  return phan.join(" ");
}

type HoiThoaiDoc = { id: number; page: string | null; banGhi: string };

async function docBanGhi(ids: number[]): Promise<HoiThoaiDoc[]> {
  if (ids.length === 0) return [];
  const r = await db.execute<{
    conversation_id: number;
    tu_khach: boolean;
    noi_dung: string | null;
    dinh_kem: unknown;
    gui_luc: string;
    nv: string | null;
    page: string | null;
  }>(sql`
    select x.* from (
      select m.conversation_id, m.tu_khach, m.noi_dung, m.dinh_kem, m.gui_luc, u.display_name as nv, ca.ten as page,
             row_number() over (partition by m.conversation_id order by m.gui_luc desc) as rn
      from conversation_messages m
      join conversations c on c.id = m.conversation_id
      left join channel_accounts ca on ca.id = c.channel_account_id
      left join users u on u.id = m.gui_boi
      where m.conversation_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
        and m.gui_luc > now() - interval '45 days'
    ) x where x.rn <= ${SO_TIN}`);
  const tin: TinBanGhi[] = [];
  const page = new Map<number, string | null>();
  for (const x of r.rows) {
    const dk = x.dinh_kem ? chuDinhKem(x.dinh_kem) : "";
    const nd = [x.noi_dung?.trim() ?? "", dk].filter(Boolean).join(" ");
    page.set(Number(x.conversation_id), x.page);
    tin.push({
      conversationId: Number(x.conversation_id),
      tuKhach: x.tu_khach,
      noiDung: nd ? cheSoDai(nd) : null,
      coDinhKem: false,
      guiLuc: new Date(x.gui_luc),
      nhanVien: x.nv,
    });
  }
  const hangLoat = timTinHangLoat(tin, 4);
  return ids.map((id) => {
    let bg = dungBanGhi(
      tin.filter((t) => t.conversationId === id),
      hangLoat,
    );
    if (bg.length > DAI_BAN_GHI) bg = "…\n" + bg.slice(-DAI_BAN_GHI);
    return { id, page: page.get(id) ?? null, banGhi: bg };
  });
}

const SCHEMA = {
  type: "object",
  properties: {
    khach: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ma: { type: "integer" },
          diem: { type: "integer" },
          tinhTrang: { type: "string", enum: [...TINH_TRANG] },
          sanPham: { type: "string" },
          lyDo: { type: "string" },
          tinGoiY: { type: "string" },
          coSdt: { type: "boolean" },
        },
        required: ["ma", "diem", "tinhTrang", "sanPham", "lyDo", "tinGoiY", "coSdt"],
        additionalProperties: false,
      },
    },
  },
  required: ["khach"],
  additionalProperties: false,
} as const;

const LOI_DAN = `Bạn là SIMI, trợ lý bán hàng của shop Hương Chất Kids (sản phẩm dinh dưỡng cho mẹ và bé; job HC COS bán mỹ phẩm). Bạn đọc các hội thoại inbox page / Zalo của khách CHƯA có đơn hàng, để tìm khách có khả năng ra đơn nếu nhân viên chăm lại.

Với MỖI hội thoại (mã "ma"), trả:
- diem 0–100: khả năng khách đặt hàng nếu nhân viên nhắn / gọi lại trong vài ngày tới.
  80–100: khách đã hỏi giá / cách dùng / phí ship / còn hàng, đã cho SĐT hoặc địa chỉ, hẹn "để chị hỏi chồng", "mai chị lấy", hoặc shop chưa trả lời câu hỏi mua hàng của khách.
  60–79: khách quan tâm rõ một sản phẩm, hỏi thông tin nhưng chưa ngỏ ý mua.
  30–59: hỏi chung chung, phản hồi nhạt.
  0–29: chỉ thả cảm xúc / chào / "ok", bấm quảng cáo rồi im lặng không hỏi gì, tin gửi hàng loạt, spam, hỏi việc khác.
- tinhTrang: dang_can_tu_van (đang tìm hiểu) · cho_chot (đã gần quyết, chỉ cần chốt) · da_mua (hội thoại cho thấy đã chốt / đã lên đơn / đã nhận hàng — không cần chăm để ra đơn) · tu_choi (khách nói không mua, chê đắt và dừng, đã mua chỗ khác) · khong_lien_quan.
- sanPham: sản phẩm khách quan tâm (theo đúng chữ trong hội thoại, ngắn), không rõ thì "".
- lyDo: 1 câu cho nhân viên biết vì sao nên chăm khách này và khách đang vướng gì (ví dụ "Hỏi giá canxi cho bé 3 tuổi, shop báo giá xong khách im — có thể chê giá hoặc chưa rõ cách dùng").
- tinGoiY: 1–3 câu nhân viên có thể nhắn lại khách ngay (xưng "em", gọi "chị"/"mẹ"/"anh" theo hội thoại), nối tiếp đúng chỗ đang dở, nhẹ nhàng, không vồ vập.
- coSdt: khách đã gửi số điện thoại trong hội thoại (chỗ ghi "[số]").

QUY TẮC:
- Chỉ dựa vào hội thoại. KHÔNG bịa giá, khuyến mãi, quà tặng, công dụng, liều dùng. Không nói sản phẩm chữa bệnh. Cần nói giá / ưu đãi thì viết "[giá]" / "[ưu đãi]" để nhân viên điền.
- "[Tin gửi hàng loạt]" là tin quảng cáo shop gửi mọi khách, không phải khách quan tâm.
- Trả đủ mọi mã được đưa, mỗi mã một lần. Không markdown.`;

let dangChay = false;

type KetQuaLo = { soDoc: number; soTiemNang: number; usd: number };

async function docMotYeuCau(projectId: number, ds: HoiThoaiDoc[], cuoiKh: Map<number, Date>, model: string): Promise<KetQuaLo> {
  const coNoiDung = ds.filter((h) => h.banGhi.trim());
  // Hội thoại không còn chữ nào (chỉ tin đã quá 45 ngày) — ghi điểm 0 để khỏi chọn lại.
  const rong = ds.filter((h) => !h.banGhi.trim());
  for (const h of rong) await luu(projectId, h.id, cuoiKh.get(h.id)!, { diem: 0, tinhTrang: "khong_lien_quan", sanPham: "", lyDo: "", tinGoiY: "", coSdt: false }, null, 0);
  if (coNoiDung.length === 0) return { soDoc: rong.length, soTiemNang: 0, usd: 0 };
  const client = await clientClaude();
  const duPhong = model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const m = await client.beta.messages.create({
    model,
    max_tokens: 4000,
    ...duPhong,
    system: [{ type: "text", text: LOI_DAN, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: coNoiDung.map((h) => `=== Hội thoại ma=${h.id}${h.page ? ` · page ${h.page}` : ""} ===\n${h.banGhi}`).join("\n\n"),
      },
    ],
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
  });
  const usd = chiPhiHoiAi(model, {
    vao: m.usage.input_tokens,
    ra: m.usage.output_tokens,
    docCache: m.usage.cache_read_input_tokens ?? 0,
    ghiCache: m.usage.cache_creation_input_tokens ?? 0,
  });
  if (m.stop_reason === "refusal") return { soDoc: rong.length, soTiemNang: 0, usd };
  let kq: ReturnType<typeof docKetQuaAi> = [];
  try {
    kq = docKetQuaAi(JSON.parse(chuCua(m.content)), new Set(coNoiDung.map((h) => h.id)));
  } catch {
    kq = [];
  }
  const moiCai = kq.length ? usd / kq.length : 0;
  let soTiemNang = 0;
  for (const k of kq) {
    await luu(projectId, k.ma, cuoiKh.get(k.ma)!, k, model, moiCai);
    if (laTiemNang(k)) soTiemNang++;
  }
  return { soDoc: rong.length + kq.length, soTiemNang, usd };
}

async function luu(
  projectId: number,
  id: number,
  cuoiKh: Date,
  k: { diem: number; tinhTrang: string; sanPham: string; lyDo: string; tinGoiY: string; coSdt: boolean },
  model: string | null,
  usd: number,
) {
  await db.execute(sql`
    insert into inbox_tiem_nang (conversation_id, project_id, tin_khach_cuoi_at, diem, tinh_trang, san_pham, ly_do, tin_goi_y, co_sdt, model, chi_phi_usd)
    values (${id}, ${projectId}, ${cuoiKh}, ${k.diem}, ${k.tinhTrang}, ${k.sanPham || null}, ${k.lyDo || null}, ${k.tinGoiY || null},
            ${k.coSdt}, ${model}, ${usd.toFixed(4)})
    on conflict (conversation_id) do update set
      tin_khach_cuoi_at = excluded.tin_khach_cuoi_at, diem = excluded.diem, tinh_trang = excluded.tinh_trang,
      san_pham = excluded.san_pham, ly_do = excluded.ly_do, tin_goi_y = excluded.tin_goi_y, co_sdt = excluded.co_sdt,
      model = excluded.model, chi_phi_usd = inbox_tiem_nang.chi_phi_usd + excluded.chi_phi_usd, quet_luc = now(),
      -- Khách nhắn thêm = tín hiệu mới: đưa về "chờ chăm" (kể cả đã chăm / bỏ qua trước đó).
      trang_thai = 'cho', xu_ly_luc = null, xu_ly_boi = null`);
}

/** Tự đổi trạng thái: có đơn → ra_don; nhân viên nhắn / gọi / ghi chú sau lúc SIMI đọc → da_cham. */
async function capNhatTrangThai(projectId: number) {
  await db.execute(sql`
    update inbox_tiem_nang t set trang_thai = 'ra_don', xu_ly_luc = now()
    from conversations c
    where c.id = t.conversation_id and t.project_id = ${projectId} and t.trang_thai in ('cho', 'da_cham')
      and ${coDonTu(sql`t.tin_khach_cuoi_at - interval '1 day'`)}`);
  // Tin shop sau lúc đọc: tin gửi qua CRM, hoặc tin ngắn (tin CTKM gửi hàng loạt thường dài hàng trăm chữ).
  await db.execute(sql`
    update inbox_tiem_nang t set trang_thai = 'da_cham', xu_ly_luc = now()
    from conversations c
    where c.id = t.conversation_id and t.project_id = ${projectId} and t.trang_thai = 'cho'
      and (
        exists (select 1 from conversation_messages m where m.conversation_id = c.id and not m.tu_khach and m.gui_luc > t.quet_luc
                  and (m.gui_boi is not null or length(coalesce(m.noi_dung, '')) between 1 and 300))
        or exists (select 1 from lead_activities a where a.lead_id = c.lead_id and a.user_id is not null
                  and a.type in ('goi', 'note', 'cham_soc') and a.created_at > t.quet_luc)
      )`);
}

/**
 * Một lượt (cron ai-phan-tich). Đọc tối đa `giay` giây mỗi job; xong hàng chờ của job thì nhắc người phụ trách.
 */
export async function dayInboxTiemNang(opt: { giay?: number } = {}) {
  if (dangChay) return { boQua: "dang_chay" };
  dangChay = true;
  try {
    const ds = await db.execute<{ id: number; name: string }>(sql`
      select p.id, p.name from projects p
      where exists (select 1 from conversations c where c.project_id = p.id and c.tin_cuoi_at > now() - interval '30 days')
      order by p.id`);
    const ketQua: Record<string, unknown> = {};
    const ch = await cauHinhHoiAi();
    const coAi = ch.coKey && !(await aiTamTat());
    const hetGio = Date.now() + (opt.giay ?? 240) * 1000;
    for (const p of ds.rows) {
      const pid = Number(p.id);
      await capNhatTrangThai(pid);
      const kq = { soDoc: 0, soTiemNang: 0, usd: 0, conCho: false, loi: null as string | null, daBao: 0 };
      if (coAi) {
        while (Date.now() < hetGio) {
          const can = await hoiThoaiCanDoc(pid, MOI_YEU_CAU * SONG_SONG);
          if (can.length === 0) break;
          const cuoiKh = new Map(can.map((x) => [x.id, x.cuoiKh]));
          const hoiThoai = await docBanGhi(can.map((x) => x.id));
          const lo: HoiThoaiDoc[][] = [];
          for (let i = 0; i < hoiThoai.length; i += MOI_YEU_CAU) lo.push(hoiThoai.slice(i, i + MOI_YEU_CAU));
          const xong = await Promise.allSettled(lo.map((l) => docMotYeuCau(pid, l, cuoiKh, ch.model)));
          let loiHet = false;
          for (const x of xong) {
            if (x.status === "fulfilled") {
              kq.soDoc += x.value.soDoc;
              kq.soTiemNang += x.value.soTiemNang;
              kq.usd += x.value.usd;
            } else {
              kq.loi = x.reason instanceof Error ? x.reason.message.slice(0, 200) : String(x.reason);
              if (laLoiHetCredit(x.reason)) loiHet = true;
            }
          }
          if (loiHet || xong.every((x) => x.status === "rejected")) break;
        }
        kq.conCho = (await hoiThoaiCanDoc(pid, 1)).length > 0;
      }
      if (!kq.conCho) kq.daBao = await nhacNguoiPhuTrach(pid, p.name);
      ketQua[p.name] = { ...kq, usd: Number(kq.usd.toFixed(3)) };
    }
    return ketQua;
  } finally {
    dangChay = false;
  }
}

// ── Danh sách + người phụ trách ─────────────────────────────────────────────

export type KhachInbox = {
  id: number;
  kenh: string;
  khach: string;
  page: string | null;
  leadId: number | null;
  sdt: string | null;
  diem: number;
  tinhTrang: string;
  sanPham: string | null;
  lyDo: string | null;
  tinGoiY: string | null;
  coSdt: boolean;
  tinCuoi: string | null;
  tinKhachCuoiAt: string;
  /** Tính lúc đọc (máy chủ): số ngày từ tin khách cuối, khung còn nhắn lại được (lib/inbox-tiem-nang-thuan.ts). */
  soNgay: number;
  cuaSo: CuaSoNhan;
  chuUid: number | null;
  chuTen: string | null;
  trangThai: string;
  /** Link mở hội thoại trên Hộp thư Facebook (null với Zalo). */
  linkFacebook: string | null;
};

/** Mọi khách tiềm năng còn trong 30 ngày của job, kèm người phụ trách (giao → thẻ tên → người giữ khách). */
async function tatCaTiemNang(projectId: number, chiCho: boolean): Promise<KhachInbox[]> {
  const ns = (await docNhanSuBanHang(projectId)).filter((d) => d.dangLam);
  const r = await db.execute<Record<string, unknown>>(sql`
    with ${cteMapThe(ns)}
    select c.id, ca.kenh::text as kenh, ca.external_id as page_ext, c.khach_external_id as khach_ext, coalesce(nullif(btrim(c.khach_ten), ''), l.name, 'Khách') as khach, ca.ten as page,
           c.lead_id, l.phone as sdt, t.diem, t.tinh_trang, t.san_pham, t.ly_do, t.tin_goi_y, t.co_sdt, c.tin_cuoi,
           t.tin_khach_cuoi_at, t.trang_thai,
           coalesce(c.assigned_to,
                    (select mt.uid from unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")} where mt.uid is not null limit 1),
                    l.resale_user_id, l.assigned_to) as chu_uid
    from inbox_tiem_nang t
    join conversations c on c.id = t.conversation_id
    join channel_accounts ca on ca.id = c.channel_account_id
    left join leads l on l.id = c.lead_id
    where t.project_id = ${projectId} and t.diem >= ${NGUONG_TIEM_NANG}
      and t.tinh_trang in ('dang_can_tu_van', 'cho_chot')
      and t.tin_khach_cuoi_at > now() - interval '30 days'
      ${chiCho ? sql`and t.trang_thai = 'cho'` : sql``}`);
  const bayGio = Date.now();
  const uids = [...new Set(r.rows.map((x) => (x.chu_uid == null ? null : Number(x.chu_uid))).filter((x): x is number => x != null))];
  const ten = new Map<number, { ten: string; active: boolean }>();
  if (uids.length) {
    const u = await db.execute<{ id: number; display_name: string; active: boolean }>(sql`
      select id, display_name, active from users where id in (${sql.join(uids.map((i) => sql`${i}`), sql`, `)})`);
    for (const x of u.rows) ten.set(Number(x.id), { ten: x.display_name, active: x.active });
  }
  return r.rows.map((x) => {
    const uid = x.chu_uid == null ? null : Number(x.chu_uid);
    const nguoi = uid != null ? ten.get(uid) : undefined;
    const conLam = nguoi?.active ? uid : null;
    return {
      id: Number(x.id),
      kenh: String(x.kenh),
      linkFacebook: linkHopThuFacebook(String(x.kenh), x.page_ext as string | null, x.khach_ext as string | null)
        ? `/api/hop-thu/mo-facebook?c=${Number(x.id)}`
        : null,
      khach: String(x.khach),
      page: (x.page as string | null) ?? null,
      leadId: x.lead_id == null ? null : Number(x.lead_id),
      sdt: (x.sdt as string | null) ?? null,
      diem: Number(x.diem),
      tinhTrang: String(x.tinh_trang),
      sanPham: (x.san_pham as string | null) ?? null,
      lyDo: (x.ly_do as string | null) ?? null,
      tinGoiY: (x.tin_goi_y as string | null) ?? null,
      coSdt: Boolean(x.co_sdt),
      tinCuoi: ((x.tin_cuoi as string | null) ?? "").replace(/\s+/g, " ").slice(0, 160) || null,
      tinKhachCuoiAt: new Date(x.tin_khach_cuoi_at as string).toISOString(),
      soNgay: Math.floor((bayGio - new Date(x.tin_khach_cuoi_at as string).getTime()) / 86_400_000),
      cuaSo: cuaSoNhan(new Date(x.tin_khach_cuoi_at as string), bayGio),
      chuUid: conLam,
      chuTen: conLam != null ? nguoi!.ten : null,
      trangThai: String(x.trang_thai),
    };
  });
}

const VAI_TRO_THAY_CHUA_NHAN = ["admin", "ql", "cskh", "sale_page"];

/**
 * Danh sách cho người xem: quản lý thấy cả job (lọc `nguoi`: id / "chua" = chưa ai nhận); đội page thấy khách
 * của mình + khách chưa ai nhận; người khác chỉ khách của mình. Zalo OA chỉ khi có quyền xem.
 */
export async function dsKhachInbox(
  projectId: number,
  user: Pick<User, "id" | "role">,
  nguoi?: number | "chua",
): Promise<{ ds: KhachInbox[]; thongKe: { cho: number; daCham: number; raDon: number } }> {
  const [tatCa, zalo] = await Promise.all([tatCaTiemNang(projectId, false), xemZaloOA(user)]);
  const quanLy = user.role === "admin" || user.role === "ql";
  const thay = tatCa.filter((k) => {
    if (k.kenh === "zalo_oa" && !zalo) return false;
    if (quanLy) return nguoi == null ? true : nguoi === "chua" ? k.chuUid == null : k.chuUid === nguoi;
    if (k.chuUid === user.id) return true;
    return k.chuUid == null && VAI_TRO_THAY_CHUA_NHAN.includes(user.role);
  });
  const thongKe = {
    cho: thay.filter((k) => k.trangThai === "cho").length,
    daCham: thay.filter((k) => k.trangThai === "da_cham").length,
    raDon: thay.filter((k) => k.trangThai === "ra_don").length,
  };
  const ds = thay
    .filter((k) => k.trangThai === "cho")
    .sort((a, b) => b.diem - a.diem || b.tinKhachCuoiAt.localeCompare(a.tinKhachCuoiAt))
    .slice(0, 150);
  return { ds, thongKe };
}

/** Bảng theo người cho quản lý: số khách tiềm năng chưa chăm / đã chăm / ra đơn. */
export async function bangInboxTheoNguoi(projectId: number) {
  const tatCa = await tatCaTiemNang(projectId, false);
  const m = new Map<string, { uid: number | null; ten: string; cho: number; cao: number; daCham: number; raDon: number }>();
  for (const k of tatCa) {
    const khoa = k.chuUid == null ? "chua" : String(k.chuUid);
    const d = m.get(khoa) ?? { uid: k.chuUid, ten: k.chuTen ?? "Chưa ai nhận", cho: 0, cao: 0, daCham: 0, raDon: 0 };
    if (k.trangThai === "cho") {
      d.cho++;
      if (k.diem >= NGUONG_CAO) d.cao++;
    } else if (k.trangThai === "da_cham") d.daCham++;
    else if (k.trangThai === "ra_don") d.raDon++;
    m.set(khoa, d);
  }
  return [...m.values()].sort((a, b) => b.cho - a.cho);
}

/** Nhân viên bấm "Đã chăm" / "Bỏ qua" (kiểm quyền ở server action). */
export async function datTrangThaiInbox(conversationId: number, trangThai: "da_cham" | "bo_qua" | "cho", userId: number) {
  await db.execute(sql`
    update inbox_tiem_nang set trang_thai = ${trangThai},
      xu_ly_luc = ${trangThai === "cho" ? null : sql`now()`}, xu_ly_boi = ${trangThai === "cho" ? null : userId}
    where conversation_id = ${conversationId}`);
}

export async function docMotKhachInbox(projectId: number, conversationId: number): Promise<KhachInbox | null> {
  return (await tatCaTiemNang(projectId, false)).find((k) => k.id === conversationId) ?? null;
}

/** Mỗi người một thông báo / ngày (8–20h) khi còn khách tiềm năng chưa chăm. Trả số người được báo. */
async function nhacNguoiPhuTrach(projectId: number, job: string): Promise<number> {
  const gio = Number(new Date(Date.now() + 7 * 3600_000).toISOString().slice(11, 13));
  if (gio < 8 || gio >= 20) return 0;
  const ds = await tatCaTiemNang(projectId, true);
  if (ds.length === 0) return 0;
  const theoNguoi = new Map<number, { n: number; cao: number }>();
  let chuaNhan = 0;
  let chuaNhanCao = 0;
  for (const k of ds) {
    if (k.chuUid == null) {
      chuaNhan++;
      if (k.diem >= NGUONG_CAO) chuaNhanCao++;
      continue;
    }
    const d = theoNguoi.get(k.chuUid) ?? { n: 0, cao: 0 };
    d.n++;
    if (k.diem >= NGUONG_CAO) d.cao++;
    theoNguoi.set(k.chuUid, d);
  }
  const ngay = homNayVn();
  const gui: { userId: number; noiDung: ReturnType<typeof thongBaoTiemNang> }[] = [];
  const khoa = (uid: number) => `inbox-tn:${projectId}:${uid}:${ngay}`;
  const choPhep = async (uid: number) => {
    const r = await db.execute(sql`insert into thong_bao_da_gui (khoa) values (${khoa(uid)}) on conflict do nothing returning khoa`);
    return r.rows.length > 0;
  };
  for (const [uid, d] of theoNguoi) if (await choPhep(uid)) gui.push({ userId: uid, noiDung: thongBaoTiemNang(d.n, d.cao, false, job) });
  if (chuaNhan > 0) {
    const ql = await db.execute<{ id: number }>(sql`
      select u.id from users u where u.active and (u.role = 'admin'
        or (u.role = 'ql' and exists (select 1 from project_members pm where pm.user_id = u.id and pm.project_id = ${projectId})))`);
    for (const x of ql.rows) {
      const uid = Number(x.id);
      if (theoNguoi.has(uid)) continue;
      if (await choPhep(uid)) gui.push({ userId: uid, noiDung: thongBaoTiemNang(chuaNhan, chuaNhanCao, true, job) });
    }
  }
  if (gui.length) await guiThongBao(gui, "viec_hom_nay");
  return gui.length;
}
