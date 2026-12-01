/**
 * BẢNG ĐIỂM TUẦN — phần thuần (có test): tuần giờ VN, chỉ số suy ra, so tuần trước, điểm xếp hạng.
 *
 * ĐIỂM TUẦN (0–100) — để xếp hạng & thưởng, KHÔNG thay số gốc:
 *  doanh thu 40 (so người cao nhất tuần) · tỉ lệ ra đơn 25 (so người cao nhất) · % xin SĐT 15
 *  · giữ khách: −5 mỗi lượt bỏ sót 24h (tối đa −10) · −2 mỗi đơn huỷ/hoàn (tối đa −10) → chuẩn về 0–100.
 *  Người nhận < 20 hội thoại thì tỉ lệ ra đơn / % SĐT tính nhưng gắn cờ "mẫu nhỏ".
 */

export type DongDiem = {
  nsId: number;
  ten: string;
  userId: number | null;
  /** Hội thoại nhận (mess có thẻ, có tin khách trong tuần) — cùng số tab Sale & CSKH. */
  hoiThoai: number;
  /** Trong số hội thoại đếm ở truy vấn riêng: bao nhiêu đã có SĐT (nối hồ sơ). */
  coSdt: number;
  hoiThoaiDem: number;
  soDon: number;
  doanhThu: number;
  huyHoan: number;
  boSot: number;
};

export type DongDiemDayDu = DongDiem & {
  tiLeDon: number | null;
  giaTriTb: number | null;
  pctSdt: number | null;
  diem: number;
  mauNho: boolean;
};

export const MAU_NHO_HOI_THOAI = 20;

const pct = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : null);

export function tinhDiem(ds: DongDiem[]): DongDiemDayDu[] {
  const coSo = ds.map((d) => ({
    ...d,
    tiLeDon: pct(d.soDon, d.hoiThoai),
    giaTriTb: d.soDon > 0 ? Math.round(d.doanhThu / d.soDon) : null,
    pctSdt: pct(d.coSdt, d.hoiThoaiDem),
    mauNho: d.hoiThoai < MAU_NHO_HOI_THOAI,
  }));
  const maxDt = Math.max(0, ...coSo.map((d) => d.doanhThu));
  const maxTl = Math.max(0, ...coSo.filter((d) => !d.mauNho).map((d) => d.tiLeDon ?? 0));
  return coSo
    .map((d) => {
      let diem = 0;
      if (maxDt > 0) diem += (40 * d.doanhThu) / maxDt;
      if (maxTl > 0 && d.tiLeDon != null) diem += (25 * Math.min(d.tiLeDon, maxTl)) / maxTl;
      if (d.pctSdt != null) diem += (15 * Math.min(d.pctSdt, 100)) / 100;
      diem += 20 - Math.min(10, d.boSot * 5) - Math.min(10, d.huyHoan * 2);
      return { ...d, diem: Math.max(0, Math.min(100, Math.round(diem))) };
    })
    .sort((a, b) => b.diem - a.diem || b.doanhThu - a.doanhThu);
}

/** Tuần (T2→CN) giờ VN chứa ngày `ymd` ("YYYY-MM-DD"); sai/thiếu → tuần hiện tại. */
export function tuanCua(ymd: string | undefined, now = Date.now()): { tu: string; from: Date; to: Date; nhan: string } {
  const VN = 7 * 3600_000;
  const homNay = new Date(now + VN).toISOString().slice(0, 10);
  const goc = ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd) && !Number.isNaN(Date.parse(ymd)) ? ymd : homNay;
  const d = new Date(`${goc}T00:00:00Z`);
  const thu = (d.getUTCDay() + 6) % 7; // T2 = 0
  const t2 = new Date(d.getTime() - thu * 86_400_000);
  const tu = t2.toISOString().slice(0, 10);
  const cn = new Date(t2.getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
  const from = new Date(`${tu}T00:00:00.000+07:00`);
  const to = new Date(`${cn}T23:59:59.999+07:00`);
  const dmy = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}`;
  return { tu, from, to, nhan: `tuần ${dmy(tu)} – ${dmy(cn)}` };
}

export function tuanTruoc(tu: string): string {
  return new Date(Date.parse(`${tu}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
}

