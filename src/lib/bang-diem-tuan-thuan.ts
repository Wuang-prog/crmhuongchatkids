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
