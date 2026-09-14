import { describe, it, expect } from "vitest";

// Luật quản trị nhân sự — tách khỏi server action để test được không cần CSDL.
// Hai luật này là thứ chặn leo thang quyền khi có 50-100 job.

/** Vai trò được phép GÁN cho người khác, theo vai trò cao nhất của người thao tác. */
export function vaiTroDuocGan(
  vaiTroCaoNhat: "admin" | "project_admin" | "ql",
): string[] {
  if (vaiTroCaoNhat === "admin")
    return ["admin", "project_admin", "ql", "sale", "resale"];
  if (vaiTroCaoNhat === "project_admin") return ["ql", "sale", "resale"];
  return ["sale", "resale"];
}

/**
 * LUẬT TẬP CON: chỉ đụng được tài khoản mà MỌI job của họ nằm trong phạm vi mình quản.
 * Vá lỗ hổng 21/08 — trước đây chỉ cần chung MỘT job là qua.
 */
export function duocDungTaiKhoan(
  jobCuaTarget: number[],
  phamViActor: number[],
): boolean {
  if (jobCuaTarget.length === 0) return false;
  return jobCuaTarget.every((pid) => phamViActor.includes(pid));
}

describe("vaiTroDuocGan — chặn leo thang quyền", () => {
  it("QL chỉ gán được sale/resale, không tự nhân bản QL", () => {
    expect(vaiTroDuocGan("ql")).toEqual(["sale", "resale"]);
    expect(vaiTroDuocGan("ql")).not.toContain("ql");
    expect(vaiTroDuocGan("ql")).not.toContain("project_admin");
  });

  it("quản trị job gán được tới QL, KHÔNG tạo được quản trị job khác", () => {
    expect(vaiTroDuocGan("project_admin")).toContain("ql");
    expect(vaiTroDuocGan("project_admin")).not.toContain("project_admin");
  });

  it("không ai ngoài admin hệ thống tạo được admin hệ thống", () => {
    expect(vaiTroDuocGan("admin")).toContain("admin");
    expect(vaiTroDuocGan("project_admin")).not.toContain("admin");
    expect(vaiTroDuocGan("ql")).not.toContain("admin");
  });
});

describe("duocDungTaiKhoan — luật tập con", () => {
  const JOB_A = 1;
  const JOB_B = 2;

  it("CHẶN: QL job A đụng người kiêm nhiệm job A+B", () => {
    // Đây là lỗ hổng thật: đặt lại mật khẩu người đó rồi đăng nhập để đọc job B.
    // Hiện có 4 người kiêm nhiệm 2 job nên đường này đi được thật.
    expect(duocDungTaiKhoan([JOB_A, JOB_B], [JOB_A])).toBe(false);
  });

  it("CHO: người chỉ thuộc đúng các job mình quản", () => {
    expect(duocDungTaiKhoan([JOB_A], [JOB_A])).toBe(true);
    expect(duocDungTaiKhoan([JOB_A, JOB_B], [JOB_A, JOB_B])).toBe(true);
  });

  it("CHẶN: người chưa thuộc job nào — để admin hệ thống lo", () => {
    expect(duocDungTaiKhoan([], [JOB_A, JOB_B])).toBe(false);
  });

  it("CHẶN: người hoàn toàn ngoài phạm vi", () => {
    expect(duocDungTaiKhoan([JOB_B], [JOB_A])).toBe(false);
  });
});
