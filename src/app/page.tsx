import { requireUser } from "@/lib/auth";
import { logout } from "./login/actions";

export default async function HomePage() {
  const user = await requireUser();

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="rounded-2xl bg-white p-8 shadow">
        <h1 className="text-2xl font-bold text-gray-900">HC CRM</h1>
        <p className="mt-2 text-gray-600">
          Xin chào <span className="font-semibold">{user.displayName}</span>{" "}
          <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
            {user.role === "admin" ? "Admin" : "Telesale"}
          </span>
        </p>
        <p className="mt-4 text-sm text-gray-400">
          Giao diện quản lý lead sẽ được xây ở Phase 1C.
        </p>
        <form action={logout} className="mt-6">
          <button
            type="submit"
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
          >
            Đăng xuất
          </button>
        </form>
      </div>
    </main>
  );
}
