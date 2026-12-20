import type { Metadata } from "next";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { ComposeBroadcast } from "@/components/messaging/compose-broadcast";
import { requireSchoolAdmin } from "@/lib/authz";
import { BROADCAST_MAX_RECIPIENTS } from "@/lib/messaging/recipients";
import { getWallet, listMessagingCandidates } from "@/lib/queries/messaging";
import { getContactPhone } from "@/lib/queries/schools";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: "New message",
};

/** Administrators only; anyone else is shown a 404, as for other admin pages. */
export default async function NewMessagePage(
  props: PageProps<"/schools/[schoolId]/messaging/new">,
) {
  const { schoolId } = await props.params;
  const { school, user } = await requireSchoolAdmin(schoolId);

  const [{ candidates, classes }, wallet, contactPhone] = await Promise.all([
    listMessagingCandidates(school.id),
    getWallet(school.id),
    // The number the server will append when this user sends.
    getContactPhone(school.id, user.id),
  ]);

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Messaging", href: `/schools/${school.id}/messaging` },
          { label: "New message" },
        ]}
      />

      <PageHeader
        title="New message"
        description={`Write it once, then choose whose parents receive it. It goes to Parent 1's number. Each number is texted once, even when siblings share it, and one message can reach up to ${BROADCAST_MAX_RECIPIENTS} parents.`}
      />

      <ComposeBroadcast
        schoolId={school.id}
        schoolName={school.name}
        candidates={candidates}
        classes={classes}
        walletBalance={wallet.balance}
        contactPhone={contactPhone}
        wording={wordingFor(school)}
      />
    </main>
  );
}
