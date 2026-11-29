import { describe, it, expect } from "vitest";
import { canViewLead, vaiTroDat, laAdminHeThong, QUAN_LY_JOB } from "./scope";
import type { User } from "@/db/schema";

// Bộ kiểm thử PHÂN QUYỀN THEO JOB.
//
// Vì sao phải có: khảo sát 23/08/2026 đếm 234 chỗ đọc vai trò, 105 chỗ mà bỏ sót là
// mất quyền hoặc LỘ quyền giữa các job. Với 50-100 job × 4 vai trò thì số tổ hợp
// (vai trò × job × hành động) không rà tay nổi nữa — phải có test chốt lại.
//
// Ca quan trọng nhất: NGƯỜI KIÊM NHIỆM. Hiện đã có 4 người làm 2 job.

const nguoi = (id: number, role: User["role"]): User =>
  ({ id, role, active: true }) as User;

const JOB_A = 1;
const JOB_B = 2;

const lead = (over: Partial<Parameters<typeof canViewLead>[1]> = {}) => ({
  projectId: JOB_A,
  assignedTo: null,
  resaleUserId: null,
  wholesale: false,
  ...over,
});

describe("laAdminHeThong", () => {
  it("chỉ users.role='admin' mới là admin hệ thống", () => {
    expect(laAdminHeThong(nguoi(1, "admin"))).toBe(true);
    expect(laAdminHeThong(nguoi(2, "ql"))).toBe(false);
    expect(laAdminHeThong(nguoi(3, "sale"))).toBe(false);
  });
});

describe("vaiTroDat", () => {
  it("admin hệ thống qua mọi cửa", () => {
    expect(vaiTroDat("admin", ["sale"])).toBe(true);
    expect(vaiTroDat("admin", [])).toBe(true);
  });
  it("không thuộc job thì không qua cửa nào", () => {
    expect(vaiTroDat(null, ["sale", "ql", "project_admin", "resale"])).toBe(false);
  });
  it("quản trị job nằm trong nhóm quản lý", () => {
    expect(vaiTroDat("project_admin", QUAN_LY_JOB)).toBe(true);
    expect(vaiTroDat("ql", QUAN_LY_JOB)).toBe(true);
    expect(vaiTroDat("sale", QUAN_LY_JOB)).toBe(false);
    expect(vaiTroDat("resale", QUAN_LY_JOB)).toBe(false);
  });
});

describe("canViewLead — vai trò theo job", () => {
  it("QL của job A KHÔNG xem được lead job B nơi họ chỉ là sale", () => {
    // Đây đúng là đường rò lead giữa các job mà mô hình vai trò toàn cục gây ra.
    const u = nguoi(10, "ql"); // vai trò toàn cục là ql
    const tv = new Map([
      [JOB_A, "ql" as const],
      [JOB_B, "sale" as const],
    ]);
    // lead của job B, không gán cho họ
    expect(canViewLead(u, lead({ projectId: JOB_B, assignedTo: 99 }), tv)).toBe(false);
    // nhưng lead của job A thì xem được (họ là QL ở đó)
    expect(canViewLead(u, lead({ projectId: JOB_A, assignedTo: 99 }), tv)).toBe(true);
  });

  it("sale ở job B vẫn xem được lead của chính mình ở job B", () => {
    const u = nguoi(10, "ql");
    const tv = new Map([[JOB_B, "sale" as const]]);
    expect(canViewLead(u, lead({ projectId: JOB_B, assignedTo: 10 }), tv)).toBe(true);
  });

  it("quản trị job xem được mọi lead trong job mình", () => {
    const u = nguoi(11, "sale");
    const tv = new Map([[JOB_A, "project_admin" as const]]);
    expect(canViewLead(u, lead({ assignedTo: 99 }), tv)).toBe(true);
  });

  it("quản trị job KHÔNG xem được job khác", () => {
    const u = nguoi(11, "sale");
    const tv = new Map([[JOB_A, "project_admin" as const]]);
    expect(canViewLead(u, lead({ projectId: JOB_B, assignedTo: 99 }), tv)).toBe(false);
  });

  it("resale thấy lead mình chăm + số QL chia gọi cho mình (29/11/2026), không thấy lead người khác", () => {
    const u = nguoi(12, "resale");
    const tv = new Map([[JOB_A, "resale" as const]]);
    expect(canViewLead(u, lead({ resaleUserId: 12 }), tv)).toBe(true);
    expect(canViewLead(u, lead({ assignedTo: 12 }), tv)).toBe(true);
    expect(canViewLead(u, lead({ assignedTo: 99 }), tv)).toBe(false);
  });

  it("KHÁCH SỈ chặn tất cả trừ admin hệ thống, kể cả quản trị job", () => {
    const qtj = nguoi(11, "sale");
    const tv = new Map([[JOB_A, "project_admin" as const]]);
    expect(canViewLead(qtj, lead({ wholesale: true, assignedTo: 11 }), tv)).toBe(false);
    expect(canViewLead(nguoi(1, "admin"), lead({ wholesale: true }), tv)).toBe(true);
  });

  it("không thuộc job nào thì không thấy gì", () => {
    const u = nguoi(13, "ql");
    expect(canViewLead(u, lead(), new Map())).toBe(false);
  });

  it("cách gọi CŨ (mảng id) vẫn chạy như trước — không gãy 26 chỗ đang dùng", () => {
    const ql = nguoi(10, "ql");
    expect(canViewLead(ql, lead({ assignedTo: 99 }), [JOB_A])).toBe(true);
    expect(canViewLead(ql, lead({ assignedTo: 99 }), [JOB_B])).toBe(false);
    const sale = nguoi(14, "sale");
    expect(canViewLead(sale, lead({ assignedTo: 14 }), [JOB_A])).toBe(true);
    expect(canViewLead(sale, lead({ assignedTo: 99 }), [JOB_A])).toBe(false);
  });
});
