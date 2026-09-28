import { describe, it, expect } from "vitest";
import { timMauCau } from "@/lib/pancake";

/** Mẫu câu Pancake không có tài liệu — bộ dò phải chịu được vài hình dạng hay gặp. */
describe("timMauCau", () => {
  it("đọc mảng quick_replies với messages là mảng đối tượng", () => {
    const j = {
      success: true,
      settings: {
        quick_replies: [
          { shortcut: "chao", messages: [{ message: "Chào chị ạ" }] },
          { shortcut: "Stk", messages: [{ message: "Ngân hàng ABC", photos: [{ url: "x" }] }] },
          { shortcut: "Lottex", messages: [{ photos: [{ url: "a" }, { url: "b" }] }] },
        ],
      },
    };
    expect(timMauCau(j)).toEqual([
      { tieuDe: "chao", noiDung: "Chào chị ạ", soAnh: 0 },
      { tieuDe: "Stk", noiDung: "Ngân hàng ABC", soAnh: 1 },
      { tieuDe: "Lottex", noiDung: "", soAnh: 2 },
    ]);
  });

  it("đọc dạng phẳng name + text", () => {
    expect(timMauCau({ data: [{ name: "hỏi", text: "Mẹ cần tư vấn gì ạ" }] })).toEqual([
      { tieuDe: "hỏi", noiDung: "Mẹ cần tư vấn gì ạ", soAnh: 0 },
    ]);
  });

  it("không có mẫu câu → null", () => {
    expect(timMauCau({ settings: { tags: [{ id: 1, color: "#fff" }] } })).toBeNull();
  });
});
