import { redirect } from "next/navigation";
import { getPrincipal } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getPrincipal();
  if (!me) redirect("/admin/login");
  const repo = await getRepo();
  return <AdminShell demo={repo.mode === "memory"} user={{ name: me.name, role: me.role }}>{children}</AdminShell>;
}
