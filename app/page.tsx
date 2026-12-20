import { Building2 } from "lucide-react";
import { redirect } from "next/navigation";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { EmptyState } from "@/components/shared/empty-state";
import { defaultLandingPath, getCurrentUser } from "@/lib/authz";

/**
 * Entry point: send each visitor wherever their role belongs.
 *
 * A school user with no membership has nowhere to go — there is no
 * cross-school page for them — so this renders an explanation instead of
 * redirecting, which would otherwise bounce between here and the login page.
 */
export default async function RootPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const destination = await defaultLandingPath(user);

  if (destination) {
    redirect(destination);
  }

  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-lg flex-1 items-center px-6 py-16">
      <EmptyState
        title="No school assigned to your account"
        description="You are signed in, but your account is not a member of any school yet. Ask a system administrator to grant you access."
        Icon={Building2}
        action={<SignOutButton variant="outline" />}
      />
    </main>
  );
}
