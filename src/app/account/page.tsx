import { AppShell } from "@/components/app-shell";
import { AccountClient } from "@/components/account/account-client";
import { requireCurrentUser } from "@/lib/auth";

type AccountPageProps = {
  searchParams: Promise<{ "email-change"?: string }>;
};

export default async function AccountPage({ searchParams }: AccountPageProps) {
  const user = await requireCurrentUser();
  const { "email-change": emailChangeToken } = await searchParams;

  return (
    <AppShell
      title="Account"
      eyebrow="Identity"
      description="Manage your account details, sign-in security, and registered users."
    >
      <AccountClient currentUser={user} emailChangeToken={emailChangeToken} />
    </AppShell>
  );
}