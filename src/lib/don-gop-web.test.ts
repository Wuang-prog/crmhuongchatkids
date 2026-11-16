import { describe, expect, it } from "vitest";
import { ghepDonNhanh, phanTienWeb, thongKeDoiTac } from "@/lib/don-web-thuan";

// Ca thật 15/11/2026: chị Lê Thị Thuỷ đặt web 2 lần (Canxi 2.480.000 lúc 13:26, Lotte 1.317.000 lúc 13:29); sale lên đơn thừa
// #886371108 (Canxi) rồi đơn gộp #886372201 (cả hai + D3K2 upsale 1.170.000) = 4.967.000.
const thua = { id: 1, trangThai: "cho_xac_nhan", tien: 2_480_000 };
const gop = { id: 2, trangThai: "cho_xac_nhan", tien: 4_967_000, webLeadIds: [10, 11], upsale: 1_170_000 };
const web = (leadId: number, luc: string, tong: number, ma: string | null = null) => ({ leadId, maDoiTac: ma, loai: "quick", luc, tong, donNhanh: [thua, gop] });

describe("đơn Nhanh gộp nhiều đơn web", () => {
  it("cả hai đơn web ghép vào đơn gộp, đơn thừa không ghép đơn web nào", () => {
    const g = ghepDonNhanh([web(10, "2026-11-15T06:26", 2_480_000), web(11, "2026-11-15T06:29", 1_317_000)]);
    expect(g.get(0)?.id).toBe(2);
    expect(g.get(1)?.id).toBe(2);
  });
  it("chưa khai gộp → ghép 1-1 theo SĐT như cũ (lỗi chủ báo)", () => {
    const g = ghepDonNhanh([
      { ...web(10, "2026-11-15T06:26", 2_480_000), donNhanh: [thua, { ...gop, webLeadIds: null }] },
      { ...web(11, "2026-11-15T06:29", 1_317_000), donNhanh: [thua, { ...gop, webLeadIds: null }] },
    ]);
    expect([g.get(0)?.id, g.get(1)?.id]).toEqual([1, 2]);
  });
  it("chia phần hàng web (trừ upsale) theo tỷ lệ giá trị từng đơn web, cộng lại đúng bằng phần web", () => {
    const ds = [web(10, "2026-11-15T06:26", 2_480_000), web(11, "2026-11-15T06:29", 1_317_000)];
    const p = phanTienWeb(ds, ghepDonNhanh(ds));
    expect((p.get(0) ?? 0) + (p.get(1) ?? 0)).toBe(4_967_000 - 1_170_000);
    expect(p.get(0)).toBe(Math.round((3_797_000 * 2_480_000) / 3_797_000));
  });
  it("CTV: đơn gộp giao xong chỉ tính phần web của đơn web CTV, không đếm đôi", () => {
    const daGiao = { ...gop, trangThai: "da_giao" };
    const ds = [
      { ...web(10, "2026-11-15T06:26", 2_480_000, "TAM"), donNhanh: [daGiao] },
      { ...web(11, "2026-11-15T06:29", 1_317_000), donNhanh: [daGiao] },
    ];
    const [t] = thongKeDoiTac(ds);
    expect(t).toMatchObject({ ma: "TAM", daGiao: 1, doanhThuDaGiao: 2_480_000 });
  });
});
