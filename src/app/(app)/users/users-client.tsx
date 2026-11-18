"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  HeartHandshake,
  LoaderCircle,
  Pencil,
  PhoneCall,
  Trash2,
  UserRoundPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/user-avatar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ROLE_LABEL } from "@/lib/format";
import { createUser, deleteUser, updateUser } from "./actions";
import { laDoiPage } from "@/lib/vai-tro";
import { OHoSo, type CoHoSo } from "./ho-so-nhan-vien";
import { ChucDanhBadge } from "@/components/chuc-danh-badge";

type UserRow = {
  id: number;
  username: string;
  displayName: string;
  role: string;
  active: boolean;
  /** MỤC 15 — đang cầm bao nhiêu data: lead cần gọi + khách đang chăm sau bán. */
  callCount: number;
  careCount: number;
  projectIds: number[];
  /** Hồ sơ cá nhân đã điền mục nào (23/10/2026) — chỉ admin thấy cột này. */
  hoSo: CoHoSo;
  /** Chức danh NS / PS / LS tháng này (18/11/2026). */
  chucDanh: { ma: string; doanhThu: number } | null;
  /** Ảnh đại diện (18/11/2026). */
  anh: string | null;
};
type ProjectOpt = { id: number; name: string };

function ProjectChecks({
  projects,
  value,
  onChange,
}: {
  projects: ProjectOpt[];
  value: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      {projects.map((p) => (
        <label key={p.id} className="flex items-center gap-1.5 text-sm">
          <Checkbox
            checked={value.includes(p.id)}
            onCheckedChange={(c: boolean | "indeterminate") =>
              onChange(
                c === true
                  ? [...value, p.id]
                  : value.filter((id) => id !== p.id),
              )
            }
          />
          {p.name}
        </label>
      ))}
    </div>
  );
}

export type NhanSuPageOpt = { id: number; ten: string; projectId: number };

