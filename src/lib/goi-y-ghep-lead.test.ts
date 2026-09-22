import { describe, expect, it, vi } from "vitest";

// Chỉ test phần THUẦN — chặn "server-only" và db để import được ngoài Next.
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/ho-so-khach", () => ({ thongKeMuaTheoLead: vi.fn() }));

import { chonUngVien, chuanHoaTen } from "./goi-y-ghep-lead";

const uv = (id: number, soDonGiao: number, createdAt: string) => ({
  id,
  soDonGiao,
  createdAt,
});

describe("chuanHoaTen", () => {
  it("bỏ khoảng trắng thừa, thường hoá, GIỮ dấu", () => {
    expect(chuanHoaTen("  Nguyễn   Thị  Dung ")).toBe("nguyễn thị dung");
    expect(chuanHoaTen(null)).toBe("");
  });
});

describe("chonUngVien", () => {
  it("≤5 lead: bày hết, đã mua trước, rồi mới tạo trước", () => {
    const ds = [
      uv(1, 0, "2026-09-01"),
      uv(2, 3, "2026-01-01"),
      uv(3, 0, "2026-09-10"),
      uv(4, 1, "2026-05-01"),
    ];
    // đã mua: 4 (05/2026) mới hơn 2 (01/2026); chưa mua: 3 (10/09) mới hơn 1 (01/09)
    expect(chonUngVien(ds, 4).map((x) => x.id)).toEqual([4, 2, 3, 1]);
  });

  it("tên phổ biến (>5 lead): chỉ giữ người đã mua, tối đa 3", () => {
    const ds = [
      uv(1, 0, "2026-09-01"),
      uv(2, 2, "2026-01-01"),
      uv(3, 5, "2026-03-01"),
      uv(4, 1, "2026-05-01"),
      uv(5, 1, "2026-06-01"),
      uv(6, 0, "2026-07-01"),
    ];
    const r = chonUngVien(ds, 40);
    expect(r).toHaveLength(3);
    expect(r.every((x) => x.soDonGiao > 0)).toBe(true);
    // đã mua nhau thì mới tạo gần đây trước
    expect(r.map((x) => x.id)).toEqual([5, 4, 3]);
  });

  it("tên phổ biến mà không ai đã mua → không gợi ý gì", () => {
    expect(
      chonUngVien([uv(1, 0, "2026-09-01"), uv(2, 0, "2026-09-02")], 30),
    ).toEqual([]);
  });

  it("không sửa mảng đầu vào", () => {
    const ds = [uv(1, 0, "2026-09-01"), uv(2, 1, "2026-01-01")];
    chonUngVien(ds, 2);
    expect(ds.map((x) => x.id)).toEqual([1, 2]);
  });
});
