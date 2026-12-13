// Back-office sign-in. Nothing here describes how the site is configured: the demo hint only appears when the site
// really runs without a database (and then the demo password path is the only way in).
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { isSupabaseConfigured } from "@/lib/data";
import { NOINDEX } from "@/lib/seo";

export const metadata = { title: "Masuk", robots: NOINDEX };

export default function AdminLoginPage() {
  return <AdminLoginForm demo={!isSupabaseConfigured()} />;
}
