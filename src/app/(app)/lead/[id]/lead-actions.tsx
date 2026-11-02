"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Phone, TriangleAlert, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LEAD_STATUSES,
  STATUS_META,
  type LeadStatusValue,
} from "@/lib/status-meta";
import { MIN_MONEY_VND } from "@/lib/money";
import { formatMoney } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import {
  HEN_PRESETS,
  henPresetInput,
  toVnInput,
  vnInputToIso,
} from "@/lib/hen-presets";
import { cn } from "@/lib/utils";

/**
 * ── GIỜ HẸN: luôn quy chiếu GIỜ VN, không bao giờ dùng giờ máy ──────────────────────
 * Toàn bộ phép tính mốc hẹn (offset +7) nằm ở `@/lib/hen-presets` để test được — xem
 * `hen-presets.test.ts`. KHÔNG dùng `setHours`/`getHours` của máy ở đây.
 */

/** Gợi ý mặc định khi chọn "Hẹn lại": +2 giờ kể từ bây giờ (tương đối → luôn đúng). */
function goiYHenLai(): string {
  return toVnInput(new Date(Date.now() + 2 * 3_600_000));
}

/**
 * TRẠNG THÁI LƯU NGAY 1 CHẠM — không cần nhập thêm gì.
 * Ngoài danh sách này:
 *  · `hen_lai` BẮT BUỘC có mốc hẹn (lead hẹn lại không mốc = rơi khỏi mọi hàng gọi,
 *    13 khách thật đã nằm im như vậy) → phải mở ô chọn giờ rồi bấm Lưu.
 *  · `chot` bắt buộc giá trị thật ≥ sàn và bắn Purchase CAPI (không rút lại được)
 *    → phải nhập tiền rồi bấm Lưu.
 *  · `len_don` do hệ thống set khi đơn Nhanh tạo thành công.
 */
const INSTANT_STATUSES: LeadStatusValue[] = ["moi", "dang_goi", "bo"];

