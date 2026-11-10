import { describe, expect, it } from "vitest";
import { chonNhanCtv, gopNhan } from "@/lib/don-ctv-thuan";
import { ghepDonCtv, thongKeDoiTac } from "@/lib/don-web-thuan";

describe("nhãn CTV trên Nhanh", () => {
  const tags = [
    { id: 7, name: "web", status: 1 },
    { id: 11, name: "CTV", status: 1 },
    { id: 12, name: "CTV - TAM01", status: 1 },
    { id: 13, name: "ctv hoa", status: 2 },
  ];
  it("nhãn chung + nhãn riêng của mã", () => expect(chonNhanCtv(tags, "TAM01")).toEqual([11, 12]));
  it("mã chưa có nhãn riêng → chỉ nhãn chung", () => expect(chonNhanCtv(tags, "LAN")).toEqual([11]));
  it("bỏ nhãn đã tắt", () => expect(chonNhanCtv(tags, "HOA")).toEqual([11]));
  it("Nhanh chưa có nhãn CTV nào → không gắn", () => expect(chonNhanCtv([{ id: 7, name: "web" }], "TAM01")).toEqual([]));
  it("gộp không trùng", () => expect(gopNhan([5], [11, 5], undefined)).toEqual([5, 11]));
});

describe("ghép đơn web CTV với đơn Nhanh", () => {
  const don = (id: number, trangThai: string, tien = 100, webLeadId: number | null = null) => ({ id, trangThai, tien, webLeadId });
  const web = (leadId: number, luc: string, ds: ReturnType<typeof don>[], ma = "A") => ({ leadId, maDoiTac: ma, loai: "quick", luc, tong: 500, donNhanh: ds });

  it("đơn đã ghi đúng đơn web thắng đơn sớm hơn cùng SĐT", () => {
    const ds = [don(1, "da_giao", 300), don(2, "da_giao", 900, 10)];
    expect(ghepDonCtv([web(10, "2026-11-10", ds)]).get(0)?.id).toBe(2);
  });

  it("đơn đã ghi cho đơn web KHÁC không bị lấy", () => {
    const ds = [don(1, "da_giao", 300, 99)];
    expect(ghepDonCtv([web(10, "2026-11-10", ds)]).get(0)).toBeUndefined();
  });

  it("khách mua lại sau đơn CTV không tính thêm cho CTV", () => {
    const ds = [don(1, "da_giao", 300, 10), don(2, "da_giao", 900)];
    const [t] = thongKeDoiTac([web(10, "2026-11-10", ds)]);
    expect(t).toMatchObject({ soDon: 1, daGiao: 1, doanhThuDaGiao: 300 });
  });

  it("đơn ghi đúng mà bị huỷ, lên lại đơn mới cũng ghi đúng → lấy đơn còn hiệu lực", () => {
    const ds = [don(1, "huy", 300, 10), don(2, "dang_giao", 300, 10)];
    expect(ghepDonCtv([web(10, "2026-11-10", ds)]).get(0)?.id).toBe(2);
  });

  it("đơn lên thẳng trên Nhanh (chưa ghi) vẫn ghép theo SĐT như cũ", () => {
    expect(ghepDonCtv([web(10, "2026-11-10", [don(5, "da_giao")])]).get(0)?.id).toBe(5);
  });
});
