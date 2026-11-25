import "server-only";
import { and, desc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";
import { leadActivities, leads, shippingOrders, type User } from "@/db/schema";
import { isNhanhV3Configured, mapNhanhStatus, postV3, type NhanhCred } from "@/lib/nhanh";
import { SHIPPING_META, type ShippingStatusValue } from "@/lib/shipping-meta";
import { capNhatHangMotLead } from "@/lib/ho-so-khach";
import { nguonNhanhGhi } from "@/lib/nguon-don-lech";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { ghiChuSua, soSanhDon, tenSpTuDong } from "@/lib/don-nhanh-sua";
import { maTrangThaiNhanh, MA_KET_THUC_NHANH } from "@/lib/nhanh-trang-thai";

// ════════════════════════════════════════════════════════════════════════════
// KÉO TRẠNG THÁI ĐƠN TỪ NHANH VỀ (không chờ webhook)
//
// VÌ SAO CẦN: CRM có sẵn webhook nhận cập nhật trạng thái và nó chạy đúng (05/08/2026
// đã bắn thử: token sai → 401, token đúng → 200, ánh xạ trạng thái chuẩn). Nhưng suốt
// 3 ngày KHÔNG có một request nào từ Nhanh — webhook chỉ bật/tắt được trong trang quản
// trị Nhanh, API v3 không có endpoint nào để đọc hay đặt (đã dò /webhook/list,
// /webhooks/list, /setting/webhook, /webhook/get — đều không tồn tại).
//
// Hệ quả nếu không có gì bù: đơn sale lên nằm mãi ở "chờ xác nhận", sale mất niềm tin
// và quay về lên đơn tay — đúng cái đang xảy ra (đơn 817332273 tạo 31/07 kẹt 5 ngày).
//
// Cách bù: định kỳ hỏi Nhanh trạng thái của những đơn CHƯA kết thúc. Rẻ vì `order/list`
// nhận `filters.ids` — hỏi đúng những đơn cần, không quét cả danh sách theo ngày.
//
// Webhook vẫn giữ nguyên: nếu Nhanh bật lại thì cập nhật tức thì, cron chỉ là lưới đỡ.
// Hai đường ghi cùng một chỗ nên phải cùng logic — dùng chung `apDungTrangThai()`.
// ════════════════════════════════════════════════════════════════════════════

/** Trạng thái ĐÃ KẾT THÚC — không hỏi lại, đơn không đổi nữa. */
const TRANG_THAI_KET = ["da_giao", "huy", "tra_hang"] as const;

/** Số đơn hỏi mỗi lượt gọi Nhanh. Giữ nhỏ để một đơn lỗi không kéo đổ cả mẻ. */
const CO_MOI_ME = 50;

/**
 * Trần đơn mỗi lượt (cron 30 phút) = 10 lời gọi Nhanh. 25/11/2026 — TRƯỚC ĐÂY chỉ hỏi đơn trong
 * 60 ngày, 500 đơn MỚI NHẤT: đơn tự vận chuyển cũ (giao xong mới bấm Thành công trên Nhanh) hay
 * đơn thứ 501 trở đi KHÔNG BAO GIỜ được hỏi lại → lỡ webhook là kẹt mãi. Nay: mọi đơn chưa kết
 * thúc, không giới hạn tuổi; đơn 3 ngày gần đây hỏi mọi lượt, còn lại XOAY VÒNG theo
 * `nhanh_hoi_luc` (đơn lâu chưa hỏi nhất đi trước).
 */
const TRAN_MOI_LUOT = 500;

export type KetQuaDongBoTrangThai = {
  ok: boolean;
  soDonHoi: number;
  soDoiTrangThai: number;
  soGiuNguyen: number;
  /**
   * Đơn Nhanh KHÔNG trả về nữa = đã bị xóa bên đó, trong khi CRM vẫn coi là đơn đang mở.
   * Đếm RIÊNG chứ không gộp vào "giữ nguyên": gộp lại thì một đơn biến mất trông y hệt
   * một đơn bình thường không đổi trạng thái, và không ai biết CRM đang giữ dữ liệu ma.
   * (05/08/2026 gặp thật: đơn 818850926 đã bị xóa trên Nhanh.)
   */
  soKhongConTrenNhanh: number;
  khongConTrenNhanh: string[];
  doiCuThe: { nhanhOrderId: string; tu: string; sang: string }[];
  /** 02/10/2026 — đơn bị SỬA trên Nhanh (dòng SP / giá / COD) và CRM đã cập nhật theo. */
  soSuaTrenNhanh?: number;
  suaCuThe?: string[];
  /** Đọc lại được nguồn Nhanh cho bao nhiêu đơn / trong đó ghi mới bao nhiêu. */
  nguonDaDoc?: number;
  nguonDaGhi?: number;
  loi?: string;
};

/**
 * Ghi trạng thái mới cho một đơn: cập nhật đơn, ghi nhật ký lead, và đánh mốc ngày giao.
 * TÁCH RIÊNG để webhook và cron không bao giờ lệch nhau về hành vi.
 *
 * `coalesce` khi ghi deliveredAt: giữ mốc giao ĐẦU TIÊN — đơn giao lại (-r2, đổi trả)
 * không được đè ngày giao gốc, vì mốc đó là căn cứ lọc chăm sóc lại của resale.
 */
export async function apDungTrangThai(opts: {
  orderId: number;
  leadId: number;
  nhanhOrderId: string;
  trangThaiCu: ShippingStatusValue;
  trangThaiMoi: ShippingStatusValue;
  daCoNgayGiao: boolean;
  raw: unknown;
  nguon: "webhook" | "dong-bo";
}): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    // Nguồn Nhanh đang ghi — lưu lại để đối chiếu với nguồn CRM gửi (21/09/2026).
    // Đọc được thì ghi; không đọc được thì GIỮ giá trị cũ, đừng xoá thành null.
    const nguon = nguonNhanhGhi(opts.raw);
    await tx
      .update(shippingOrders)
      .set({
        ...(nguon
          ? { nhanhTrafficSource: nguon, nhanhTrafficSourceAt: now }
          : {}),
        status: opts.trangThaiMoi,
        ...(maTrangThaiNhanh(opts.raw) != null ? { nhanhTrangThai: maTrangThaiNhanh(opts.raw) } : {}),
        // Ngày xác nhận = lần đầu rời `cho_xac_nhan`. `coalesce` giữ mốc cũ nếu đã có
        // (đơn nhảy da_xac_nhan → dang_giao không được ghi đè).
        ...(opts.trangThaiCu === "cho_xac_nhan" && opts.trangThaiMoi !== "cho_xac_nhan"
          ? { confirmedAt: sql`coalesce(${shippingOrders.confirmedAt}, ${now})` }
          : {}),
        ...(opts.trangThaiMoi === "da_giao" && !opts.daCoNgayGiao
          ? { shippedAt: now }
          : {}),
        rawResponse: opts.raw as object,
        updatedAt: now,
      })
      .where(eq(shippingOrders.id, opts.orderId));

    await tx.insert(leadActivities).values({
      leadId: opts.leadId,
      userId: null,
      type: "note",
      content:
        `Nhanh cập nhật đơn ${opts.nhanhOrderId}: ` +
        `${SHIPPING_META[opts.trangThaiMoi].label}` +
        (opts.nguon === "dong-bo" ? " (đồng bộ định kỳ)" : ""),
    });

    if (opts.trangThaiMoi === "da_giao") {
      await tx
        .update(leads)
        .set({
          deliveredAt: sql`coalesce(${leads.deliveredAt}, ${now})`,
          updatedAt: now,
        })
        .where(eq(leads.id, opts.leadId));
    }
  });
  // Đơn kết thúc (giao xong / trả / hủy) là lúc HẠNG KHÁCH có thể đổi — tính lại ngay
  // lead này (18/09/2026), không đợi cron đêm. Ngoài transaction, nuốt lỗi.
  if ((TRANG_THAI_KET as readonly string[]).includes(opts.trangThaiMoi)) {
    await capNhatHangMotLead(opts.leadId);
  }
}

