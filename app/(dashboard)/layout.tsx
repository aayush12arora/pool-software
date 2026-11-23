import { getAuthContext } from "@/lib/auth/session";
import { getSettings } from "@/services/settings.service";
import { SessionProvider } from "@/components/layout/session-provider";
import { AppShell } from "@/components/layout/app-shell";
import { InactiveAccount } from "@/components/layout/inactive-account";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuthContext();
  if (!auth) return <InactiveAccount />;
  const s = await getSettings();
  return (
    <SessionProvider
      value={{
        ...auth,
        club: { name: s.club_name, logoUrl: s.logo_url, timezone: s.timezone, staffCanVerifyUpi: s.staff_can_verify_upi, staffMaxDiscount: s.staff_max_discount_percent },
      }}
    >
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
