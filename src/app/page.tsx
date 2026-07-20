import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { logout } from "./login/actions";

export default async function HomePage() {
  const user = await requireUser();

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading">HC CRM</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>
            Xin chào <span className="font-semibold">{user.displayName}</span>{" "}
            <span className="bg-primary/10 text-primary rounded-md px-2 py-0.5 font-mono text-[11px] tracking-[0.06em] uppercase">
              {
                {
                  admin: "Admin",
                  ql: "Quản lý",
                  telesale: "Telesale",
                  resale: "Resale",
                }[user.role]
              }
            </span>
          </p>
          <p className="text-muted-foreground text-sm">
            Giao diện quản lý lead sẽ được xây ở Phase 1C.
          </p>
          <form action={logout}>
            <Button variant="outline" type="submit">
              <LogOut />
              Đăng xuất
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
