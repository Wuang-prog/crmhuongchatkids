// Trích ảnh/video từ khối đính kèm Facebook lưu trong conversation_messages.dinh_kem.
// Cấu trúc: { data: [ { image_data:{url,preview_url} | video_data:{url,preview_url}
//                       | generic_template:{media_url} }, ... ] }
export type MediaTin = { url: string; video: boolean };

export function mediaDinhKem(dinhKem: unknown): MediaTin[] {
  const data = (dinhKem as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const ra: MediaTin[] = [];
  for (const a of data as Record<string, unknown>[]) {
    const img = a.image_data as { url?: string; preview_url?: string } | undefined;
    const vid = a.video_data as { url?: string; preview_url?: string } | undefined;
    const gen = a.generic_template as { media_url?: string } | undefined;
    if (img?.preview_url || img?.url) {
      ra.push({ url: String(img.preview_url ?? img.url), video: false });
    } else if (vid?.preview_url || vid?.url) {
      // Video nặng + hết hạn nhanh → chỉ hiện ẢNH ĐẠI DIỆN (preview) kèm nhãn video.
      ra.push({ url: String(vid.preview_url ?? vid.url), video: true });
    } else if (gen?.media_url) {
      ra.push({ url: String(gen.media_url), video: false });
    }
  }
  return ra;
}
