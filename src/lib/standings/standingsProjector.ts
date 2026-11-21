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
 * Exact branch-and-bound solver on a small subgraph of undecided matches between contenders
 * to compute the MAXIMUM number of teams in `contenders` that can simultaneously reach
 * at least `threshold` points (or > threshold when `strict` is true).
 */
function maxSimultaneousContenders(
  basePoints: Map<number, number>,
  contenderIds: Set<number>,
  matches: Array<{ homeId: number; awayId: number }>,
  threshold: number,
  strict: boolean,
  ptsPerWin: number,
  ptsPerDraw: number,
  ptsPerLoss: number,
): number {
  const passes = (pts: number) => (strict ? pts > threshold : pts >= threshold);

  // If no matches between contenders, just count those already passing
  if (matches.length === 0) {
    let count = 0;
    contenderIds.forEach((id) => {
      if (passes(basePoints.get(id) ?? 0)) count++;
    });
    return count;
  }

  // Fast upper bound for very large subgraphs (> 16 contender matches)
  if (matches.length > 16) {
    const remainingCount = new Map<number, number>();
    for (const m of matches) {
      remainingCount.set(m.homeId, (remainingCount.get(m.homeId) || 0) + 1);
      remainingCount.set(m.awayId, (remainingCount.get(m.awayId) || 0) + 1);
    }
    let count = 0;
    contenderIds.forEach((id) => {
      const maxPts = (basePoints.get(id) ?? 0) + (remainingCount.get(id) || 0) * ptsPerWin;
      if (passes(maxPts)) count++;
    });
    return count;
  }

  // Precompute remaining match count per team from index i onward for pruning
  const suffixRemaining: Map<number, number>[] = new Array(matches.length + 1);
  suffixRemaining[matches.length] = new Map();
  for (let i = matches.length - 1; i >= 0; i--) {
    const nextMap = new Map(suffixRemaining[i + 1]);
    const { homeId, awayId } = matches[i];
    nextMap.set(homeId, (nextMap.get(homeId) || 0) + 1);
    nextMap.set(awayId, (nextMap.get(awayId) || 0) + 1);
    suffixRemaining[i] = nextMap;
  }

  let best = 0;
  const pts = new Map(basePoints);

  function dfs(idx: number) {
    // Upper bound: teams that can still possibly reach threshold
    const remMap = suffixRemaining[idx];
    let optimisticBound = 0;
    contenderIds.forEach((id) => {
      const maxReachable = (pts.get(id) ?? 0) + (remMap.get(id) || 0) * ptsPerWin;
      if (passes(maxReachable)) optimisticBound++;
    });
    if (optimisticBound <= best) return;

    if (idx === matches.length) {
      let count = 0;
      contenderIds.forEach((id) => {
        if (passes(pts.get(id) ?? 0)) count++;
      });
      if (count > best) best = count;
      return;
    }

    const { homeId, awayId } = matches[idx];
    const hCur = pts.get(homeId) ?? 0;
    const aCur = pts.get(awayId) ?? 0;

    // Outcome 1: Home Win
    pts.set(homeId, hCur + ptsPerWin);
    pts.set(awayId, aCur + ptsPerLoss);
    dfs(idx + 1);

    // Outcome 2: Away Win
    pts.set(homeId, hCur + ptsPerLoss);
    pts.set(awayId, aCur + ptsPerWin);
    dfs(idx + 1);

    // Outcome 3: Draw (only explore if draw points > loss points)
    if (ptsPerDraw > ptsPerLoss) {
      pts.set(homeId, hCur + ptsPerDraw);
      pts.set(awayId, aCur + ptsPerDraw);
      dfs(idx + 1);
    }

    pts.set(homeId, hCur);
    pts.set(awayId, aCur);
  }

  dfs(0);
  return best;
}