type DonNhanh = {
  info?: { id?: number | string; status?: number | string };
  id?: number | string;
  status?: number | string;
};

/** Hỏi Nhanh trạng thái hiện tại của một mẻ đơn (theo id). */
async function hoiTrangThai(ids: string[], cred: NhanhCred): Promise<Map<string, DonNhanh>> {
  const j = (await postV3("/order/list", {
    filters: { ids: ids.map((s) => Number(s)).filter(Number.isFinite) },
    paginator: { size: Math.min(ids.length, 100) },
  }, cred)) as { code?: number; data?: DonNhanh[] } | null;

  const map = new Map<string, DonNhanh>();
  // 25/11/2026 — Nhanh trả lỗi (chặn tốc độ / token) thì NÉM: trước đây trả map rỗng → cả mẻ bị
  // đếm "không còn trên Nhanh", và với cron xoay vòng còn bị đánh mốc "đã hỏi" oan.
  if (!j || j.code !== 1 || !Array.isArray(j.data)) throw new Error(`Nhanh order/list lỗi (code ${j?.code ?? "?"})`);
  for (const o of j.data) {
    const id = o.info?.id ?? o.id;
    if (id != null) map.set(String(id), o);
  }
  return map;
}

/**
 * NHIỀU CỬA HÀNG NHANH (30/09/2026 — HC COS có tài khoản riêng): chia đơn theo JOB, hỏi
 * Nhanh bằng tài khoản của đúng job (lib/nhanh-cred.ts). Job chưa cắm Nhanh → bỏ qua (không
 * coi là "không còn trên Nhanh"). Trước đây mọi đơn hỏi bằng tài khoản chung.
 */
