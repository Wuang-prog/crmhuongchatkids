"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { ArrowRight, Briefcase, Search } from "lucide-react";
import { selectProject } from "@/app/(app)/actions";
import { navItemsForRole } from "@/components/app-nav";
import { ProjectDot } from "@/components/project-badge";
import { cn } from "@/lib/utils";

/**
 * BẢNG LỆNH — Ctrl/Cmd + K.
 *
 * Vì sao có: đo trên bản dựng thử với 100 job, bộ chọn job kiểu danh sách xổ dài
 * 2.800px trong khung cao 832px, rộng 210px nên tên job bị cắt, và KHÔNG có ô tìm.
 * QL đa job đổi job hàng chục lần mỗi ngày — riêng cái đó đủ làm hệ thống không dùng
 * nổi khi lên 50-100 job.
 *
 * Gộp luôn điều hướng vào cùng một chỗ: gõ vài chữ là nhảy được sang bất kỳ màn nào,
 * thay vì rà mắt qua 19-20 mục ở thanh bên. Ai quen chuột thì mọi thứ cũ vẫn nguyên.
 *
 * Không thêm thư viện — dựng bằng đúng những gì dự án đã có.
 */

type Job = { id: number; name: string };

/** Sự kiện mở bảng lệnh — ô trong menu trượt điện thoại phát, bản ngoài menu nhận (15/10/2026). */
const SU_KIEN_MO = "hc:mo-bang-lenh";
type Muc =
  | { loai: "job"; id: number; nhan: string; phu: string }
  | { loai: "trang"; href: string; nhan: string; phu: string };

