import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  getLeagueById,
  getLeagueNodeSeasons,
  getSeasons,
  getTeamSeasonRecords,
  getGames,
} from "@/lib/data/queries";
import { resolveStandingsRuleset } from "@/lib/standings/resolveStandingsRuleset";
import { STANDINGS_PRESETS } from "@/lib/types/standings";
import ScenarioSimulatorClient, { ScenarioDivisionData } from "@/components/league/ScenarioSimulatorClient";

export const dynamic = "force-dynamic";

export default async function LeagueScenariosPage({
  params,
}: {
  params: Promise<{ leagueId: string }>;
}) {
  const { leagueId } = await params;
  const idNumber = Number(leagueId);
  if (isNaN(idNumber)) notFound();

  const league = await getLeagueById(idNumber);
  if (!league) notFound();

  const seasons = await getSeasons();
  const activeSeason = seasons.find((s) => s.isCurrent) || seasons[0];
  const activeSeasonId = activeSeason?.id;

  const [nodeSeasons, allGames, resolvedRuleset] = await Promise.all([
    getLeagueNodeSeasons(idNumber, activeSeasonId, true),
    getGames({ leagueId: idNumber, seasonId: activeSeasonId }),
    resolveStandingsRuleset(idNumber),
  ]);

  const divisionsRaw = await Promise.all(
    nodeSeasons.map(async (ns) => {
      const standings = await getTeamSeasonRecords(ns.id);
      if (standings.length === 0) return null;

      const enrolledTeamIds = new Set(standings.map((t) => Number(t.teamSeasonId)));
      const divisionGames = allGames.filter(
        (g) => enrolledTeamIds.has(g.homeTeamSeasonId) || enrolledTeamIds.has(g.awayTeamSeasonId),
      );

      const completedGames = divisionGames
        .filter((g) => g.status === "completed")
        .map((g) => ({
          id: g.id,
          homeTeamId: g.homeTeamSeasonId,
          awayTeamId: g.awayTeamSeasonId,
          homeScore: g.homeScore ?? 0,
          awayScore: g.awayScore ?? 0,
          status: g.status,
          countsForStandings: true,
        }));

      const unplayedFixtures = divisionGames
        .filter((g) => g.status === "scheduled" || g.status === "in_progress")
        .map((g) => ({
          id: g.id,
          startDate: g.startDate,
          startTime: g.startTime,
          status: g.status,
          homeTeamId: g.homeTeamSeasonId,
          homeTeamName: g.homeTeamName,
          homeClubName: g.homeClubName,
          awayTeamId: g.awayTeamSeasonId,
          awayTeamName: g.awayTeamName,
          awayClubName: g.awayClubName,
          homeScore: g.homeScore,
          awayScore: g.awayScore,
        }));

      const div: ScenarioDivisionData = {
        id: ns.id,
        leagueNodeId: ns.leagueNodeId,
        leagueNodeName: ns.leagueNodeName,
        fullPath: ns.fullPath,
        seasonName: ns.seasonName,
        teams: standings.map((s) => ({
          teamId: Number(s.teamSeasonId),
          teamName: s.teamName,
          clubName: s.clubName,
          divisionId: ns.id,
        })),
        completedGames,
        unplayedFixtures,
      };
      return div;
    }),
  );

  const divisions = divisionsRaw.filter((d): d is ScenarioDivisionData => d !== null);

  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
      <Suspense fallback={<div className="py-12 text-center text-sm text-muted">Loading simulator...</div>}>
        <ScenarioSimulatorClient
          league={{ id: league.id, name: league.name }}
          divisions={divisions}
          ruleset={resolvedRuleset || STANDINGS_PRESETS.STANDARD_DEFAULT}
        />
      </Suspense>
    </main>
  );
}

