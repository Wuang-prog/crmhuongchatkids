import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pushDangKy, thongBaoCaiDat } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { LOAI_THONG_BAO } from "@/lib/thong-bao/noi-dung";
import { ThongBaoClient } from "./thong-bao-client";

export const metadata = { title: "Thông báo · Hương Chất Kids - CRM" };

/**
 * THÔNG BÁO ĐẨY (28/09/2026) — mỗi người tự bật trên TỪNG MÁY (điện thoại, máy tính) và
 * chọn loại muốn nhận. iPhone: chỉ nhận khi mở CRM từ biểu tượng trên Màn hình chính.
 */
export default async function ThongBaoPage() {
  const user = await requireUser();
  const [caiDat, may] = await Promise.all([
    db.query.thongBaoCaiDat.findFirst({ where: eq(thongBaoCaiDat.userId, user.id) }),
    db
      .select({ id: pushDangKy.id, thietBi: pushDangKy.thietBi, createdAt: pushDangKy.createdAt })
      .from(pushDangKy)
      .where(eq(pushDangKy.userId, user.id)),
  ]);
  const bat = {
    tin_moi: caiDat?.tinMoi ?? true,
    chia_khach: caiDat?.chiaKhach ?? true,
    viec_hom_nay: caiDat?.viecHomNay ?? true,
    hen_goi: caiDat?.henGoi ?? true,
    don_hoan: caiDat?.donHoan ?? true,
    don_moi: caiDat?.donMoi ?? true,
  };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Thông báo"
        description="Nhận thông báo trên điện thoại / máy tính kể cả khi không mở CRM."
      />
      <ThongBaoClient
        khoaCongKhai={process.env.VAPID_PUBLIC_KEY ?? ""}
        loai={LOAI_THONG_BAO.filter((l) => !l.chiAdmin || user.role === "admin")}
        bat={bat}
        dsMay={may.map((m) => ({
          id: m.id,
          thietBi: m.thietBi ?? "Thiết bị",
          luc: m.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
