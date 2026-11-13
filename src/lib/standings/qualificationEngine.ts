/**
 * Multi-Group Postseason Qualification, Playoff Seeding & Bracket Crossover Engine
 *
 * Implements:
 * - Direct group advancement (e.g. Top N per group)
 * - Multi-flight division of teams (Gold, Silver, Consolation)
 * - Uneven group normalization (FIFA/UEFA standard: drop results vs last place, or PPG)
 * - Cross-group wildcard tie-breaker pipeline
 * - Bracket crossover seeding & placeholder resolution (1A vs 2B, Wildcards, Overall Seeding)
 */

import {
  PlayoffRuleset,
  GroupStandingsInput,
  QualifiedTeamResult,
  MultiGroupQualificationResult,
  BracketMatchupResolution,
  DEFAULT_PLAYOFF_PRESETS,
} from "@/lib/types/qualification";
import { StandingsRowOutput, StandingsGameInput } from "@/lib/types/standings";

/**
 * Normalizes a team's stats by discarding matches played against the last-place team in that group.
 */
function calculateStatsExcludingLastPlace(
  team: StandingsRowOutput,
  groupGames: StandingsGameInput[],
  lastPlaceTeamId: number,
): { points: number; gamesPlayed: number; gd: number; gf: number } {
  let points = 0;
  let gamesPlayed = 0;
  let gf = 0;
  let ga = 0;

  // Find all games involving this team where the opponent was NOT the last-place team
  const eligibleGames = groupGames.filter((g) => {
    if (g.status !== "completed") return false;
    const isHome = g.homeTeamId === team.teamId;
    const isAway = g.awayTeamId === team.teamId;
    if (!isHome && !isAway) return false;

    const opponentId = isHome ? g.awayTeamId : g.homeTeamId;
    return opponentId !== lastPlaceTeamId;
  });

  eligibleGames.forEach((g) => {
    const isHome = g.homeTeamId === team.teamId;
    const teamScore = isHome ? g.homeScore : g.awayScore;
    const oppScore = isHome ? g.awayScore : g.homeScore;

    gamesPlayed++;
    gf += teamScore;
    ga += oppScore;

    if (teamScore > oppScore) {
      points += 3;
    } else if (teamScore === oppScore) {
      points += 1;
    }
  });

  return {
    points,
    gamesPlayed,
    gd: gf - ga,
    gf,
  };
}

/**
 * Main Qualification Engine Entry Point
 */
