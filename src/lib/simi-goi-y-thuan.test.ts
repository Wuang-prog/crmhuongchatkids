import { describe, expect, it } from "vitest";
import { HANG_TV_MAC_DINH as DS } from "@/lib/hang-thanh-vien";
import { chamDiem, chonGoiY, chuKyMua, loiNhanMau, thongBaoSang, type KhachUngVien } from "@/lib/simi-goi-y-thuan";

const k = (o: Partial<KhachUngVien>): KhachUngVien => ({
  leadId: 1,
  ten: "A",
  sdt: "0900000000",
  tongMua: 2_000_000,
  ghiDe: null,
  soDon: 1,
  ngayDauDenCuoi: null,
  soNgayMua: 10,
  soNgayCham: 20,
  dangCoDon: false,
  spGanNhat: null,
  ...o,
});

describe("chấm điểm gợi ý chăm", () => {
  it("chu kỳ mua: 3 đơn cách 30 ngày, đã 32 ngày → đến chu kỳ", () => {
    expect(chuKyMua(3, 60)).toBe(30);
    const g = chamDiem(k({ soDon: 3, ngayDauDenCuoi: 60, soNgayMua: 32 }), DS);
    expect(g?.lyDo).toContain("chu_ky");
  });

  it("1 đơn, 40 ngày → đến chu kỳ (gói 1 tháng)", () => {
    expect(chamDiem(k({ soNgayMua: 40 }), DS)?.lyDo).toContain("chu_ky");
  });

  it("vừa chăm < 3 ngày hoặc đang có đơn → không gợi ý", () => {
    expect(chamDiem(k({ soNgayMua: 40, soNgayCham: 1 }), DS)).toBeNull();
    expect(chamDiem(k({ soNgayMua: 40, dangCoDon: true }), DS)).toBeNull();
  });

  it("sắp lên Bạc (thiếu 300k) → sắp lên hạng", () => {
    const g = chamDiem(k({ tongMua: 4_700_000, soNgayMua: 5, soNgayCham: 20 }), DS);
    expect(g?.lyDo).toContain("len_hang");
    expect(g?.lenHang).toEqual({ hang: "Silver", thieu: 300_000 });
  });

  it("khách hạng Vàng 90 ngày chưa mua → khách lớn lâu chưa mua", () => {
    expect(chamDiem(k({ tongMua: 25_000_000, soNgayMua: 90, soNgayCham: 30 }), DS)?.lyDo).toEqual(["lau_chua_mua", "lau_chua_cham"]);
  });

  it("khách chưa hạng chỉ lâu chưa chăm, không cơ hội mua → bỏ", () => {
    expect(chamDiem(k({ soNgayMua: 5, soNgayCham: 30 }), DS)).toBeNull();
  });

  it("xếp: điểm cao trước, giới hạn số gợi ý", () => {
    const ds = [
      k({ leadId: 1, soNgayMua: 40 }),
      k({ leadId: 2, soDon: 4, ngayDauDenCuoi: 90, soNgayMua: 35, tongMua: 18_000_000 }),
      k({ leadId: 3, soNgayMua: 5 }),
    ];
    const r = chonGoiY(ds, DS, 2);
    expect(r.map((x) => x.leadId)).toEqual([2, 1]);
  });
});

describe("lời nhắn + thông báo", () => {
  const v = { chamDenHan: 3, chamQuaHan: 2, henGoi: 1, soMoiChuaGoi: 4, henCham: 0 };
  it("lời nhắn mẫu đủ việc, không tiền", () => {
    const s = loiNhanMau("Vân Hà", v, 10);
    expect(s).toContain("5 việc chăm (2 quá hạn)");
    expect(s).toContain("10 khách");
    expect(s).not.toMatch(/₫|đồng|\d{9}/);
  });
  it("thông báo sáng: không tiền / SĐT, mở trang SIMI", () => {
    const t = thongBaoSang("Vân Hà", v, 10, "HC Kids");
    expect(t.noiDung).toContain("5 việc chăm");
    expect(t.noiDung).toContain("5 khách cần gọi");
    expect(t.url).toBe("/tang-doanh-thu");
    expect(`${t.tieuDe} ${t.noiDung}`).not.toMatch(/₫|đồng|\d{9}/);
  });
});
