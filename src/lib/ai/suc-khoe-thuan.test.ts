import { describe, expect, it } from "vitest";
import { chiPhiSoan, tachBai, timBaiSucKhoe, yeuCauSoan, type BaiSucKhoe } from "./suc-khoe-thuan";

describe("tachBai", () => {
  it("bỏ chữ trước khối tìm web, lấy tiêu đề, gom nguồn không trùng", () => {
    const r = tachBai([
      { type: "thinking" },
      { type: "text", text: "Em sẽ tìm thông tin…" },
      { type: "server_tool_use" },
      { type: "web_search_tool_result" },
      { type: "text", text: "TIÊU ĐỀ: Tăng chiều cao cho bé 3–6 tuổi\n\nTỔNG QUAN\n- Ý **một**", citations: [{ type: "web_search_result_location", url: "https://who.int/a", title: "WHO A" }] },
      { type: "text", text: "\n- Ý hai", citations: [{ type: "web_search_result_location", url: "https://who.int/a", title: "WHO A" }, { type: "web_search_result_location", url: "https://viendinhduong.vn/b", title: "" }] },
    ]);
    expect(r.tieuDe).toBe("Tăng chiều cao cho bé 3–6 tuổi");
    expect(r.noiDung).toBe("TỔNG QUAN\n- Ý một\n- Ý hai");
    expect(r.nguon).toEqual([
      { url: "https://who.int/a", tieuDe: "WHO A" },
      { url: "https://viendinhduong.vn/b", tieuDe: "https://viendinhduong.vn/b" },
    ]);
  });

  it("không có dòng tiêu đề → tiêu đề rỗng, giữ nguyên bài", () => {
    const r = tachBai([{ type: "text", text: "Nội dung" }]);
    expect(r).toEqual({ tieuDe: "", noiDung: "Nội dung", nguon: [] });
  });
});

describe("timBaiSucKhoe", () => {
  const ds: BaiSucKhoe[] = [
    { id: 1, chuDe: "chieu_cao", doTuoi: "3–6 tuổi", tieuDe: "Tăng chiều cao cho bé 3–6 tuổi", noiDung: "canxi vitamin D ngủ sớm", nguon: [] },
    { id: 2, chuDe: "de_khang", doTuoi: "1–3 tuổi", tieuDe: "Đề kháng cho bé hay ốm", noiDung: "kẽm vitamin C", nguon: [] },
  ];
  it("khớp theo tiêu đề / chủ đề", () => {
    expect(timBaiSucKhoe(ds, "bé 4 tuổi thấp, muốn tăng chiều cao").map((b) => b.id)).toEqual([1]);
    expect(timBaiSucKhoe(ds, "bé hay ốm vặt, đề kháng kém")[0].id).toBe(2);
  });
  it("từ quá chung không khớp bừa", () => {
    expect(timBaiSucKhoe(ds, "bé mấy tuổi")).toEqual([]);
  });
});

describe("khác", () => {
  it("yêu cầu soạn có độ tuổi + yêu cầu thêm", () => {
    expect(yeuCauSoan("can_nang", "1–3 tuổi", " bé biếng ăn ")).toContain("Yêu cầu thêm của quản lý: bé biếng ăn");
  });
  it("chi phí = token + lượt tìm", () => {
    expect(chiPhiSoan({ vao: 1_000_000, ra: 0, docCache: 0, ghiCache: 0, soLanTim: 10 })).toBeCloseTo(8.1);
  });
});
