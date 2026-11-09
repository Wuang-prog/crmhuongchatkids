import { kichThuocThuNho } from "@/lib/ai/hoi-ai-thuan";

/**
 * Thu nhỏ thành JPEG ngay trên máy: nhẹ mạng, đỡ chi phí, và iPhone chụp HEIC cũng gửi được.
 * Thử lần lượt từng mức [cạnh dài, chất lượng] tới khi dưới `byteToiDa`. Trả về data URL.
 */
export async function thuNhoAnh(tep: File, buoc: readonly (readonly [number, number])[], byteToiDa: number): Promise<string> {
  const url = URL.createObjectURL(tep);
  try {
    const img = new Image();
    await new Promise((ok, loi) => {
      img.onload = ok;
      img.onerror = loi;
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    for (const [canh, chatLuong] of buoc) {
      const c = kichThuocThuNho(img.naturalWidth, img.naturalHeight, canh);
      canvas.width = c.rong;
      canvas.height = c.cao;
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.rong, c.cao);
      ctx.drawImage(img, 0, 0, c.rong, c.cao);
      const data = canvas.toDataURL("image/jpeg", chatLuong);
      if (((data.length - 23) / 4) * 3 <= byteToiDa) return data;
    }
    throw new Error("qua_lon");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Data URL thành dữ liệu nhị phân để tải lên (nhẹ hơn base64 một phần ba). */
export function dataUrlThanhBlob(data: string): Blob {
  const nhiPhan = atob(data.slice(data.indexOf(",") + 1));
  const byte = new Uint8Array(nhiPhan.length);
  for (let i = 0; i < nhiPhan.length; i++) byte[i] = nhiPhan.charCodeAt(i);
  return new Blob([byte], { type: "image/jpeg" });
}
