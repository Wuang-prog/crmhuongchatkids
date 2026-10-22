import { describe, expect, it } from "vitest";
import { phanBoChiPhiDonSan } from "@/lib/chi-phi-don-san";

const don = (tienHang: number, phiSan: number, thucNhan: number, giaVon = 0) => ({ tienHang, phiSan, thucNhan, giaVon, thieuGiaVon: false });

describe("chi phí từng đơn Shopee", () => {
  it("đơn thật 21/10: 1.340.000 − phí sàn 301.350 = thực nhận 1.038.650; ads 100k chia theo tiền hàng", () => {
    const kq = phanBoChiPhiDonSan([don(1_340_000, 301_350, 1_038_650, 600_000), don(660_000, 150_000, 510_000, 300_000)], 100_000);
    expect(kq[0]).toMatchObject({ adsPhanBo: 67_000, thucNhanTinh: 1_038_650, phiKhac: 0, loiNhuan: 1_038_650 - 67_000 - 600_000 });
    expect(kq[1].adsPhanBo).toBe(33_000);
    expect(kq.reduce((t, d) => t + d.adsPhanBo, 0)).toBe(100_000);
    expect(kq[0].tyLeLoiNhuan).toBe(27.7);
  });

  it("chưa nhập ads → phân bổ 0; thiếu thực nhận → tiền hàng − phí sàn", () => {
    const [d] = phanBoChiPhiDonSan([don(500_000, 100_000, 0)], 0);
    expect(d).toMatchObject({ adsPhanBo: 0, thucNhanTinh: 400_000, loiNhuan: 400_000 });
  });

  it("Nhanh trừ thêm ngoài phí sàn → hiện ở phí khác", () => {
    const [d] = phanBoChiPhiDonSan([don(1_000_000, 200_000, 780_000)], 0);
    expect(d.phiKhac).toBe(20_000);
  });

  it("phần lẻ làm tròn dồn đơn cuối, tổng đúng bằng ads kỳ", () => {
    const kq = phanBoChiPhiDonSan([don(1, 0, 1), don(1, 0, 1), don(1, 0, 1)], 100);
    expect(kq.map((d) => d.adsPhanBo)).toEqual([33, 33, 34]);
  });
});
