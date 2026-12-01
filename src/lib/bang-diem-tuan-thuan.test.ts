import { describe, expect, it } from "vitest";
import { tinhDiem, tuanCua, tuanTruoc, xuHuong, type DongDiem } from "@/lib/bang-diem-tuan-thuan";

const d = (o: Partial<DongDiem>): DongDiem => ({
  nsId: 1,
  ten: "A",
  userId: 1,
  hoiThoai: 100,
  coSdt: 20,
  hoiThoaiDem: 100,
  soDon: 15,
  doanhThu: 30_000_000,
  huyHoan: 0,
  boSot: 0,
  ...o,
});

describe("bảng điểm tuần", () => {
  it("chỉ số suy ra: tỉ lệ ra đơn, giá trị TB, % SĐT", () => {
    const [r] = tinhDiem([d({})]);
    expect(r.tiLeDon).toBe(15);
    expect(r.giaTriTb).toBe(2_000_000);
    expect(r.pctSdt).toBe(20);
    expect(r.mauNho).toBe(false);
  });

  it("người tốt nhất mọi mặt, không bỏ sót/huỷ → 40+25+15×%SĐT+20", () => {
    const [r] = tinhDiem([d({ coSdt: 100 })]);
    expect(r.diem).toBe(100);
  });

  it("bỏ sót và huỷ/hoàn bị trừ, có trần", () => {
    const [a] = tinhDiem([d({ boSot: 1, huyHoan: 1 })]);
    const [b] = tinhDiem([d({ boSot: 9, huyHoan: 9 })]);
    expect(a.diem).toBe(40 + 25 + 3 + 20 - 5 - 2);
    expect(b.diem).toBe(40 + 25 + 3);
  });

  it("xếp điểm cao trước; mẫu nhỏ không làm chuẩn tỉ lệ ra đơn", () => {
    const r = tinhDiem([
      d({ nsId: 1, doanhThu: 10_000_000, soDon: 5 }),
      d({ nsId: 2, doanhThu: 30_000_000, soDon: 15 }),
      d({ nsId: 3, hoiThoai: 2, hoiThoaiDem: 2, soDon: 2, doanhThu: 1_000_000 }),
    ]);
    expect(r[0].nsId).toBe(2);
    expect(r.find((x) => x.nsId === 3)?.mauNho).toBe(true);
  });

  it("tuần T2 → CN giờ VN", () => {
    const t = tuanCua("2026-12-03"); // thứ Năm
    expect(t.tu).toBe("2026-11-30");
    expect(t.from.toISOString()).toBe("2026-11-29T17:00:00.000Z");
    expect(t.nhan).toBe("tuần 30/11 – 06/12");
    expect(tuanCua("2026-11-30").tu).toBe("2026-11-30");
    expect(tuanCua("2026-12-06").tu).toBe("2026-11-30");
    expect(tuanTruoc("2026-11-30")).toBe("2026-11-23");
    expect(tuanCua("sai", Date.parse("2026-12-01T03:00:00Z")).tu).toBe("2026-11-30");
  });

  it("xu hướng", () => {
    expect(xuHuong(3, 2)).toBe("tang");
    expect(xuHuong(1, 2)).toBe("giam");
    expect(xuHuong(null, 2)).toBeNull();
  });
});

import { tinhDiemCskh, type DongDiemCskh } from "@/lib/bang-diem-tuan-thuan";

const c = (o: Partial<DongDiemCskh>): DongDiemCskh => ({
  nsId: 1,
  ten: "C",
  userId: 1,
  vaiTro: "resale",
  nhan: 10,
  daCham: 10,
  viecDenHan: 20,
  viecDungHan: 20,
  khachCham: 30,
  soDon: 5,
  doanhThu: 10_000_000,
  huyHoan: 0,
  ...o,
});

describe("bảng điểm tuần — CSKH & resale", () => {
  it("tốt nhất mọi mặt → 100", () => {
    expect(tinhDiemCskh([c({})])[0].diem).toBe(100);
  });
  it("không có việc đến hạn / không nhận khách thì không bị phạt", () => {
    const [r] = tinhDiemCskh([c({ viecDenHan: 0, viecDungHan: 0, nhan: 0, daCham: 0 })]);
    expect(r.pctDungHan).toBeNull();
    expect(r.diem).toBe(100);
  });
  it("đúng hạn 50% mất nửa phần 25 điểm; huỷ/hoàn trừ 2/đơn tối đa 10", () => {
    expect(tinhDiemCskh([c({ viecDungHan: 10 })])[0].diem).toBe(88);
    expect(tinhDiemCskh([c({ huyHoan: 9 })])[0].diem).toBe(90);
  });
  it("xếp theo điểm, doanh thu so người cao nhất", () => {
    const r = tinhDiemCskh([c({ nsId: 1, doanhThu: 5_000_000 }), c({ nsId: 2 })]);
    expect(r.map((x) => x.nsId)).toEqual([2, 1]);
    expect(r[1].diem).toBe(80);
  });
});
