// Back-office sign-in. Nothing here describes how the site is configured: the demo hint only appears when the site
// really runs without a database (and then the demo password path is the only way in). After an owner's password the
// same page shows the second step: the authenticator app's code, or setting the app up the first time.
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { OwnerSecondStep } from "@/components/admin/OwnerSecondStep";
import { isSupabaseConfigured } from "@/lib/data";
import { ownerLoginStep } from "@/lib/auth";
import { NOINDEX } from "@/lib/seo";

export const metadata = { title: "Masuk", robots: NOINDEX };
export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const s = await ownerLoginStep();
  if (s.step === "in") redirect("/admin");
  if (s.step === "code" || s.step === "enroll") return <OwnerSecondStep mode={s.step} />;
  return <AdminLoginForm demo={!isSupabaseConfigured()} />;
}
