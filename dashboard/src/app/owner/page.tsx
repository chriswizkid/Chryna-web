import { redirect } from "next/navigation";
import { getSession } from "@/lib/discord-auth";
import { isVerifiedGlobalOwner } from "@/lib/require-owner";
import OwnerPanel from "@/components/owner/owner-panel";

export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  const session = await getSession();
  if (!session) {
    redirect("/servers");
  }

  const verified = await isVerifiedGlobalOwner(session.user.id);
  if (!verified) {
    redirect("/servers");
  }

  return (
    <OwnerPanel
      user={{
        username: session.user.global_name || session.user.username,
        avatar: session.user.avatar,
        id: session.user.id,
      }}
    />
  );
}