/** Bỏ dấu để gõ "cham soc" cũng ra "Chăm sóc sau bán". */
function boDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function CommandPalette({
  role,
  projects,
  selectedProjectId,
  rail = false,
  truocKhiMo,
}: {
  role: string;
  projects: Job[];
  selectedProjectId: number | null;
  /**
   * Nút mở nằm trong DẢI BIỂU TƯỢNG (thanh bên dưới 1280px): co thành ô vuông chỉ còn
   * kính lúp. KHÔNG được bỏ hẳn nút — máy tính bảng không có Ctrl+K, đây là đường duy
   * nhất để đổi job.
   */
  rail?: boolean;
  /**
   * Nút nằm TRONG menu trượt (Sheet) trên điện thoại (15/10/2026 — chủ: "bản mobile đang bị lỗi việc
   * chuyển project"): Sheet là hộp thoại modal — khoá chạm + giữ tiêu điểm trong nó, nên bảng lệnh
   * mở qua portal nằm SAU, không bấm / gõ được. Đóng menu trước rồi mới mở bảng lệnh.
   */
  truocKhiMo?: () => void;
}) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [q, setQ] = useState("");
  const [chon, setChon] = useState(0);
  const [, startTransition] = useTransition();
  const oRef = useRef<HTMLInputElement>(null);

  /** Mở/đóng + dọn trạng thái NGAY tại chỗ đổi, không đặt state trong effect
      (React Compiler chặn: đặt state trong effect gây kết xuất dây chuyền). */
  const doiMo = useCallback((v: boolean) => {
    setMo(v);
    if (v) {
      setQ("");
      setChon(0);
      // Chờ khung vẽ xong mới focus, nếu không con trỏ không vào ô.
      setTimeout(() => oRef.current?.focus(), 30);
    }
  }, []);

  // Lệnh mở từ ô chọn job trong menu trượt (chỉ bản ngoài menu nghe).
  useEffect(() => {
    if (truocKhiMo) return;
    const mo = () => doiMo(true);
    window.addEventListener(SU_KIEN_MO, mo);
    return () => window.removeEventListener(SU_KIEN_MO, mo);
  }, [doiMo, truocKhiMo]);

  // Ctrl/Cmd+K ở bất kỳ đâu.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        doiMo(true);
      }
      if (e.key === "Escape") setMo(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doiMo]);

  const tatCa = useMemo<Muc[]>(() => {
    const j: Muc[] = projects.map((p) => ({
      loai: "job",
      id: p.id,
      nhan: p.name,
      phu: p.id === selectedProjectId ? "Đang mở" : "Chuyển sang job này",
    }));
    const t: Muc[] = navItemsForRole(role).map((n) => ({
      loai: "trang",
      href: n.href,
      nhan: n.label,
      phu: n.nhom,
    }));
    // Trang hướng dẫn không nằm trong menu (menu đã đầy) — gõ "hướng dẫn" / "help" là tới.
    const hd: Muc = {
      loai: "trang",
      href: "/huong-dan",
      nhan: "Hướng dẫn sử dụng",
      phu: "Trợ giúp · help",
    };
    return [...j, ...t, hd];
  }, [projects, selectedProjectId, role]);

  const loc = useMemo(() => {
    const k = boDau(q.trim());
    if (!k) return tatCa;
    return tatCa.filter(
      (m) => boDau(m.nhan).includes(k) || boDau(m.phu).includes(k),
    );
  }, [q, tatCa]);

  function chay(m: Muc) {
    setMo(false);
    if (m.loai === "trang") {
      router.push(m.href);
      return;
    }
    startTransition(async () => {
      await selectProject(m.id);
      router.refresh();
    });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setChon((i) => Math.min(i + 1, loc.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setChon((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && loc[chon]) {
      e.preventDefault();
      chay(loc[chon]);
    }
  }

  const jobs = loc.filter((m) => m.loai === "job");
  const trangs = loc.filter((m) => m.loai === "trang");

  return (
    <>
      {/* Nút mở — vẫn có cho người dùng chuột, không bắt ai phải nhớ phím tắt. */}
      <button
        type="button"
        onClick={() => {
          if (truocKhiMo) {
            truocKhiMo();
            // Đóng menu là GỠ luôn bản này khỏi trang → nhờ bản NGOÀI menu (thanh bên ẩn trên điện
            // thoại vẫn được gắn) mở bảng lệnh, sau khi menu đóng xong (~300ms).
            setTimeout(() => window.dispatchEvent(new Event(SU_KIEN_MO)), 350);
          } else doiMo(true);
        }}
        className={cn(
          "border-sidebar-border bg-sidebar-accent/78 text-sidebar-foreground hover:bg-sidebar-accent focus-visible:ring-ring/35 flex h-9 w-full items-center gap-2 rounded-xl border px-2.5 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.1),0_12px_28px_-22px_oklch(0.08_0.03_258/0.75)] transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11",
          rail && "max-xl:mx-auto max-xl:size-11 max-xl:justify-center max-xl:px-0",
        )}
        aria-label="Mở bảng lệnh — chuyển job hoặc nhảy màn hình"
        title={
          rail
            ? `Job: ${projects.find((p) => p.id === selectedProjectId)?.name ?? "chưa chọn"} — bấm để đổi`
            : undefined
        }
      >
        <Search className={cn("size-3.5 shrink-0", rail && "max-xl:size-4.5")} aria-hidden />
        <span className={cn("min-w-0 flex-1 truncate text-left", rail && "max-xl:hidden")}>
          {projects.find((p) => p.id === selectedProjectId)?.name ?? "Chọn job"}
        </span>
        {/* Ở dải biểu tượng chỉ hiện từ xl: ghép `md:inline` với `max-xl:hidden` thì
            md:inline thắng (thứ tự CSS) và chữ "Ctrl K" lòi ra ngoài ô vuông 44px. */}
        <kbd
          className={cn(
            "bg-white/12 text-sidebar-foreground/72 hidden rounded px-1 py-0.5 font-mono text-[10px]",
            rail ? "xl:inline" : "md:inline",
          )}
        >
          Ctrl K
        </kbd>
      </button>

      {/* PHẢI render qua portal ra document.body: thanh header (topbar.tsx) có
          backdrop-blur-xl — filter đó biến header thành khung chứa cho position:fixed,
          làm lớp phủ inset-0 bị nhốt trong header thay vì phủ cả màn (lỗi 27/08/2026:
          nền không tối, bảng lệnh dính lệch, nội dung dashboard xuyên qua). */}
      {mo &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-[2px]"
            onClick={() => setMo(false)}
            role="presentation"
          >
          <div
            className="bg-popover text-popover-foreground border-border w-full max-w-[520px] overflow-hidden rounded-xl border shadow-[0_30px_90px_-45px_oklch(0.18_0.03_252/0.58),0_0_0_1px_oklch(1_0_0/0.72)_inset]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Bảng lệnh"
          >
            <div className="border-border flex items-center gap-2 border-b px-3">
              <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
              <input
                ref={oRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setChon(0);
                }}
                onKeyDown={onKeyDown}
                placeholder="Gõ tên job hoặc tên màn hình…"
                className="h-12 w-full bg-transparent text-sm outline-none"
              />
            </div>

            <div className="max-h-[52vh] overflow-y-auto p-1.5">
              {loc.length === 0 && (
                <p className="text-muted-foreground px-3 py-6 text-center text-sm">
                  Không có mục nào khớp “{q}”.
                </p>
              )}

              {jobs.length > 0 && (
                <Nhom nhan="Job">
                  {jobs.map((m) => {
                    const i = loc.indexOf(m);
                    return (
                      <Dong
                        key={`j${(m as { id: number }).id}`}
                        dangChon={i === chon}
                        onClick={() => chay(m)}
                        onMouseEnter={() => setChon(i)}
                        icon={
                          <ProjectDot seed={String((m as { id: number }).id)} />
                        }
                        nhan={m.nhan}
                        phu={m.phu}
                      />
                    );
                  })}
                </Nhom>
              )}

              {trangs.length > 0 && (
                <Nhom nhan="Màn hình">
                  {trangs.map((m) => {
                    const i = loc.indexOf(m);
                    return (
                      <Dong
                        key={`t${(m as { href: string }).href}`}
                        dangChon={i === chon}
                        onClick={() => chay(m)}
                        onMouseEnter={() => setChon(i)}
                        icon={
                          <ArrowRight
                            className="text-muted-foreground size-3.5"
                            aria-hidden
                          />
                        }
                        nhan={m.nhan}
                        phu={m.phu}
                      />
                    );
                  })}
                </Nhom>
              )}
            </div>

            <div className="border-border text-muted-foreground flex items-center gap-3 border-t px-3 py-2 text-[11px]">
              <span>↑↓ chọn</span>
              <span>Enter mở</span>
              <span>Esc đóng</span>
              <span className="ml-auto flex items-center gap-1">
                <Briefcase className="size-3" aria-hidden />
                {projects.length} job
              </span>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}

function Nhom({ nhan, children }: { nhan: string; children: React.ReactNode }) {
  return (
    <div className="mb-1">
      <p className="text-muted-foreground px-2.5 pt-1.5 pb-1 text-[10px] font-semibold tracking-[0.06em] uppercase">
        {nhan}
      </p>
      {children}
    </div>
  );
}

function Dong({
  dangChon,
  onClick,
  onMouseEnter,
  icon,
  nhan,
  phu,
}: {
  dangChon: boolean;
  onClick: () => void;
  onMouseEnter: () => void;
  icon: React.ReactNode;
  nhan: string;
  phu: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
        dangChon ? "bg-primary text-primary-foreground font-semibold" : "hover:bg-accent",
      )}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{nhan}</span>
      <span className={cn("shrink-0 text-[11px]", dangChon ? "text-primary-foreground/75" : "text-muted-foreground")}>{phu}</span>
    </button>
  );
}