async function* meTheoJob<T extends { projectId: number }>(
  ds: T[],
): AsyncGenerator<{ me: T[]; cred: NhanhCred }> {
  const theoJob = new Map<number, T[]>();
  for (const d of ds) theoJob.set(d.projectId, [...(theoJob.get(d.projectId) ?? []), d]);
  for (const [projectId, cua] of theoJob) {
    const cred = await layCauHinhNhanh(projectId);
    if (!cred) continue;
    for (let i = 0; i < cua.length; i += CO_MOI_ME) yield { me: cua.slice(i, i + CO_MOI_ME), cred };
  }
}

type DonDangGiu = {
  id: number;
  leadId: number;
  nhanhOrderId: string | null;
  status: ShippingStatusValue;
  shippedAt: Date | null;
  rawRequest: unknown;
  rawResponse: unknown;
  codAmount: number | null;
  nhanhTrangThai?: number | null;
};

/**
 * ÁP BẢN NHANH VỪA HỎI cho MỘT đơn — dùng chung cron 30 phút và webhook tức thì (02/10/2026).
 *  · Đơn bị SỬA trên Nhanh (dòng SP / giá / COD khác bản CRM giữ) → ghi bản Nhanh + COD +
 *    nhật ký lead (doanh thu đọc dòng SP Nhanh, lib/tien-hang-don.ts).
 *  · CRM chưa giữ dòng SP nào (bản cũ là body webhook / phản hồi lúc tạo) → ghi bản Nhanh
 *    LẶNG LẼ, không nhật ký (không có gì để so, ghi "0₫ → X" là báo động giả).
 *  · Trạng thái đổi → apDungTrangThai (như cũ).
 */