export function evaluateMultiGroupQualification(
  groups: GroupStandingsInput[],
  ruleset: PlayoffRuleset = DEFAULT_PLAYOFF_PRESETS.TOP_2_ADVANCE_CROSSOVER,
  knockoutGames?: Array<{ id: number; homePlaceholder: string; awayPlaceholder: string }>,
): MultiGroupQualificationResult {
  const directQualifiers: QualifiedTeamResult[] = [];
  const wildcardCandidates: QualifiedTeamResult[] = [];
  const consolationTeams: QualifiedTeamResult[] = [];
  const relegatedTeams: QualifiedTeamResult[] = [];

  const directCount = ruleset.directQualifiersPerGroup ?? 2;
  const wildcardConfig = ruleset.wildcardRule;

  // Compute minimum group size across all groups to identify groups that need normalization
  const groupSizes = groups.map((g) => g.standings.length).filter((s) => s > 0);
  const minGroupSize = groupSizes.length > 0 ? Math.min(...groupSizes) : 0;

  // 1. Process each group
  groups.forEach((group) => {
    const standings = group.standings;
    const groupSize = standings.length;
    const lastPlaceTeam = groupSize > 0 ? standings[groupSize - 1] : null;

    standings.forEach((team, idx) => {
      const groupRank = team.rank ?? idx + 1;

      // Check zones
      const matchingZone = ruleset.zones.find(
        (z) => groupRank >= z.startRank && groupRank <= z.endRank,
      );

      // Check direct qualification
      if (groupRank <= directCount || matchingZone?.type === "DIRECT_QUALIFICATION") {
        directQualifiers.push({
          teamId: team.teamId,
          teamName: team.teamName,
          clubName: team.clubName,
          sourceGroupId: group.groupId,
          sourceGroupName: group.groupName,
          groupRank,
          advancementType: "DIRECT_QUALIFICATION",
          advancementZoneName: matchingZone?.name || "Direct Qualifier",
          normalizedPoints: team.points,
          normalizedGamesPlayed: team.gamesPlayed,
          normalizedGD: team.goalDifference,
          normalizedGF: team.goalsFor,
        });
      }
      // Check wildcard candidate eligibility
      else if (
        wildcardConfig &&
        (wildcardConfig.eligibleGroupRanks.includes(groupRank) ||
          matchingZone?.type === "WILDCARD")
      ) {
        let normPts = team.points;
        let normGP = team.gamesPlayed;
        let normGD = team.goalDifference;
        let normGF = team.goalsFor;

        // Apply Uneven Group Normalization if specified (only for groups larger than the minimum group size)
        if (
          wildcardConfig.normalization === "DROP_LOWEST_TEAM_RESULTS" &&
          groupSize > minGroupSize &&
          lastPlaceTeam &&
          lastPlaceTeam.teamId !== team.teamId
        ) {
          const adjusted = calculateStatsExcludingLastPlace(
            team,
            group.games,
            lastPlaceTeam.teamId,
          );
          normPts = adjusted.points;
          normGP = adjusted.gamesPlayed;
          normGD = adjusted.gd;
          normGF = adjusted.gf;
        }

        wildcardCandidates.push({
          teamId: team.teamId,
          teamName: team.teamName,
          clubName: team.clubName,
          sourceGroupId: group.groupId,
          sourceGroupName: group.groupName,
          groupRank,
          advancementType: "WILDCARD",
          advancementZoneName: matchingZone?.name || "Wildcard Candidate",
          normalizedPoints: normPts,
          normalizedGamesPlayed: normGP,
          normalizedGD: normGD,
          normalizedGF: normGF,
          note:
            wildcardConfig.normalization === "DROP_LOWEST_TEAM_RESULTS" && groupSize > minGroupSize
              ? "Excludes result vs last-place team"
              : undefined,
        });
      }
      // Check Consolation / Silver flight
      else if (matchingZone?.type === "CONSOLATION") {
        consolationTeams.push({
          teamId: team.teamId,
          teamName: team.teamName,
          clubName: team.clubName,
          sourceGroupId: group.groupId,
          sourceGroupName: group.groupName,
          groupRank,
          advancementType: "CONSOLATION",
          advancementZoneName: matchingZone.name,
        });
      }
      // Check Relegation
      else if (matchingZone?.type === "RELEGATION") {
        relegatedTeams.push({
          teamId: team.teamId,
          teamName: team.teamName,
          clubName: team.clubName,
          sourceGroupId: group.groupId,
          sourceGroupName: group.groupName,
          groupRank,
          advancementType: "RELEGATION",
          advancementZoneName: matchingZone.name,
        });
      }
    });
  });

  // 2. Rank Wildcard Candidates
  const tieBreakers = wildcardConfig?.crossGroupTieBreakers || [
    "GROUP_RANK",
    "POINTS_PER_GAME",
    "GOAL_DIFFERENTIAL",
    "GOALS_FOR",
  ];

  wildcardCandidates.sort((a, b) => {
    for (const tb of tieBreakers) {
      if (tb === "GROUP_RANK") {
        if (a.groupRank !== b.groupRank) return a.groupRank - b.groupRank; // Lower rank number is better (e.g. 2nd > 3rd)
      } else if (tb === "POINTS_PER_GAME") {
        const ppgA = (a.normalizedPoints ?? 0) / (a.normalizedGamesPlayed || 1);
        const ppgB = (b.normalizedPoints ?? 0) / (b.normalizedGamesPlayed || 1);
        if (Math.abs(ppgB - ppgA) > 0.0001) return ppgB - ppgA;
      } else if (tb === "TOTAL_POINTS") {
        const ptsA = a.normalizedPoints ?? 0;
        const ptsB = b.normalizedPoints ?? 0;
        if (ptsB !== ptsA) return ptsB - ptsA;
      } else if (tb === "GOAL_DIFFERENTIAL") {
        const gdA = a.normalizedGD ?? 0;
        const gdB = b.normalizedGD ?? 0;
        if (gdB !== gdA) return gdB - gdA;
      } else if (tb === "GOALS_FOR") {
        const gfA = a.normalizedGF ?? 0;
        const gfB = b.normalizedGF ?? 0;
        if (gfB !== gfA) return gfB - gfA;
      }
    }
    return a.teamName.localeCompare(b.teamName);
  });

  const totalWildcards = wildcardConfig?.totalWildcards ?? 0;
  const advancingWildcards = wildcardCandidates.slice(0, totalWildcards);

  // 3. Overall Seeding Assignment
  // Rank #1s from each group first, then #2s, then wildcards
  directQualifiers.sort((a, b) => {
    if (a.groupRank !== b.groupRank) return a.groupRank - b.groupRank;
    const ppgA = (a.normalizedPoints ?? 0) / (a.normalizedGamesPlayed || 1);
    const ppgB = (b.normalizedPoints ?? 0) / (b.normalizedGamesPlayed || 1);
    if (Math.abs(ppgB - ppgA) > 0.0001) return ppgB - ppgA;
    const gdA = a.normalizedGD ?? 0;
    const gdB = b.normalizedGD ?? 0;
    if (gdB !== gdA) return gdB - gdA;
    return (b.normalizedGF ?? 0) - (a.normalizedGF ?? 0);
  });

  let currentSeed = 1;
  directQualifiers.forEach((t) => {
    t.overallSeed = currentSeed++;
  });
  advancingWildcards.forEach((w) => {
    w.overallSeed = currentSeed++;
  });

  const allAdvancingTeams = [...directQualifiers, ...advancingWildcards];

  // 4. Resolve Knockout Bracket Matchups
  let bracketResolutions: BracketMatchupResolution[] | undefined = undefined;
  if (knockoutGames && knockoutGames.length > 0) {
    bracketResolutions = resolveBracketPlaceholders(
      knockoutGames,
      allAdvancingTeams,
      ruleset,
      groups,
    );
  }

  return {
    directQualifiers,
    wildcards: advancingWildcards,
    consolationTeams,
    relegatedTeams,
    allAdvancingTeams,
    wildcardLeaderboard: wildcardCandidates,
    bracketResolutions,
  };
}

