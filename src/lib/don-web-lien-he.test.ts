import { describe, expect, it } from "vitest";
import { chuaPhanHoi, docLienHe, nhanLienHe, themLanLienHe } from "@/lib/don-web-thuan";

const lan = (kq: "knm" | "thue_bao" | "xac_nhan", luc = "2026-11-12T03:00:00Z") => ({ kq, luc, ten: "Ly" });

describe("ghi kết quả gọi đơn web", () => {
  it("KNM hai lần liên tiếp → KNM lần 2, chưa phản hồi", () => {
    const l = themLanLienHe(themLanLienHe(null, lan("knm")), lan("knm"));
    expect(nhanLienHe(l)).toBe("KNM lần 2");
    expect(chuaPhanHoi(l)).toBe(true);
  });
  it("KNM rồi thuê bao: đếm chung số lần không liên lạc được", () => {
    const l = themLanLienHe(themLanLienHe(null, lan("knm")), lan("thue_bao"));
    expect(nhanLienHe(l)).toBe("Thuê bao lần 2");
  });
  it("xác nhận thì hết chưa phản hồi; gọi lại sau đó đếm từ đầu", () => {
    const x = themLanLienHe(themLanLienHe(null, lan("knm")), lan("xac_nhan"));
    expect(chuaPhanHoi(x)).toBe(false);
    expect(nhanLienHe(x)).toBe("Xác nhận");
    expect(nhanLienHe(themLanLienHe(x, lan("knm")))).toBe("KNM");
  });
  it("chưa gọi lần nào không phải chưa phản hồi", () => expect(chuaPhanHoi(null)).toBe(false));
  it("đọc lại từ jsonb, bỏ dữ liệu lạ", () => {
    const l = themLanLienHe(null, lan("thue_bao"));
    expect(docLienHe(JSON.parse(JSON.stringify(l)))).toEqual(l);
    expect(docLienHe({ kq: "abc" })).toBeNull();
    expect(docLienHe(null)).toBeNull();
  });
  it("giữ 20 lần gần nhất", () => {
    let l = null;
    for (let i = 0; i < 25; i++) l = themLanLienHe(l, lan("knm"));
    expect(l!.lichSu).toHaveLength(20);
  });
});