export function LeadActions({
  leadId,
  phone,
  status,
  henLaiAt,
  realValue,
  leadValue,
  isManager,
  assignedTo,
  telesales,
  leadName,
  leadAddress,
  afterStatus,
  cuoi,
}: {
  leadId: number;
  phone: string;
  status: LeadStatusValue;
  henLaiAt: string | null;
  realValue: number | null;
  leadValue: number | null;
  isManager: boolean;
  assignedTo: number | null;
  telesales: { id: number; displayName: string }[];
  leadName: string;
  leadAddress: string;
  // Chèn NGAY SAU lưới trạng thái (vd CTA "Lên đơn" cho lead đã chốt → sale thấy
  // ngay, không phải cuộn qua form sửa tên/địa chỉ/giá trị).
  afterStatus?: ReactNode;
  /** Dưới nút "Lưu thay đổi" (02/11/2026: ô ghi chú nội bộ vào đơn Nhanh). */
  cuoi?: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [targetStatus, setTargetStatus] = useState<LeadStatusValue>(status);
  // Trạng thái ĐÃ NẰM TRONG DB theo hiểu biết của màn này. Tách khỏi `targetStatus` để
  // nút "Lưu thay đổi" biết còn gì chưa lưu sau khi nút trạng thái đã tự lưu (optimistic).
  const [savedStatus, setSavedStatus] = useState<LeadStatusValue>(status);
  // Lead ĐANG ở "hẹn lại" mà thiếu mốc (13 lead thật trong audit) → gợi ý sẵn +2 giờ,
  // sale mở lead ra là sửa được ngay thay vì phải tự đoán là nó đang hỏng.
  // Lazy init: `goiYHenLai()` đọc đồng hồ → chỉ được chạy 1 lần lúc mount, không phải
  // mỗi lần render (giá trị render sau bị vứt đi mà vẫn tốn một lần gọi hàm không thuần).
  const [henLai, setHenLai] = useState(() =>
    henLaiAt ? toVnInput(henLaiAt) : status === "hen_lai" ? goiYHenLai() : "",
  );
  // Mốc "bây giờ" từ đồng hồ chung (tự nhích 30 giây/lần). Nhờ nó, "giờ hẹn ở quá khứ"
  // là giá trị DẪN XUẤT lúc render — không đọc `Date.now()` trong thân component (hàm
  // không thuần, render lại ra kết quả khác) và cũng không cần state phụ đi đồng bộ.
  // Tab mở treo 3 tiếng rồi mới bấm: đồng hồ đã nhích nên mốc cũ tự sáng đỏ.
  const bayGio = useNow();
  // Prefill "Giá trị thật" = real_value nếu có, else value gốc (khách chốt ở giá
  // đã báo) → sale chỉ sửa khi khác; tránh chốt bỏ trống làm doanh thu về 0.
  const defaultRealValue =
    realValue !== null
      ? String(realValue)
      : leadValue != null
        ? String(leadValue)
        : "";
  const [value, setValue] = useState(defaultRealValue);
  const [note, setNote] = useState("");
  // B2: sửa tên/địa chỉ giao khi chốt (khách đổi lúc gọi)
  const [name, setName] = useState(leadName);
  const [address, setAddress] = useState(leadAddress);

  const showHenLai = targetStatus === "hen_lai";
  const showValue = targetStatus === "chot" || targetStatus === "len_don";
  // A.2: chốt BẮT BUỘC giá trị thật > 0 (không cho doanh thu/CAPI về 0₫) VÀ ≥ sàn
  // MIN_MONEY_VND (gõ thiếu số 0 → bắn giá rác lên Meta, không rút lại được).
  const valueNum = value.trim() === "" ? NaN : Number(value);
  const valueOk = !showValue || valueNum >= MIN_MONEY_VND;
  // Chỉ TÔ ĐỎ sau khi sale đã đụng vào ô (gõ hoặc rời ô). Lead chưa có giá mà mở
  // "Chốt" là thấy đỏ ngay dù chưa làm gì — cảm giác bị mắng vô cớ (soi 14/09/2026).
  // Nút Lưu vẫn khoá theo valueOk, đây chỉ là lúc nào nói cho họ biết.
  const [daChamGia, setDaChamGia] = useState(false);
  const hienLoiGia = !valueOk && (daChamGia || value.trim() !== "");
  /**
   * MỐC HẸN LÀ BẮT BUỘC khi chọn "Hẹn lại". Trước đây bỏ trống vẫn lưu được → lead
   * `hen_lai` không mốc rơi khỏi MỌI hàng gọi (13 khách thật đã nằm im như vậy). Chặn
   * ngay ở nút Lưu, không để đi tới API rồi báo lỗi.
   */
  const henLaiIso = showHenLai ? vnInputToIso(henLai) : null;
  const henLaiTrong = showHenLai && !henLaiIso;
  // Giữ NGUYÊN mốc cũ của lead đang hẹn quá hạn thì KHÔNG bắt lỗi (sale chỉ ghi thêm
  // ghi chú) — khớp đúng luật đang enforce ở route /api/leads/[id]/status.
  const giuMocCu = henLai === toVnInput(henLaiAt);
  const henLaiQuaKhu = Boolean(
    henLaiIso && !giuMocCu && new Date(henLaiIso).getTime() <= bayGio,
  );
  const henLaiOk = !showHenLai || (!henLaiTrong && !henLaiQuaKhu);
  const changed =
    targetStatus !== savedStatus ||
    note.trim() !== "" ||
    (showHenLai && henLai !== toVnInput(henLaiAt)) ||
    (showValue &&
      (value !== defaultRealValue ||
        name.trim() !== leadName ||
        address.trim() !== leadAddress));

  function logCall() {
    // fire-and-forget — không chặn tel: link (nhưng log lỗi, không nuốt im lặng)
    fetch(`/api/leads/${leadId}/call`, { method: "POST" }).catch((e) =>
      console.error("logCall failed:", e),
    );
  }

  function save() {
    // Lưới cuối phía client — nút đã disabled, nhưng phím Enter/script không đi qua nút.
    if (!henLaiOk || !valueOk) return;
    // Mốc gợi ý +2h có thể TRÔI QUA giữa 2 nhịp đồng hồ (30 giây) → kiểm lại đúng
    // khoảnh khắc bấm Lưu. API cũng chặn lần nữa (client không phải lưới cuối).
    if (showHenLai && henLaiIso && !giuMocCu) {
      if (new Date(henLaiIso).getTime() <= Date.now()) {
        toast.error("Giờ hẹn đã trôi qua — chọn lại mốc hẹn.");
        return;
      }
    }
    startTransition(async () => {
      const body: Record<string, unknown> = { status: targetStatus };
      if (henLaiIso) body.henLaiAt = henLaiIso;
      if (showValue) {
        body.realValue = value.trim() === "" ? null : Number(value);
        if (name.trim() && name.trim() !== leadName) body.name = name.trim();
        if (address.trim() !== leadAddress) body.address = address.trim();
      }
      if (note.trim()) body.note = note.trim();

      const res = await fetch(`/api/leads/${leadId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        toast.success(`Đã lưu · ${STATUS_META[targetStatus].label}`);
        setSavedStatus(targetStatus);
        setNote("");
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        // API trả `message` tiếng Việt cho lỗi nghiệp vụ (thiếu giờ hẹn, giá trị đơn
        // quá nhỏ…) — hiện nguyên câu đó, mã lỗi trần không giúp sale sửa được gì.
        toast.error(data?.message ?? loiTiengViet(data?.error, res.status, "Chưa lưu được"));
      }
    });
  }

  /**
   * Bấm nút trạng thái = XONG (1 chạm) với những trạng thái không cần nhập thêm.
   * Trước đây phải bấm trạng thái RỒI bấm "Lưu thay đổi" — 2 chạm cho 1 việc, trên
   * điện thoại còn phải cuộn xuống tìm nút Lưu. Nút "Lưu" nay chỉ còn phục vụ ô ghi
   * chú / giá trị / mốc hẹn.
   *
   * Optimistic: tô sáng nút ngay rồi mới gọi API; API lỗi thì TRẢ VỀ trạng thái cũ và
   * báo nguyên câu lỗi tiếng Việt — không để màn hình nói dối là đã lưu.
   */
  function pickStatus(s: LeadStatusValue) {
    setTargetStatus(s);
    // Chọn "Hẹn lại" mà chưa có mốc → điền sẵn +2 giờ (giờ VN). Không để ô trống: bỏ
    // trống là lead rơi khỏi hàng gọi.
    if (s === "hen_lai" && !henLai) setHenLai(goiYHenLai());
    if (!INSTANT_STATUSES.includes(s) || s === savedStatus || pending) return;
    // ĐANG Ở TRẠNG THÁI CHỐT thì KHÔNG lưu 1 chạm: rời `chot`/`len_don` là xóa
    // `closed_at` → đơn biến mất khỏi doanh thu tháng và báo cáo bán hàng. Việc đó
    // phải đi qua nút "Lưu thay đổi" (chạm có chủ đích), không phải lỡ tay quẹt trúng.
    if (savedStatus === "chot" || savedStatus === "len_don") return;

    const truoc = savedStatus;
    // Ghi chú đang gõ dở đi CÙNG chuyến — sale gõ "không nghe máy" rồi bấm "Bỏ" thì
    // cả hai cùng vào, không rơi mất ghi chú cũng không phải bấm Lưu lần nữa.
    const ghiChu = note.trim();
    setSavedStatus(s);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/leads/${leadId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: s, ...(ghiChu ? { note: ghiChu } : {}) }),
        });
        if (res.ok) {
          toast.success(`Đã lưu · ${STATUS_META[s].label}`);
          if (ghiChu) setNote("");
          router.refresh();
        } else {
          const data = await res.json().catch(() => null);
          setSavedStatus(truoc);
          setTargetStatus(truoc);
          toast.error(
            data?.message ?? loiTiengViet(data?.error, res.status, "Chưa lưu được"),
          );
        }
      } catch {
        setSavedStatus(truoc);
        setTargetStatus(truoc);
        toast.error("Lỗi mạng — chưa lưu được, thử lại.");
      }
    });
  }

  function assign(telesaleId: string) {
    startTransition(async () => {
      const res = await fetch("/api/leads/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [leadId], telesaleId: Number(telesaleId) }),
      });
      if (res.ok) {
        toast.success("Đã gán lead");
        router.refresh();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(loiTiengViet(data?.error, res.status, "Chưa gán được"));
      }
    });
  }

  return (
    <Card className="hc-panel">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="font-heading text-sm">Xử lý lead</CardTitle>
        {isManager && telesales.length > 0 && (
          <Select
            value={assignedTo ? String(assignedTo) : undefined}
            onValueChange={assign}
          >
            {/* `telesales` LUÔN chứa người đang giữ lead (ghép ở page.tsx) — nếu thiếu
                thì Radix không tìm thấy item khớp `value` và hiện Ô RỖNG, QL tưởng lead
                chưa có ai phụ trách rồi gán chồng lên. */}
            <SelectTrigger
              size="sm"
              className="w-40 pointer-coarse:h-11"
              aria-label="Gán cho sale"
            >
              <UserRoundPlus className="size-3.5" />
              <SelectValue placeholder="Gán sale" />
            </SelectTrigger>
            <SelectContent>
              {telesales.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <Button asChild size="lg" className="h-11 w-full text-base">
          <a href={`tel:${phone}`} onClick={logCall}>
            <Phone />
            Gọi {phone}
          </a>
        </Button>

        <div>
          {/* 03/09/2026 — NÓI ĐÚNG Ô NÀO TỰ LƯU. Trước đây ghi trống "bấm là lưu ngay"
              cho cả 6 ô, trong khi chỉ Mới/Đang gọi/Bỏ mới lưu thật. Sale bấm "Hẹn lại"
              thấy ô sáng lên + ô giờ hẹn tự điền → tưởng xong, quét sang lead kế → MẤT
              MỐC HẸN (đúng loại lỗi đã làm 13 khách nằm im, xem chú thích đầu file). */}
          <p className="text-muted-foreground mb-1 text-xs font-medium">
            Trạng thái{" "}
            {savedStatus !== "chot" && savedStatus !== "len_don" && (
              <span className="text-muted-foreground/70 font-normal">
                · Mới / Đang gọi / Bỏ lưu ngay khi bấm
              </span>
            )}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {LEAD_STATUSES.filter((s) => s !== "cho_chia").map((s) => {
              const meta = STATUS_META[s];
              const active = targetStatus === s;
              // "Lên đơn" KHÔNG bấm tay được — hệ thống tự set khi đẩy đơn sang Nhanh
              // thành công. Bấm tay = lead báo đã lên đơn mà không có vận đơn nào.
              const locked = s === "len_don" && status !== "len_don";
              return (
                <button
                  key={s}
                  type="button"
                  disabled={locked}
                  title={
                    locked
                      ? "Tự động chuyển khi đẩy đơn sang Nhanh.vn thành công"
                      : undefined
                  }
                  onClick={() => pickStatus(s)}
                  className={cn(
                    "flex min-h-10 flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-11",
                    "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border",
                    active
                      ? "border-transparent shadow-[0_8px_22px_-18px_currentColor]"
                      : "border-border bg-card text-muted-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.72)] hover:border-primary/40 hover:bg-primary/6",
                  )}
                  style={
                    active
                      ? {
                          color: `var(${meta.cssVar})`,
                          backgroundColor: `color-mix(in oklab, var(${meta.cssVar}) 12%, transparent)`,
                          boxShadow: `inset 0 0 0 1.5px var(${meta.cssVar})`,
                        }
                      : undefined
                  }
                  aria-pressed={active}
                >
                  <meta.Icon className="size-4" aria-hidden />
                  {meta.label}
                </button>
              );
            })}
          </div>
          {/* 11/08/2026 — NÓI RA LÝ DO NÚT BỊ MỜ. "Lên đơn" cố tình khoá (hệ thống tự
              bật khi đẩy đơn sang Nhanh thành công), nhưng lời giải thích lại nằm ở
              tooltip — trên điện thoại không rê chuột được nên người bán chỉ thấy một
              nút mờ và tưởng phần mềm hỏng. */}
          {/* 14/09/2026 — chỉ nói khi lead ĐÃ CHỐT (lúc sale mới nghĩ tới ô này); lead
              đang gọi mà đọc ba dòng về "Lên đơn" là nhiễu. Câu ngắn, không "mờ là đúng". */}
          {status === "chot" && (
            <p className="text-muted-foreground mt-1.5 text-xs">
              “Lên đơn” sẽ tự sáng khi đơn được đẩy sang Nhanh.vn.
            </p>
          )}
          {/* CẢNH BÁO CHƯA LƯU — ô đang chọn không thuộc nhóm tự lưu thì phải bấm nút
              "Lưu thay đổi" bên dưới, nếu không mốc hẹn/giá trị vừa gõ sẽ mất trắng.
              03/09/2026 — BẮT THÊM CA LEAD ĐÃ CHỐT: `pickStatus` cố ý KHÔNG lưu 1 chạm
              khi lead đang ở chot/len_don, nhưng ô vẫn sáng lên. Khách huỷ đơn, sale bấm
              "Bỏ" trên lead đã chốt → nhìn như xong, quét sang lead kế → DB vẫn `chot`,
              đơn huỷ vẫn nằm trong doanh thu. Trước đây điều kiện loại trừ đúng 3 trạng
              thái INSTANT nên ca này không có một chữ cảnh báo nào. */}
          {targetStatus !== savedStatus &&
            (!INSTANT_STATUSES.includes(targetStatus) ||
              savedStatus === "chot" ||
              savedStatus === "len_don") && (
              <p className="text-accent-warm mt-1.5 flex items-start gap-1 text-xs font-medium">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>
                  Chưa lưu — điền đủ thông tin bên dưới rồi bấm{" "}
                  <b>“Lưu thay đổi”</b> mới ghi vào hệ thống.
                </span>
              </p>
            )}
        </div>

        {afterStatus}

        {showHenLai && (
          <div className="space-y-1.5">
            <Label htmlFor="hen-lai">
              Hẹn gọi lại lúc <span className="text-destructive">*</span>
            </Label>
            <DateField
              id="hen-lai"
              type="datetime-local"
              required
              value={henLai}
              onChange={setHenLai}
              className={cn(!henLaiOk && "[&>input]:border-destructive")}
            />
            {/* Chip hẹn nhanh — 1 chạm thay vì mở lịch native rồi xoay 4 bánh xe trên
                điện thoại. Mốc tính theo GIỜ VN (offset +7), không theo giờ máy. */}
            <div className="flex flex-wrap gap-1.5">
              {HEN_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setHenLai(henPresetInput(p.key))}
                  className="border-border bg-card text-muted-foreground hover:border-primary/40 hover:bg-primary/6 hover:text-primary inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium shadow-[inset_0_1px_0_oklch(1_0_0/0.72)] transition-colors pointer-coarse:min-h-11"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {henLaiTrong && (
              <p className="text-destructive text-xs">
                Bắt buộc chọn giờ hẹn — không có mốc hẹn thì lead biến mất khỏi hàng
                cần gọi, không ai gọi lại khách nữa.
              </p>
            )}
            {henLaiQuaKhu && (
              <p className="text-destructive text-xs">
                Giờ hẹn đang ở quá khứ — chọn lại mốc trong tương lai.
              </p>
            )}
            {henLaiOk && (
              <p className="text-muted-foreground text-xs">
                Giờ Việt Nam. Mặc định gợi ý sau 2 giờ nữa.
              </p>
            )}
          </div>
        )}

        {showValue && (
          <div className="space-y-1.5">
            <Label htmlFor="ship-name-close">Tên người nhận</Label>
            <Input
              id="ship-name-close"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Label htmlFor="ship-addr-close" className="pt-1">
              Địa chỉ giao
            </Label>
            <Textarea
              id="ship-addr-close"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh…"
            />
          </div>
        )}

        {showValue && (
          <div className="space-y-1.5">
            <Label htmlFor="real-value">
              Giá trị thật khi chốt (₫) <span className="text-destructive">*</span>
            </Label>
            <Input
              id="real-value"
              type="number"
              inputMode="numeric"
              min={MIN_MONEY_VND}
              step={1000}
              required
              placeholder="vd 550000"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => setDaChamGia(true)}
              aria-invalid={hienLoiGia}
              className={cn(hienLoiGia && "border-destructive")}
            />
            {hienLoiGia && (
              <p className="text-destructive text-xs">
                {value.trim() === ""
                  ? "Nhập số tiền khách chốt thì mới lưu được."
                  : `Số này dưới ${formatMoney(MIN_MONEY_VND)} — thiếu số 0? Doanh thu ghi sai sẽ không sửa lại được.`}
              </p>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="note">Ghi chú nhanh</Label>
          <Textarea
            id="note"
            rows={2}
            placeholder="vd: khách hẹn chiều gọi lại…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <Button
          onClick={save}
          disabled={pending || !changed || !valueOk || !henLaiOk}
          className="h-11 w-full"
        >
          {pending && <LoaderCircle className="animate-spin" />}
          Lưu thay đổi
        </Button>
        {cuoi}
      </CardContent>
    </Card>
  );
}