/** Mũi tên so tuần trước: "tang" | "giam" | "bang" | null (không có số tuần trước). */
export function xuHuong(nay: number | null, truoc: number | null): "tang" | "giam" | "bang" | null {
  if (nay == null || truoc == null) return null;
  if (nay > truoc) return "tang";
  if (nay < truoc) return "giam";
  return "bang";
}

/* ───────────────────────────── ĐỘI CSKH & RESALE (01/12/2026) ─────────────────────────────
 * Chủ: "Bảng điểm tuần không chỉ có sale page mà còn có cả CSKH và resale". Đội này làm việc
 * bằng KHÁCH ĐƯỢC GIAO CHĂM + lịch D3…D60, không bằng thẻ hội thoại → bộ chỉ số riêng, xếp hạng riêng.
 *
 * ĐIỂM (0–100): doanh thu 40 (so người cao nhất) · việc D đúng hạn 25 (% việc đến hạn trong tuần
 * làm xong trước hạn + 1 ngày) · khách đã chăm trong tuần 20 (so người cao nhất) · % khách nhận
 * trong tuần đã chăm 15. Thành phần KHÔNG có số (không việc đến hạn / không nhận khách) thì bỏ ra,
 * chia lại theo phần còn lại — không phạt người không được giao. Trừ −2 mỗi đơn huỷ/hoàn (tối đa −10).
 */
export type DongDiemCskh = {
  nsId: number;
  ten: string;
  userId: number | null;
  /** "resale" | "cskh" (CSKH page) | null — vai trò tài khoản, để hiện nhãn. */
  vaiTro: string | null;
  /** Khách được giao chăm trong tuần. */
  nhan: number;
  /** Trong số đó đã có hoạt động của chính người được giao. */
  daCham: number;
  viecDenHan: number;
  viecDungHan: number;
  /** Khách khác nhau có hoạt động chăm của người này trong tuần. */
  khachCham: number;
  soDon: number;
  doanhThu: number;
  huyHoan: number;
};

export type DongDiemCskhDayDu = DongDiemCskh & {
  pctDungHan: number | null;
  pctChamNhan: number | null;
  giaTriTb: number | null;
  diem: number;
};

export function tinhDiemCskh(ds: DongDiemCskh[]): DongDiemCskhDayDu[] {
  const maxDt = Math.max(0, ...ds.map((d) => d.doanhThu));
  const maxKc = Math.max(0, ...ds.map((d) => d.khachCham));
  return ds
    .map((d) => {
      const pctDungHan = pct(d.viecDungHan, d.viecDenHan);
      const pctChamNhan = pct(d.daCham, d.nhan);
      const phan: [number, number | null][] = [
        [40, maxDt > 0 ? d.doanhThu / maxDt : null],
        [25, pctDungHan == null ? null : Math.min(pctDungHan, 100) / 100],
        [20, maxKc > 0 ? d.khachCham / maxKc : null],
        [15, pctChamNhan == null ? null : Math.min(pctChamNhan, 100) / 100],
      ];
      const co = phan.filter(([, v]) => v != null) as [number, number][];
      const tongW = co.reduce((t, [w]) => t + w, 0);
      const goc = tongW > 0 ? (100 * co.reduce((t, [w, v]) => t + w * v, 0)) / tongW : 0;
      const diem = Math.max(0, Math.min(100, Math.round(goc - Math.min(10, d.huyHoan * 2))));
      return {
        ...d,
        pctDungHan,
        pctChamNhan,
        giaTriTb: d.soDon > 0 ? Math.round(d.doanhThu / d.soDon) : null,
        diem,
      };
    })
    .sort((a, b) => b.diem - a.diem || b.doanhThu - a.doanhThu);
}