/**
 * Resolves placeholder game labels (e.g. "Group A #1", "Wildcard #1") into actual advancing teams.
 */
function resolveBracketPlaceholders(
  games: Array<{ id: number; homePlaceholder: string; awayPlaceholder: string }>,
  advancingTeams: QualifiedTeamResult[],
  ruleset: PlayoffRuleset,
  groups: GroupStandingsInput[],
): BracketMatchupResolution[] {
  // Build lookup index:
  // "GROUP A #1" -> team
  // "1ST GROUP A" -> team
  // "WILDCARD #1" -> team
  // "SEED #1" -> team
  const lookup = new Map<string, QualifiedTeamResult>();

  // 1. Group Rank Lookups
  advancingTeams.forEach((t) => {
    const groupNameUpper = t.sourceGroupName.trim().toUpperCase();
    const rank = t.groupRank;

    lookup.set(`${groupNameUpper} #${rank}`, t);
    lookup.set(`${rank}ST ${groupNameUpper}`, t);
    lookup.set(`${rank}ND ${groupNameUpper}`, t);
    lookup.set(`${rank}RD ${groupNameUpper}`, t);
    lookup.set(`${rank}TH ${groupNameUpper}`, t);
    if (rank === 1) {
      lookup.set(`${groupNameUpper} WINNER`, t);
      lookup.set(`WINNER ${groupNameUpper}`, t);
    } else if (rank === 2) {
      lookup.set(`${groupNameUpper} RUNNER UP`, t);
      lookup.set(`${groupNameUpper} RUNNER-UP`, t);
    }
  });

  // 2. Wildcard Lookups
  const wildcards = advancingTeams.filter((t) => t.advancementType === "WILDCARD");
  wildcards.forEach((w, idx) => {
    const wcIndex = idx + 1;
    lookup.set(`WILDCARD #${wcIndex}`, w);
    lookup.set(`WILDCARD ${wcIndex}`, w);
    lookup.set(`BEST ${wcIndex}ND PLACE`, w);
  });

  // 3. Overall Seed Lookups
  advancingTeams.forEach((t) => {
    if (t.overallSeed) {
      lookup.set(`SEED #${t.overallSeed}`, t);
      lookup.set(`#${t.overallSeed} SEED`, t);
      lookup.set(`SEED ${t.overallSeed}`, t);
    }
  });

  // 4. Custom mappings if defined
  if (ruleset.customMappings) {
    ruleset.customMappings.forEach((cm) => {
      const target = advancingTeams.find(
        (t) =>
          t.sourceGroupName.trim().toUpperCase() === cm.sourceGroup.trim().toUpperCase() &&
          t.groupRank === cm.sourceRank,
      );
      if (target) {
        lookup.set(cm.placeholderMatch.trim().toUpperCase(), target);
      }
    });
  }

  // Resolve each knockout game
  return games.map((game) => {
    const homeClean = game.homePlaceholder.trim().toUpperCase();
    const awayClean = game.awayPlaceholder.trim().toUpperCase();

    const findMatch = (str: string): QualifiedTeamResult | undefined => {
      if (lookup.has(str)) return lookup.get(str);
      for (const [key, team] of lookup.entries()) {
        if (str.includes(key)) return team;
      }
      return undefined;
    };

    const resolvedHome = findMatch(homeClean);
    const resolvedAway = findMatch(awayClean);

    let status: "FULLY_RESOLVED" | "PARTIALLY_RESOLVED" | "UNRESOLVED" = "UNRESOLVED";
    if (resolvedHome && resolvedAway) {
      status = "FULLY_RESOLVED";
    } else if (resolvedHome || resolvedAway) {
      status = "PARTIALLY_RESOLVED";
    }

    return {
      gameId: game.id,
      homePlaceholder: game.homePlaceholder,
      awayPlaceholder: game.awayPlaceholder,
      resolvedHomeTeam: resolvedHome
        ? { teamId: resolvedHome.teamId, teamName: resolvedHome.teamName, seed: resolvedHome.overallSeed }
        : null,
      resolvedAwayTeam: resolvedAway
        ? { teamId: resolvedAway.teamId, teamName: resolvedAway.teamName, seed: resolvedAway.overallSeed }
        : null,
      status,
    };
  });
}
