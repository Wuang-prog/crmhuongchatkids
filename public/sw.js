/* HC CRM — service worker (28/09/2026): CHỈ để nhận thông báo đẩy. Không cache trang
 * (CRM luôn cần số liệu mới) — mọi request vẫn đi thẳng lên máy chủ như cũ. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { tieuDe: "HC CRM", noiDung: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(d.tieuDe || "HC CRM", {
      body: d.noiDung || "",
      tag: d.tag || undefined,
      // Cùng tag (vd tin tiếp của cùng khách) → vẫn rung/kêu lại.
      renotify: Boolean(d.tag),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: d.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    (async () => {
      const ds = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of ds) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          await c.focus();
          if ("navigate" in c) return c.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});

// Trình duyệt tự đổi khoá đăng ký → gửi khoá mới lên máy chủ (cookie đăng nhập đi kèm).
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil(
    (async () => {
      const sub =
        e.newSubscription ||
        (await self.registration.pushManager.subscribe(e.oldSubscription.options));
      await fetch("/api/thong-bao/dang-ky", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
    })(),
  );
});
