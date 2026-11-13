import React from "react";
import { verifyAdmin } from "@/lib/auth/auth-utils";
import LeaguesStructureClient from "@/components/admin/LeaguesStructureClient";
import {
  getLeagues,
  getLeagueNodes,
  getTeamSeasons,
  getSeasons,
  getTeamLeagueEnrollments,
} from "@/lib/data/queries";

export default async function AdminLeaguesPage() {
  await verifyAdmin();

  const leagues = await getLeagues();
  const leagueNodes = await getLeagueNodes();
  const teamSeasons = await getTeamSeasons();
  const seasons = await getSeasons();
  const teamEnrollments = await getTeamLeagueEnrollments();

  const leaguesData = leagues.map((l) => ({
    label: l.name,
    value: String(l.id),
  }));

  const leagueNodesOptionsData = leagueNodes.map((n) => ({
    label: `${n.leagueName} - ${n.name}`,
    value: String(n.id),
  }));

  const teamSeasonsData = teamSeasons.map((ts) => ({
    label: `${ts.clubName} - ${ts.teamName} (${ts.seasonName})`,
    value: String(ts.id),
    id: ts.id,
    teamName: ts.teamName,
    clubId: String(ts.clubId),
    clubName: ts.clubName,
    clubType: ts.clubType,
    seasonId: String(ts.seasonId),
    seasonName: ts.seasonName,
  }));

  const seasonsData = seasons.map((s) => ({
    label: s.seasonName,
    value: String(s.id),
  }));

  const activeSeason = seasons.find((s) => s.status === "active") || seasons[0];
  const defaultSeasonId = activeSeason ? String(activeSeason.id) : "";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <LeaguesStructureClient
        leaguesData={leaguesData}
        leagueNodesOptionsData={leagueNodesOptionsData}
        teamSeasonsData={teamSeasonsData}
        seasonsData={seasonsData}
        leaguesRecords={leagues}
        leagueNodesRecords={leagueNodes}
        teamEnrollmentsRecords={teamEnrollments}
        defaultSeasonId={defaultSeasonId}
      />
    </div>
  );
}
