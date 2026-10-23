import { describe, expect, it } from "vitest";
import { cheCccd, hoSoDu, kiemHoSo } from "@/lib/ho-so-ca-nhan";

const NAY = new Date("2026-10-23T00:00:00Z");

describe("hồ sơ cá nhân nhân viên", () => {
  it("hợp lệ: CCCD có dấu cách / chấm vẫn nhận, địa chỉ gọn khoảng trắng", () => {
    expect(kiemHoSo({ ngaySinh: "1998-05-20", diaChi: "  12  Lý Nam Đế, Hà Nội ", cccd: "001 098.012 345" }, NAY)).toEqual({
      ok: true,
      hoSo: { ngaySinh: "1998-05-20", diaChi: "12 Lý Nam Đế, Hà Nội", cccd: "001098012345" },
    });
  });
  it("CMND cũ 9 số được; CCCD thiếu số bị chặn", () => {
    expect(kiemHoSo({ cccd: "123456789" }, NAY).ok).toBe(true);
    expect(kiemHoSo({ cccd: "0010980123" }, NAY)).toEqual({ ok: false, loi: "Số CCCD phải đủ 12 số (CMND cũ 9 số)." });
  });
  it("năm sinh vô lý / ngày sai bị chặn; để trống được (điền dần)", () => {
    expect(kiemHoSo({ ngaySinh: "2020-01-01" }, NAY).ok).toBe(false);
    expect(kiemHoSo({ ngaySinh: "20/05/1998" }, NAY).ok).toBe(false);
    expect(kiemHoSo({}, NAY)).toEqual({ ok: true, hoSo: { ngaySinh: "", diaChi: "", cccd: "" } });
  });
  it("che CCCD + đủ hồ sơ", () => {
    expect(cheCccd("001098012345")).toBe("001098****45");
    expect(hoSoDu({ ngaySinh: "1998-05-20", diaChi: "HN", coCccd: true })).toBe(true);
    expect(hoSoDu({ ngaySinh: "1998-05-20", diaChi: " ", coCccd: true })).toBe(false);
  });
});
