import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { getSession, sessionNeedsRefresh } from "@/lib/discord-auth";
import { resolveDashboardGuildAccess } from "@/lib/discord-permissions";
import { isDiscordOAuthConfigured } from "@/lib/integration-config";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ server?: string }>;
}) {
  const session = await getSession();
  if (!session) {
    redirect(isDiscordOAuthConfigured() ? "/api/auth/discord/login" : "/servers");
  }

  const { server: serverId } = await searchParams;
  if (!serverId || !/^\d{17,20}$/.test(serverId)) redirect("/servers");
  if (sessionNeedsRefresh(session)) {
    redirect(`/api/auth/refresh?returnTo=${encodeURIComponent(`/dashboard?server=${serverId}`)}`);
  }

  const result = await resolveDashboardGuildAccess(
    session.user,
    session.accessToken,
    serverId,
  );

  if (result.status !== "ok") redirect("/servers");

  return (
    <DashboardShell
      serverId={serverId}
      serverName={result.access.guildName}
      isGlobalOwner={result.access.isGlobalOwner}
      canAccessStaffChat={result.access.canAccessStaffChat}
      canManageAnnouncements={result.access.canManageAnnouncements}
      user={session.user}
    />
  );
}
