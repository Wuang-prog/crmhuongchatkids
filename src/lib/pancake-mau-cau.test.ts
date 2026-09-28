import { describe, it, expect } from "vitest";
import { timMauCau } from "@/lib/pancake";

/** Mẫu câu Pancake không có tài liệu — bộ dò phải chịu được vài hình dạng hay gặp. */
describe("timMauCau", () => {
  it("đọc quick_replies: ký tự tắt, chủ đề, chữ và ẢNH", () => {
    const U = (n: number) => `https://content.pancake.vn/2-24/2024/10/8/anh${n}.jpg`;
    const j = {
      success: true,
      settings: {
        quick_replies: [
          { shortcut: "chao", topic: "Chào hỏi", messages: [{ message: "Chào chị ạ" }] },
          { shortcut: "Stk", messages: [{ message: "Ngân hàng ABC", photos: [{ url: U(1) }] }] },
          { shortcut: "Lottexanh", messages: [{ photos: [{ url: U(2) }, { url: U(3) }] }] },
        ],
      },
    };
    expect(timMauCau(j)).toEqual([
      { tieuDe: "chao", noiDung: "Chào chị ạ", soAnh: 0, anh: [], chuDe: "Chào hỏi" },
      { tieuDe: "Stk", noiDung: "Ngân hàng ABC", soAnh: 1, anh: [U(1)], chuDe: null },
      { tieuDe: "Lottexanh", noiDung: "", soAnh: 2, anh: [U(2), U(3)], chuDe: null },
    ]);
  });

  it("đọc dạng phẳng name + text", () => {
    expect(timMauCau({ data: [{ name: "hỏi", text: "Mẹ cần tư vấn gì ạ" }] })).toEqual([
      { tieuDe: "hỏi", noiDung: "Mẹ cần tư vấn gì ạ", soAnh: 0, anh: [], chuDe: null },
    ]);
  });

  it("không có mẫu câu → null", () => {
    expect(timMauCau({ settings: { tags: [{ id: 1, color: "#fff" }] } })).toBeNull();
  });
});