function CreateDialog({
  actorRole,
  projects,
  nhanSuPage,
}: {
  actorRole: string;
  projects: ProjectOpt[];
  /** Người trong hộp thư chưa có tài khoản — tạo cho họ là đội Page (28/09/2026). */
  nhanSuPage: NhanSuPageOpt[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("sale");
  const [projectIds, setProjectIds] = useState<number[]>(
    projects.length === 1 ? [projects[0].id] : [],
  );
  const [pending, startTransition] = useTransition();
  /**
   * GIỮ LẠI NHỮNG GÌ NGƯỜI DÙNG ĐÃ GÕ KHI LỖI (03/09/2026).
   *
   * Trước đây form dùng `action={submit}` với ô nhập không điều khiển: React tự XOÁ
   * TRẮNG form ngay khi form action chạy xong, kể cả khi thất bại. Trùng username, mật
   * khẩu dưới 6 ký tự, mất mạng… đều bắt QL gõ lại từ đầu cả 3 ô. Nay giữ bằng state và
   * chỉ xoá khi tạo THÀNH CÔNG.
   */
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [nhanSuId, setNhanSuId] = useState<number | null>(null);

  function submit() {
    startTransition(async () => {
      const res = await createUser({
        username: username.trim(),
        displayName: displayName.trim(),
        password,
        role: role as "ql" | "sale" | "resale" | "cskh" | "sale_page" | "ke_toan" | "kho" | "marketing",
        projectIds,
        nhanSuId: laDoiPage(role) ? nhanSuId : null,
      });
      if (res.ok) {
        toast.success(
          res.noiVoi
            ? `Đã tạo tài khoản · nối với "${res.noiVoi}" trong hộp thư`
            : "Đã tạo tài khoản",
        );
        setNhanSuId(null);
        setUsername("");
        setDisplayName("");
        setPassword("");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserRoundPlus />
          Thêm người
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Tạo tài khoản</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label htmlFor="cu-username">Username</Label>
            <Input
              id="cu-username"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoCapitalize="none"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cu-display">Tên hiển thị</Label>
            <Input
              id="cu-display"
              name="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cu-pass">Mật khẩu (≥ 6 ký tự)</Label>
            <Input
              id="cu-pass"
              name="password"
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Vai trò</Label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:min-h-11"
            >
              <option value="sale">Telesale — gọi lead (đội TLsale)</option>
              <option value="resale">Resale — chăm sóc sau bán (đội TLsale)</option>
              <option value="cskh">CSKH page — hộp thư, đơn đi nguồn CSKH</option>
              <option value="sale_page">Sale page — hộp thư, đơn đi nguồn theo page (KT/KM)</option>
              {actorRole === "admin" && <option value="ql">Quản lý (leader)</option>}
              {actorRole === "admin" && (
                <>
                  <option value="ke_toan">Kế toán — xem tiền & đơn (chỉ xem)</option>
                  <option value="kho">Kho tổng — xem đơn + tồn kho</option>
                  <option value="marketing">Marketing — quảng cáo & phễu, ẩn SĐT</option>
                </>
              )}
            </select>
          </div>
          {laDoiPage(role) && nhanSuPage.length > 0 && (
            <div className="space-y-1.5">
              <Label>Là ai trong hộp thư</Label>
              <select
                value={nhanSuId ?? ""}
                onChange={(e) => {
                  const id = e.target.value ? Number(e.target.value) : null;
                  setNhanSuId(id);
                  const ns = nhanSuPage.find((n) => n.id === id);
                  if (ns && !displayName.trim()) setDisplayName(ns.ten);
                  if (ns && !projectIds.includes(ns.projectId))
                    setProjectIds([...projectIds, ns.projectId]);
                }}
                className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full rounded-lg border px-2 text-sm outline-none focus-visible:ring-3 pointer-coarse:min-h-11"
              >
                <option value="">Tự khớp theo tên hiển thị</option>
                {nhanSuPage.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.ten}
                    {projects.length > 1
                      ? ` · ${projects.find((p) => p.id === n.projectId)?.name ?? ""}`
                      : ""}
                  </option>
                ))}
              </select>
              <p className="text-muted-foreground text-xs">
                Nối để người này thấy đúng đơn Nhanh và tin nhắn mang tên mình.
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Thuộc project</Label>
            <ProjectChecks
              projects={projects}
              value={projectIds}
              onChange={setProjectIds}
            />
          </div>
          <Button
            type="submit"
            disabled={pending}
            className="w-full pointer-coarse:min-h-11"
          >
            {pending && <LoaderCircle className="animate-spin" />}
            Tạo tài khoản
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  user,
  projects,
  actorRole,
  actorId,
}: {
  user: UserRow;
  projects: ProjectOpt[];
  actorRole: string;
  actorId: number;
}) {
  const isSelf = user.id === actorId;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [projectIds, setProjectIds] = useState(user.projectIds);
  const [editRole, setEditRole] = useState(user.role);
  const [pending, startTransition] = useTransition();
  // Vai được phép đặt: admin đặt mọi vai; QL chỉ sale/resale (server chặn lại lần nữa).
  const roleOptions =
    actorRole === "admin"
      ? (["admin", "ql", "sale", "resale", "cskh", "sale_page", "ke_toan", "kho", "marketing"] as const)
      : (["sale", "resale", "cskh", "sale_page"] as const);

  function submit(formData: FormData) {
    const password = String(formData.get("password") ?? "");
    startTransition(async () => {
      const res = await updateUser({
        userId: user.id,
        displayName: String(formData.get("displayName") ?? ""),
        ...(password ? { password } : {}),
        // NÂNG/GIẢM QUYỀN — chỉ gửi khi thực sự đổi (server vẫn tự kiểm whitelist).
        ...(editRole !== user.role
          ? { role: editRole as (typeof roleOptions)[number] }
          : {}),
        projectIds,
      });
      if (res.ok) {
        toast.success("Đã lưu");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Sửa ${user.displayName}`}>
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">
            Sửa · {user.username}
          </DialogTitle>
        </DialogHeader>
        <form action={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={`eu-display-${user.id}`}>Tên hiển thị</Label>
            <Input
              id={`eu-display-${user.id}`}
              name="displayName"
              defaultValue={user.displayName}
              required
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`eu-role-${user.id}`}>Vai trò (nâng / giảm quyền)</Label>
            <select
              id={`eu-role-${user.id}`}
              value={editRole}
              onChange={(e) => setEditRole(e.target.value)}
              disabled={isSelf}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 disabled:opacity-60 pointer-coarse:min-h-11"
            >
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
              {!(roleOptions as readonly string[]).includes(user.role) && (
                <option value={user.role}>{ROLE_LABEL[user.role]}</option>
              )}
            </select>
            <p className="text-muted-foreground text-xs">
              {isSelf
                ? "Không thể tự đổi vai trò của chính mình."
                : "Đổi vai để nâng/giảm quyền. Tài khoản sale vẫn nhận được khách chăm sóc (kiêm nhiệm)."}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`eu-pass-${user.id}`}>
              Đặt lại mật khẩu (bỏ trống nếu giữ nguyên)
            </Label>
            <Input
              id={`eu-pass-${user.id}`}
              name="password"
              type="text"
              className="pointer-coarse:min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Thuộc project</Label>
            <ProjectChecks
              projects={projects}
              value={projectIds}
              onChange={setProjectIds}
            />
          </div>
          <Button
            type="submit"
            disabled={pending}
            className="w-full pointer-coarse:min-h-11"
          >
            {pending && <LoaderCircle className="animate-spin" />}
            Lưu
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteButton({ user }: { user: UserRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    startTransition(async () => {
      const res = await deleteUser({ userId: user.id });
      if (res.ok) {
        toast.success(`Đã xóa ${user.displayName}`);
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="text-destructive hover:text-destructive size-8"
          aria-label={`Xóa ${user.displayName}`}
        >
          <Trash2 />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading">Xóa tài khoản?</DialogTitle>
          <DialogDescription>
            Xóa vĩnh viễn <b>{user.displayName}</b> ({user.username}). Chỉ xóa được
            khi user chưa có lead/hoạt động nào — nếu đã có, hãy Khóa thay vì xóa.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Hủy
          </Button>
          <Button variant="destructive" onClick={confirmDelete} disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" />}
            Xóa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UsersClient({
  actorId,
  actorRole,
  users,
  projects,
  nhanSuPage = [],
}: {
  actorId: number;
  actorRole: string;
  users: UserRow[];
  projects: ProjectOpt[];
  nhanSuPage?: NhanSuPageOpt[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  function toggleActive(u: UserRow, active: boolean) {
    startTransition(async () => {
      const res = await updateUser({ userId: u.id, active });
      if (res.ok) {
        toast.success(active ? `Đã mở khóa ${u.displayName}` : `Đã khóa ${u.displayName}`);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        icon={Users}
        title="Người dùng"
        description={
          <>
            <span className="tabular-nums">{users.length}</span> tài khoản · khóa
            active = mất truy cập ngay
          </>
        }
        actions={<CreateDialog actorRole={actorRole} projects={projects} nhanSuPage={nhanSuPage} />}
        className="mb-4"
      />

      {/* Mobile: card dọc — không cuộn ngang */}
      <ul className="space-y-2 md:hidden">
        {users.map((u) => {
          const editable =
            actorRole === "admin"
              ? u.role !== "admin" || u.id === actorId
              : u.role === "sale" || u.role === "resale" || laDoiPage(u.role);
          const projectNames =
            u.projectIds
              .map((id) => projects.find((p) => p.id === id)?.name)
              .filter(Boolean)
              .join(", ") || "—";
          return (
            <li key={u.id} className="hc-panel p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <UserAvatar name={u.displayName} src={u.anh} className="size-8 shrink-0" />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <span className="truncate">{u.displayName}</span>
                      {u.chucDanh && <ChucDanhBadge ma={u.chucDanh.ma} doanhThu={u.chucDanh.doanhThu} />}
                    </span>
                    <span className="text-muted-foreground block truncate font-mono text-xs">
                      {u.username}
                    </span>
                  </span>
                </span>
                <Switch
                  checked={u.active}
                  disabled={u.id === actorId || (!editable && u.role !== "admin")}
                  onCheckedChange={(c: boolean) => toggleActive(u, c)}
                  aria-label={`Active ${u.displayName}`}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="bg-primary/10 text-primary rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[0.05em] uppercase">
                  {ROLE_LABEL[u.role]}
                </span>
                <span className="text-muted-foreground min-w-0 truncate text-sm">
                  {projectNames}
                </span>
              </div>
              {/* MỤC 15 — đang cầm bao nhiêu data (kiểm soát tải nhân sự). Ẩn với admin
                  (không giữ data trực tiếp). */}
              {u.role !== "admin" && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="bg-muted/60 inline-flex items-center gap-1 rounded-md px-2 py-1">
                    <PhoneCall className="text-status-moi size-3.5" aria-hidden />
                    Cần gọi
                    <b className="text-foreground tabular-nums">{u.callCount}</b>
                  </span>
                  <span className="bg-muted/60 inline-flex items-center gap-1 rounded-md px-2 py-1">
                    <HeartHandshake
                      className="text-status-chot size-3.5"
                      aria-hidden
                    />
                    Đang chăm
                    <b className="text-foreground tabular-nums">{u.careCount}</b>
                  </span>
                  <span className="text-muted-foreground inline-flex items-center gap-1 px-1">
                    Tổng
                    <b className="text-foreground tabular-nums">
                      {u.callCount + u.careCount}
                    </b>
                  </span>
                </div>
              )}
              {editable && u.role !== "admin" && (
                <div className="border-border mt-2 flex items-center gap-1 border-t pt-2">
                  <EditDialog user={u} projects={projects} actorRole={actorRole} actorId={actorId} />
                  {u.id !== actorId && <DeleteButton user={u} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="hidden md:block">
        <Table className="min-w-[640px]">
          <TableHeader>
            <TableRow>
              <TableHead>Username</TableHead>
              <TableHead>Tên hiển thị</TableHead>
              <TableHead>Vai trò</TableHead>
              <TableHead>Project</TableHead>
              <TableHead>Active</TableHead>
              {actorRole === "admin" && <TableHead>Hồ sơ</TableHead>}
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => {
              const editable =
                actorRole === "admin"
                  ? u.role !== "admin" || u.id === actorId
                  : u.role === "sale" || u.role === "resale" || laDoiPage(u.role);
              return (
                <TableRow key={u.id}>
                  <TableCell className="font-mono text-sm">{u.username}</TableCell>
                  <TableCell className="font-medium">
                    <span className="flex items-center gap-2">
                      <UserAvatar name={u.displayName} src={u.anh} className="size-7" />
                      {u.displayName}
                      {u.chucDanh && <ChucDanhBadge ma={u.chucDanh.ma} doanhThu={u.chucDanh.doanhThu} />}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="bg-primary/10 text-primary rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[0.05em] uppercase">
                      {ROLE_LABEL[u.role]}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {u.projectIds
                      .map((id) => projects.find((p) => p.id === id)?.name)
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={u.active}
                      disabled={u.id === actorId || (!editable && u.role !== "admin")}
                      onCheckedChange={(c: boolean) => toggleActive(u, c)}
                      aria-label={`Active ${u.displayName}`}
                    />
                  </TableCell>
                  {actorRole === "admin" && (
                    <TableCell>
                      <OHoSo userId={u.id} co={u.hoSo} />
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex items-center justify-end gap-0.5">
                      {editable && u.role !== "admin" && (
                        <EditDialog user={u} projects={projects} actorRole={actorRole} actorId={actorId} />
                      )}
                      {editable && u.role !== "admin" && u.id !== actorId && (
                        <DeleteButton user={u} />
                      )}
                      {(!editable || u.role === "admin") && (
                        <span className="text-muted-foreground/40 pr-2 text-sm">
                          —
                        </span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
