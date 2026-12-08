import { Suspense } from "react";

import { AppShell } from "@/components/app-shell";
import { MembershipClient } from "@/components/membership/membership-client";
import { GlassSurface } from "@/components/ui/glass-surface";
import { getCurrentUser } from "@/lib/auth";

export default async function MembershipPage() {
  const user = await getCurrentUser();

  return (
    <AppShell
      title="Membership"
      eyebrow="Plans & billing"
      description="Browse plans and support the project; sign in to choose a plan or manage billing."
    >
      <Suspense fallback={<GlassSurface className="panel min-h-[280px] rounded-[1.75rem]" />}>
        <MembershipClient
          isAuthenticated={Boolean(user)}
          initialBuyerName={user?.name ?? ""}
          initialBuyerEmail={user?.email ?? ""}
        />
      </Suspense>
    </AppShell>
  );
}
