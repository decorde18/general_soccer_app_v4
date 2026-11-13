/**
 * Standings Mathematical Projector & Clinching Engine
 *
 * Computes:
 * - Remaining games per team
 * - Maximum & Minimum possible points
 * - Highest & Lowest possible finish rank
 * - Clinching & Elimination status (Division title, Playoff qualification)
 * - Magic number for table leaders
 */

import { StandingsRuleset } from "@/lib/types/standings";
import {
  TeamProjectionResult,
  ProjectionsOptions,
  UnplayedMatchInput,
  ClinchBadge,
  ClinchStatus,
} from "@/lib/types/projections";

export interface StandingsInputRow {
  teamSeasonId: number;
  teamName: string;
  clubName?: string;
  points: number;
  gamesPlayed: number;
  rank?: number;
}

/**
 * Format a number to an ordinal string (e.g. 1 -> "1st", 2 -> "2nd", 3 -> "3rd")
 */
export function formatOrdinal(n: number): string {
  const pr = new Intl.PluralRules("en-US", { type: "ordinal" });
  const suffixes: Record<string, string> = {
    one: "st",
    two: "nd",
    few: "rd",
    other: "th",
  };
  return `${n}${suffixes[pr.select(n)] || "th"}`;
}

/**
 * Format finish range string (e.g. "1st", "1st - 3rd")
 */
export function formatFinishRange(highest: number, lowest: number): string {
  if (highest === lowest) {
    return formatOrdinal(highest);
  }
  return `${formatOrdinal(highest)} - ${formatOrdinal(lowest)}`;
}

/**
 * Calculate standings projections and clinching status
 */
export function calculateStandingsProjections(
  standings: StandingsInputRow[],
  unplayedMatches: UnplayedMatchInput[] = [],
  ruleset?: StandingsRuleset | null,
  options?: ProjectionsOptions,
): Map<number, TeamProjectionResult> {
  const resultMap = new Map<number, TeamProjectionResult>();
  if (!standings || standings.length === 0) return resultMap;

  const ptsPerWin = options?.pointsPerWin ?? ruleset?.pointSystem?.winPoints ?? 3;
  const ptsPerLoss = options?.pointsPerLoss ?? ruleset?.pointSystem?.lossPoints ?? 0;
  const playoffSpots = options?.playoffSpots ?? null;

  // 1. First pass: compute remaining games and points bounds
  const intermediate = standings.map((team, idx) => {
    let remaining = unplayedMatches.filter(
      (m) =>
        (m.homeTeamSeasonId === team.teamSeasonId || m.awayTeamSeasonId === team.teamSeasonId) &&
        (m.status === "scheduled" || m.status === "in_progress"),
    ).length;

    if (
      options?.totalScheduledMatchesPerTeam &&
      options.totalScheduledMatchesPerTeam > team.gamesPlayed
    ) {
      remaining = Math.max(remaining, options.totalScheduledMatchesPerTeam - team.gamesPlayed);
    }

    const maxPoints = team.points + remaining * ptsPerWin;
    const minPoints = team.points + remaining * ptsPerLoss;

    return {
      teamSeasonId: team.teamSeasonId,
      teamName: team.teamName,
      clubName: team.clubName || "",
      currentRank: team.rank ?? idx + 1,
      currentPoints: team.points,
      gamesPlayed: team.gamesPlayed,
      gamesRemaining: remaining,
      maxPossiblePoints: maxPoints,
      minPossiblePoints: minPoints,
    };
  });

  // 2. Second pass: evaluate finish ranges against all competitors
  intermediate.forEach((team) => {
    // Highest finish: count teams whose current points already strictly exceed this team's max possible points
    const teamsStrictlyAhead = intermediate.filter(
      (other) =>
        other.teamSeasonId !== team.teamSeasonId &&
        other.currentPoints > team.maxPossiblePoints,
    ).length;
    const highestPossibleFinish = 1 + teamsStrictlyAhead;

    // Lowest finish: count teams whose max possible points are strictly below this team's min points (they can never catch this team)
    const teamsGuaranteedBehind = intermediate.filter(
      (other) =>
        other.teamSeasonId !== team.teamSeasonId &&
        other.maxPossiblePoints < team.minPossiblePoints,
    ).length;
    const lowestPossibleFinish = intermediate.length - teamsGuaranteedBehind;

    const finishRange = formatFinishRange(highestPossibleFinish, lowestPossibleFinish);

    // 3. Clinching & Elimination logic
    let clinchStatus: ClinchStatus = "in_contention";
    let clinchBadge: ClinchBadge = null;
    let clinchNote = "In contention for 1st place";
    let magicNumber: number | null = null;

    const isAllDone = team.gamesRemaining === 0 && intermediate.every((t) => t.gamesRemaining === 0);

    if (lowestPossibleFinish === 1) {
      clinchStatus = "clinched_title";
      clinchBadge = "c-div";
      clinchNote = isAllDone
        ? "Champion / 1st Place"
        : "Clinched 1st place / Division title";
    } else if (playoffSpots && lowestPossibleFinish <= playoffSpots) {
      clinchStatus = "clinched_playoff";
      clinchBadge = "c-playoff";
      clinchNote = isAllDone
        ? `Finished in Postseason qualification (Top ${playoffSpots})`
        : `Clinched Postseason Berth (Guaranteed Top ${playoffSpots})`;
    } else if (playoffSpots && highestPossibleFinish > playoffSpots) {
      clinchStatus = "eliminated_playoff";
      clinchBadge = "e-playoff";
      clinchNote = `Eliminated from Postseason contention (Cannot reach top ${playoffSpots})`;
    } else if (highestPossibleFinish > 1) {
      clinchStatus = "eliminated_title";
      clinchBadge = "e";
      clinchNote = `Eliminated from 1st place contention (Max ${team.maxPossiblePoints} pts cannot catch leader)`;
    }

    // 4. Calculate Magic Number for the table leader
    if (team.currentRank === 1 && intermediate.length > 1) {
      // Find the closest competitor (non-leader with highest max possible points)
      const chasers = intermediate.filter((t) => t.teamSeasonId !== team.teamSeasonId);
      const topChaser = chasers.reduce((prev, curr) =>
        curr.maxPossiblePoints > prev.maxPossiblePoints ? curr : prev,
      );

      // Magic number = (topChaser.maxPossiblePoints - team.currentPoints) + 1
      const mn = topChaser.maxPossiblePoints - team.currentPoints + 1;
      magicNumber = Math.max(0, mn);
      if (magicNumber === 0) {
        clinchStatus = "clinched_title";
        clinchBadge = "c-div";
      }
    }

    resultMap.set(team.teamSeasonId, {
      ...team,
      highestPossibleFinish,
      lowestPossibleFinish,
      finishRange,
      clinchStatus,
      clinchBadge,
      clinchNote,
      magicNumber,
    });
  });

  return resultMap;
}