export async function apDungBanNhanh(
  don: DonDangGiu,
  o: DonNhanh,
  nguon: "webhook" | "dong-bo",
): Promise<{ ghiChu: string | null; trangThaiMoi: ShippingStatusValue | null }> {
  const ss = soSanhDon(don, o);
  const ghiChu = ss.thieuCu && !ss.doiCod ? null : ghiChuSua(String(don.nhanhOrderId), ss, ss.doiSp ? tenSpTuDong(o) : null);
  // 10/10/2026 — CHI TIẾT ĐƠN NHƯ NHANH (/tinh-trang-don/[id]): Nhanh cập nhật đơn (đóng gói, mã vận
  // đơn, người đóng gói…) mà không đổi SP / COD / nhóm trạng thái thì trước đây bản lưu đứng yên.
  // Mốc info.updatedAt khác → ghi lại bản Nhanh (một câu update, chỉ khi có đổi).
  const capNhatCu = Number((((don.rawResponse ?? {}) as Record<string, unknown>).info as Record<string, unknown> | undefined)?.updatedAt ?? 0);
  const capNhatMoi = Number((o.info as Record<string, unknown> | undefined)?.updatedAt ?? 0);
  const banMoiHon = capNhatMoi > 0 && capNhatMoi !== capNhatCu;
  const canGhi = Boolean(ghiChu) || (ss.thieuCu && ss.coSpMoi) || banMoiHon;
  if (canGhi) {
    await db.transaction(async (tx) => {
      await tx
        .update(shippingOrders)
        .set({
          rawResponse: o as object,
          ...(ss.doiCod && ss.codMoi != null ? { codAmount: Math.round(ss.codMoi) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(shippingOrders.id, don.id));
      if (ghiChu) await tx.insert(leadActivities).values({ leadId: don.leadId, userId: null, type: "note", content: ghiChu });
    });
  }
  const raw = o.info?.status ?? o.status;
  if (raw == null || String(raw).trim() === "") return { ghiChu, trangThaiMoi: null };
  const moi = mapNhanhStatus(raw);
  // MÃ GỐC NHANH (10/10/2026): cùng nhóm CRM nhưng khác chữ Nhanh (Đang đóng gói → Chờ thu gom…)
  // vẫn phải ghi để màn Tình trạng đơn khớp Nhanh.
  const ma = maTrangThaiNhanh(o);
  if (moi === don.status) {
    if (ma != null && ma !== (don.nhanhTrangThai ?? null)) {
      await db.update(shippingOrders).set({ nhanhTrangThai: ma, updatedAt: new Date() }).where(eq(shippingOrders.id, don.id));
    }
    return { ghiChu, trangThaiMoi: null };
  }
  await apDungTrangThai({
    orderId: don.id,
    leadId: don.leadId,
    nhanhOrderId: String(don.nhanhOrderId),
    trangThaiCu: don.status,
    trangThaiMoi: moi,
    daCoNgayGiao: Boolean(don.shippedAt),
    raw: o,
    nguon,
  });
  return { ghiChu, trangThaiMoi: moi };
}

/**
 * CẬP NHẬT TỨC THÌ MỘT ĐƠN khi Nhanh bắn webhook (02/10/2026 — chủ: "sửa trên Nhanh thì CRM
 * cập nhật ngay"). Body webhook có dòng SP nhưng KHÔNG có COD/thành tiền dòng → hỏi lại
 * Nhanh đúng đơn đó (order/list theo id, 1 lượt gọi) để có bản đầy đủ cùng khuôn với cron.
 * "khong_co" = CRM chưa có đơn này (chỗ gọi tự quyết có nhập đơn mới không).
 */
export async function capNhatMotDonTuNhanh(
  nhanhOrderId: string,
): Promise<"khong_co" | "khong_hoi_duoc" | { ghiChu: string | null; trangThaiMoi: ShippingStatusValue | null }> {
  const [don] = await db
    .select({
      id: shippingOrders.id,
      projectId: shippingOrders.projectId,
      leadId: shippingOrders.leadId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      status: shippingOrders.status,
      shippedAt: shippingOrders.shippedAt,
      rawRequest: shippingOrders.rawRequest,
      rawResponse: shippingOrders.rawResponse,
      codAmount: shippingOrders.codAmount,
      nhanhTrangThai: shippingOrders.nhanhTrangThai,
    })
    .from(shippingOrders)
    .where(and(eq(shippingOrders.nhanhOrderId, nhanhOrderId), eq(shippingOrders.isMock, false)))
    .orderBy(desc(shippingOrders.createdAt))
    .limit(1);
  if (!don) return "khong_co";
  const cred = await layCauHinhNhanh(don.projectId);
  if (!cred) return "khong_hoi_duoc";
  const o = (await hoiTrangThai([nhanhOrderId], cred).catch(() => new Map<string, DonNhanh>())).get(nhanhOrderId);
  if (!o) return "khong_hoi_duoc";
  return apDungBanNhanh(don, o, "webhook");
}

export async function dongBoTrangThaiDon(): Promise<KetQuaDongBoTrangThai> {
  const RONG: KetQuaDongBoTrangThai = {
    ok: true, soDonHoi: 0, soDoiTrangThai: 0, soGiuNguyen: 0,
    soKhongConTrenNhanh: 0, khongConTrenNhanh: [], doiCuThe: [],
  };
  if (!isNhanhV3Configured()) {
    return { ...RONG, ok: false, loi: "Chưa cấu hình Nhanh v3" };
  }

  const canHoi = await db
    .select({
      id: shippingOrders.id,
      projectId: shippingOrders.projectId,
      leadId: shippingOrders.leadId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      status: shippingOrders.status,
      shippedAt: shippingOrders.shippedAt,
      rawRequest: shippingOrders.rawRequest,
      rawResponse: shippingOrders.rawResponse,
      codAmount: shippingOrders.codAmount,
      nhanhTrangThai: shippingOrders.nhanhTrangThai,
    })
    .from(shippingOrders)
    .where(
      and(
        isNotNull(shippingOrders.nhanhOrderId),
        eq(shippingOrders.isMock, false),
        // Chưa kết thúc theo nhóm CRM, HOẶC theo mã Nhanh (10/10/2026): 61 Thất bại / 71 Đang
        // chuyển hoàn / 74 Xác nhận hoàn / 58 HVC huỷ còn đổi tiếp trên Nhanh; đơn CHƯA có mã gốc
        // (đơn CRM lên trước 10/10) thì hỏi một lần để điền mã.
        sql`(${shippingOrders.status} not in ('da_giao', 'huy', 'tra_hang')
          or (${shippingOrders.nhanhTrangThai} is not null and ${shippingOrders.nhanhTrangThai} not in (${sql.raw(MA_KET_THUC_NHANH.join(", "))}))
          or ${shippingOrders.nhanhTrangThai} is null)`,
      ),
    )
    .orderBy(
      sql`(${shippingOrders.createdAt} >= now() - interval '3 days') desc`,
      sql`${shippingOrders.nhanhHoiLuc} asc nulls first`,
      desc(shippingOrders.createdAt),
    )
    .limit(TRAN_MOI_LUOT);

  if (canHoi.length === 0) return RONG;

  const doiCuThe: KetQuaDongBoTrangThai["doiCuThe"] = [];
  const khongCon: string[] = [];
  const suaCuThe: string[] = [];
  let giuNguyen = 0;

  for await (const { me, cred } of meTheoJob(canHoi)) {
    let ketQua: Map<string, DonNhanh>;
    try {
      ketQua = await hoiTrangThai(me.map((d) => d.nhanhOrderId!), cred);
    } catch (e) {
      // Một mẻ hỏng KHÔNG được làm hỏng cả lượt chạy: những mẻ khác vẫn cập nhật được,
      // mẻ này lượt sau hỏi lại.
      console.error("[dong bo trang thai] mẻ lỗi:", e);
      continue;
    }
    // Mẻ hỏi được (kể cả đơn Nhanh không trả về) → đánh mốc để lượt sau nhường đơn khác.
    await db
      .update(shippingOrders)
      .set({ nhanhHoiLuc: new Date() })
      .where(inArray(shippingOrders.id, me.map((d) => d.id)));

    for (const don of me) {
      const o = ketQua.get(String(don.nhanhOrderId));
      if (!o) {
        // Nhanh không còn đơn này. TUYỆT ĐỐI không tự đổi trạng thái hay xóa ở CRM —
        // đơn có thể là đơn thật đã bị xóa nhầm bên Nhanh, tự dọn là mất dấu vết tiền.
        // Chỉ nêu tên để người soi.
        khongCon.push(String(don.nhanhOrderId));
        continue;
      }
      const kq = await apDungBanNhanh(don, o, "dong-bo");
      if (kq.ghiChu) suaCuThe.push(kq.ghiChu);
      if (kq.trangThaiMoi) {
        doiCuThe.push({ nhanhOrderId: String(don.nhanhOrderId), tu: don.status, sang: kq.trangThaiMoi });
      } else if (!kq.ghiChu) giuNguyen += 1;
    }
  }

  const nguon = await capNhatNguonNhanh();

  return {
    ok: true,
    soDonHoi: canHoi.length,
    soDoiTrangThai: doiCuThe.length,
    soGiuNguyen: giuNguyen,
    soKhongConTrenNhanh: khongCon.length,
    khongConTrenNhanh: khongCon.slice(0, 50),
    doiCuThe: doiCuThe.slice(0, 50),
    soSuaTrenNhanh: suaCuThe.length,
    suaCuThe: suaCuThe.slice(0, 30),
    nguonDaDoc: nguon.daDoc,
    nguonDaGhi: nguon.daGhi,
  };
}

/**
 * ĐỌC LẠI NGUỒN ĐƠN TỪ NHANH cho các đơn CRM gần đây (21/09/2026).
 *
 * Vì sao tách khỏi vòng đồng bộ trạng thái ở trên: vòng đó chỉ hỏi đơn CHƯA kết thúc,
 * nên đơn đã giao xong không bao giờ được đọc lại — mà đơn bị sửa nguồn trên Nhanh
 * thường đã giao rồi. Hàm này quét cả đơn đã kết thúc miễn là chưa đọc được nguồn.
 *
 * Chỉ đơn do NGƯỜI TRONG CRM lên (created_by not null): đơn khách tự mua không có
 * "nguồn CRM gửi" để mà so.
 *
 * Trần 200 đơn/lượt = 4 lời gọi API — Nhanh chặn tốc độ rất gắt (đã từng bị khoá 95
 * phút vì gọi dồn), mà cron chạy 2 giờ một lần nên 200 là thừa sức theo kịp.
 */
export async function capNhatNguonNhanh(
  soToiDa = 200,
): Promise<{ daDoc: number; daGhi: number }> {
  if (!isNhanhV3Configured()) return { daDoc: 0, daGhi: 0 };
  const canDoc = await db
    .select({
      id: shippingOrders.id,
      projectId: shippingOrders.projectId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      nguonCu: shippingOrders.nhanhTrafficSource,
      status: shippingOrders.status,
    })
    .from(shippingOrders)
    .where(
      and(
        isNotNull(shippingOrders.nhanhOrderId),
        isNotNull(shippingOrders.createdBy),
        eq(shippingOrders.isMock, false),
        sql`${shippingOrders.createdAt} >= now() - interval '45 days'`,
        // Chưa đọc được lần nào, HOẶC đơn còn đang chạy (còn sửa được bên Nhanh).
        sql`(${shippingOrders.nhanhTrafficSource} is null or ${shippingOrders.status} <> 'da_giao')`,
      ),
    )
    .orderBy(desc(shippingOrders.createdAt))
    .limit(soToiDa);
  if (canDoc.length === 0) return { daDoc: 0, daGhi: 0 };

  const now = new Date();
  let daDoc = 0;
  let daGhi = 0;
  for await (const { me, cred } of meTheoJob(canDoc)) {
    let ketQua: Map<string, DonNhanh>;
    try {
      ketQua = await hoiTrangThai(me.map((d) => d.nhanhOrderId!), cred);
    } catch (e) {
      console.error("[nguon don] mẻ lỗi:", e);
      continue;
    }
    for (const d of me) {
      const o = ketQua.get(String(d.nhanhOrderId));
      if (!o) continue;
      const nguon = nguonNhanhGhi(o);
      if (!nguon) continue;
      daDoc += 1;
      if (nguon === d.nguonCu) continue;
      await db
        .update(shippingOrders)
        .set({ nhanhTrafficSource: nguon, nhanhTrafficSourceAt: now })
        .where(eq(shippingOrders.id, d.id));
      daGhi += 1;
    }
  }
  return { daDoc, daGhi };
}

/**
 * Đơn đã lên Nhanh nhưng nằm quá lâu ở "chờ xác nhận" — kho chưa xử lý, cần người xem.
 *
 * BẮT BUỘC truyền `user` để lọc KHÁCH SỈ. 11/08/2026 bản đầu thiếu bộ lọc này nên tên
 * khách và mã đơn của khách sỉ (sếp giữ riêng, cam kết "biến mất khỏi mọi màn hình của
 * telesale, quản lý và resale") hiện thẳng trên thẻ cảnh báo ở dashboard của QL.
 */
export async function donKetLau(user: Pick<User, "role">, soGio = 24) {
  return db
    .select({
      id: shippingOrders.id,
      leadId: shippingOrders.leadId,
      projectId: shippingOrders.projectId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      customerName: shippingOrders.customerName,
      createdAt: shippingOrders.createdAt,
    })
    .from(shippingOrders)
    .where(
      and(
        isNotNull(shippingOrders.nhanhOrderId),
        eq(shippingOrders.isMock, false),
        inArray(shippingOrders.status, ["cho_xac_nhan"]),
        sql`${shippingOrders.createdAt} <= now() - interval '${sql.raw(String(soGio))} hours'`,
        hideWholesaleByLeadCond(user, shippingOrders.leadId),
      ),
    )
    .orderBy(shippingOrders.createdAt)
    .limit(100);
}