/**
 * Calculate standings projections and clinching status
 * Includes schedule-constrained head-to-head collision & point-conservation analysis.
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
  const ptsPerDraw = ruleset?.pointSystem?.drawPoints ?? 1;
  const ptsPerLoss = options?.pointsPerLoss ?? ruleset?.pointSystem?.lossPoints ?? 0;
  const playoffSpots = options?.playoffSpots ?? null;

  const activeUnplayed = unplayedMatches.filter(
    (m) => m.status === "scheduled" || m.status === "in_progress",
  );
  const teamIdSet = new Set(standings.map((t) => t.teamSeasonId));

  // 1. First pass: compute remaining games and points bounds
  const intermediate = standings.map((team, idx) => {
    let remaining = activeUnplayed.filter(
      (m) => m.homeTeamSeasonId === team.teamSeasonId || m.awayTeamSeasonId === team.teamSeasonId,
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

  // 2. Second pass: evaluate schedule-constrained finish ranges against all competitors
  intermediate.forEach((team) => {
    const otherTeams = intermediate.filter((o) => o.teamSeasonId !== team.teamSeasonId);

    // --- A) Highest Possible Finish (best case: `team` wins all its remaining matches) ---
    // Opponents lose their remaining matches against `team`, earning `ptsPerLoss` in those fixtures.
    const matchesVsTeam = new Map<number, number>();
    for (const m of activeUnplayed) {
      if (m.homeTeamSeasonId === team.teamSeasonId && teamIdSet.has(m.awayTeamSeasonId)) {
        matchesVsTeam.set(m.awayTeamSeasonId, (matchesVsTeam.get(m.awayTeamSeasonId) || 0) + 1);
      } else if (m.awayTeamSeasonId === team.teamSeasonId && teamIdSet.has(m.homeTeamSeasonId)) {
        matchesVsTeam.set(m.homeTeamSeasonId, (matchesVsTeam.get(m.homeTeamSeasonId) || 0) + 1);
      }
    }

    const teamsStrictlyAhead = otherTeams.filter((other) => {
      const vsTeamCnt = matchesVsTeam.get(other.teamSeasonId) || 0;
      const otherFloorWhenTeamWins = other.currentPoints + vsTeamCnt * ptsPerLoss;
      return otherFloorWhenTeamWins > team.maxPossiblePoints;
    }).length;
    const highestPossibleFinish = 1 + teamsStrictlyAhead;

    // --- B) Lowest Possible Finish (worst case: `team` loses all its remaining matches) ---
    // Opponents win their remaining matches against `team`, earning `ptsPerWin` in those fixtures.
    // Remaining matches among other contenders obey point-conservation (both cannot win the same match).
    const basePtsWorstCase = new Map<number, number>();
    const otherRemainingCounts = new Map<number, number>();
    for (const other of otherTeams) {
      const vsTeamCnt = matchesVsTeam.get(other.teamSeasonId) || 0;
      basePtsWorstCase.set(other.teamSeasonId, other.currentPoints + vsTeamCnt * ptsPerWin);
      otherRemainingCounts.set(other.teamSeasonId, Math.max(0, other.gamesRemaining - vsTeamCnt));
    }

    const otherMatches = activeUnplayed
      .filter(
        (m) =>
          m.homeTeamSeasonId !== team.teamSeasonId &&
          m.awayTeamSeasonId !== team.teamSeasonId &&
          teamIdSet.has(m.homeTeamSeasonId) &&
          teamIdSet.has(m.awayTeamSeasonId),
      )
      .map((m) => ({ homeId: m.homeTeamSeasonId, awayId: m.awayTeamSeasonId }));

    // Split opponents into:
    // 1. Guaranteed ahead/tied even if they lose all other matches (>= team.minPossiblePoints)
    // 2. Contenders who could reach >= team.minPossiblePoints if they win remaining matches
    // 3. Eliminated opponents who cannot reach team.minPossiblePoints even winning out
    let guaranteedCanFinishAboveOrTied = 0;
    const contenderIds = new Set<number>();

    for (const other of otherTeams) {
      const basePts = basePtsWorstCase.get(other.teamSeasonId) ?? other.currentPoints;
      const maxOtherPts = basePts + (otherRemainingCounts.get(other.teamSeasonId) || 0) * ptsPerWin;
      if (basePts > team.minPossiblePoints) {
        guaranteedCanFinishAboveOrTied++;
      } else if (maxOtherPts >= team.minPossiblePoints) {
        // Note: if basePts === team.minPossiblePoints, they can already tie on points (worst-case tiebreaker loss)
        if (basePts === team.minPossiblePoints) {
          guaranteedCanFinishAboveOrTied++;
        } else {
          contenderIds.add(other.teamSeasonId);
        }
      }
    }

    const contenderMatches = otherMatches.filter(
      (m) => contenderIds.has(m.homeId) && contenderIds.has(m.awayId),
    );

    // For contenders that also have matches against non-contenders (eliminated/guaranteed teams),
    // assume worst case for `team`: the contender wins those external matches.
    const internalCounts = new Map<number, number>();
    for (const m of contenderMatches) {
      internalCounts.set(m.homeId, (internalCounts.get(m.homeId) || 0) + 1);
      internalCounts.set(m.awayId, (internalCounts.get(m.awayId) || 0) + 1);
    }
    contenderIds.forEach((id) => {
      const totalOtherRem = otherRemainingCounts.get(id) || 0;
      const internalRem = internalCounts.get(id) || 0;
      const externalRem = Math.max(0, totalOtherRem - internalRem);
      basePtsWorstCase.set(id, (basePtsWorstCase.get(id) ?? 0) + externalRem * ptsPerWin);
    });

    const maxContendersReachingMin = maxSimultaneousContenders(
      basePtsWorstCase,
      contenderIds,
      contenderMatches,
      team.minPossiblePoints,
      false,
      ptsPerWin,
      ptsPerDraw,
      ptsPerLoss,
    );

    const lowestPossibleFinish = Math.min(
      intermediate.length,
      1 + guaranteedCanFinishAboveOrTied + maxContendersReachingMin,
    );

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
      clinchNote = `Eliminated from Postseason contention (Max ${team.maxPossiblePoints} pts cannot reach Top ${playoffSpots})`;
    } else if (highestPossibleFinish > 1) {
      clinchStatus = "eliminated_title";
      clinchBadge = "e";
      clinchNote = `Eliminated from 1st place contention (Max ${team.maxPossiblePoints} pts cannot catch leader)`;
    }

    // 4. Calculate Magic Number for the table leader
    if (team.currentRank === 1 && intermediate.length > 1) {
      const chasers = intermediate.filter((t) => t.teamSeasonId !== team.teamSeasonId);
      const topChaser = chasers.reduce((prev, curr) =>
        curr.maxPossiblePoints > prev.maxPossiblePoints ? curr : prev,
      );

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

