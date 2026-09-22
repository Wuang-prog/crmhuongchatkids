import { describe, expect, it } from "vitest";
import { dungHanhTrinh } from "./hanh-trinh-khach";

const goc = {
  createdAt: "2026-09-01T03:00:00Z",
  nguon: "Landing",
  assignedAt: null,
  assigneeName: null,
  goiDauAt: null,
  goiDauBoi: null,
  closedAt: null,
  realValue: null,
  deliveredAt: null,
  chamAt: null,
  chamBoi: null,
  taiMuaAt: null,
  soDonGiao: 0,
};

describe("dungHanhTrinh", () => {
  it("lead mới về: bước đầu là hiện tại, còn lại sắp tới", () => {
    const r = dungHanhTrinh(goc);
    expect(r.map((b) => b.trangThai)).toEqual([
      "hien_tai",
      "sap",
      "sap",
      "sap",
      "sap",
      "sap",
      "sap",
    ]);
    expect(r[0].moTa).toBe("Landing");
  });

  it("khách Nhanh: giao hàng mà chưa ai gọi → hiện tại ở Giao hàng, Gọi đầu vẫn 'sắp'", () => {
    const r = dungHanhTrinh({
      ...goc,
      nguon: "Đơn Nhanh",
      closedAt: "2026-09-02T00:00:00Z",
      realValue: 1_200_000,
      deliveredAt: "2026-09-05T00:00:00Z",
    });
    const theoKey = Object.fromEntries(r.map((b) => [b.key, b.trangThai]));
    expect(theoKey).toMatchObject({
      lead: "xong",
      chia: "sap",
      goi: "sap",
      chot: "xong",
      giao: "hien_tai",
      cham: "sap",
      tai_mua: "sap",
    });
    expect(r.find((b) => b.key === "chot")?.moTa).toBe("1.200.000 ₫");
  });

  it("đủ 7 mốc → tái mua là hiện tại, mô tả số đơn", () => {
    const r = dungHanhTrinh({
      ...goc,
      assignedAt: "2026-09-01T04:00:00Z",
      assigneeName: "Sale A",
      goiDauAt: "2026-09-01T05:00:00Z",
      goiDauBoi: "Sale A",
      closedAt: "2026-09-01T06:00:00Z",
      realValue: 500_000,
      deliveredAt: "2026-09-03T00:00:00Z",
      chamAt: "2026-09-06T00:00:00Z",
      chamBoi: "CSKH B",
      taiMuaAt: "2026-09-15T00:00:00Z",
      soDonGiao: 3,
    });
    expect(r.every((b, i) => (i < 6 ? b.trangThai === "xong" : true))).toBe(true);
    expect(r[6]).toMatchObject({ trangThai: "hien_tai", moTa: "3 đơn" });
    expect(r[1].moTa).toBe("cho Sale A");
  });

  it("ngày hỏng coi như chưa tới", () => {
    const r = dungHanhTrinh({ ...goc, closedAt: "không phải ngày" });
    expect(r.find((b) => b.key === "chot")?.luc).toBeNull();
  });
});
