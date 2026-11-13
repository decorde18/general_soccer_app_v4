/**
 * Deterministic Pure Standings & Tie-Breaker Engine
 *
 * Implements:
 * - Configurable point systems (3-1-0, 10-point tournament, overtime/shootouts, forfeit rules)
 * - Multi-team tie-breaker resolution (Restart on separation vs. continuous pipeline vs. mini-table)
 * - Special 3+ team Head-to-Head handling (Completely eliminate H2H, require complete round robin, or use available)
 * - Per-criterion constraints (capped GD early in the sequence, uncapped GD/GF later)
 * - Common/like opponents filtering for unbalanced schedules
 * - Transparent audit trail explaining every resolved tie
 */

import {
  StandingsRuleset,
  StandingsGameInput,
  StandingsTeamInput,
  StandingsRowOutput,
  StandingsEngineResult,
  TiebreakerAuditStep,
  TieBreakerRuleConfig,
  STANDINGS_PRESETS,
} from "@/lib/types/standings";

interface InternalTeamRecord {
  teamId: number;
  teamName: string;
  clubName: string;
  divisionId: number | null;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  regWins: number;
  regLosses: number;
  otWins: number;
  otLosses: number;
  pkWins: number;
  pkLosses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  pointsPerGame: number;
  bonusPoints: number;
  shutouts: number;
  yellowCards: number;
  redCards: number;
  disciplinaryPoints: number;
  tiebreakerReason?: string;
}

/**
 * Main Standings Engine Entry Point
 */
export function calculateStandings(
  teams: StandingsTeamInput[],
  games: StandingsGameInput[],
  ruleset: StandingsRuleset = STANDINGS_PRESETS.FIFA_STANDARD,
): StandingsEngineResult {
  const auditTrail: TiebreakerAuditStep[] = [];

  // Filter completed games that count for standings
  const eligibleGames = games.filter(
    (g) => g.status === "completed" && g.countsForStandings !== false,
  );

  // Initialize records for all enrolled teams
  const teamRecordsMap = new Map<number, InternalTeamRecord>();
  teams.forEach((t) => {
    teamRecordsMap.set(t.teamId, {
      teamId: t.teamId,
      teamName: t.teamName,
      clubName: t.clubName || "",
      divisionId: t.divisionId ?? null,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      regWins: 0,
      regLosses: 0,
      otWins: 0,
      otLosses: 0,
      pkWins: 0,
      pkLosses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0,
      pointsPerGame: 0,
      bonusPoints: 0,
      shutouts: 0,
      yellowCards: 0,
      redCards: 0,
      disciplinaryPoints: 0,
    });
  });

  const ps = ruleset.pointSystem;

  // Process all eligible games and accumulate base stats
  eligibleGames.forEach((g) => {
    const home = teamRecordsMap.get(g.homeTeamId);
    const away = teamRecordsMap.get(g.awayTeamId);

    // If neither team is in this standings group, skip
    if (!home && !away) return;

    // Handle Forfeits
    if (g.isForfeit && g.forfeitWinnerId) {
      const winner = g.forfeitWinnerId === g.homeTeamId ? home : away;
      const loser = g.forfeitWinnerId === g.homeTeamId ? away : home;
      const wGoals = ps.forfeitWinnerGoals ?? 3;
      const lGoals = ps.forfeitLoserGoals ?? 0;
      const winPts = ps.forfeitWinPoints ?? ps.winPoints;
      const lossPts = ps.forfeitLossPoints ?? ps.lossPoints;

      if (winner) {
        winner.gamesPlayed++;
        winner.wins++;
        winner.regWins++;
        winner.goalsFor += wGoals;
        winner.goalsAgainst += lGoals;
        winner.points += winPts;
        if (lGoals === 0) winner.shutouts++;
      }
      if (loser) {
        loser.gamesPlayed++;
        loser.losses++;
        loser.regLosses++;
        loser.goalsFor += lGoals;
        loser.goalsAgainst += wGoals;
        loser.points += lossPts;
      }
      return;
    }

    const homeScore = g.homeScore;
    const awayScore = g.awayScore;

    // Accumulate Home
    if (home) {
      home.gamesPlayed++;
      home.goalsFor += homeScore;
      home.goalsAgainst += awayScore;
      home.yellowCards += g.homeYellowCards ?? 0;
      home.redCards += g.homeRedCards ?? 0;

      // Card deductions
      if (ps.yellowCardDeduction && g.homeYellowCards) {
        home.points -= g.homeYellowCards * ps.yellowCardDeduction;
      }
      if (ps.redCardDeduction && g.homeRedCards) {
        home.points -= g.homeRedCards * ps.redCardDeduction;
      }

      // Goal bonuses (e.g. 10-point system)
      if (ps.goalBonusPerGoal && ps.goalBonusPerGoal > 0) {
        const cappedGoals = ps.maxGoalBonusPerGame != null
          ? Math.min(homeScore, ps.maxGoalBonusPerGame)
          : homeScore;
        const gBonus = cappedGoals * ps.goalBonusPerGoal;
        home.bonusPoints += gBonus;
        home.points += gBonus;
      }

      // Shutout bonuses
      if (awayScore === 0 && (ps.shutoutBonusPoints ?? 0) > 0) {
        const isEligibleShutout = !ps.requireWinForShutout || homeScore > awayScore;
        if (isEligibleShutout) {
          home.shutouts++;
          home.bonusPoints += ps.shutoutBonusPoints!;
          home.points += ps.shutoutBonusPoints!;
        }
      }

      // Match outcome & points
      if (g.isShootout && g.shootoutHomeScore != null && g.shootoutAwayScore != null) {
        if (g.shootoutHomeScore > g.shootoutAwayScore) {
          home.wins++;
          home.pkWins++;
          home.points += ps.pkWinPoints ?? ps.winPoints;
        } else {
          home.losses++;
          home.pkLosses++;
          home.points += ps.pkLossPoints ?? ps.lossPoints;
        }
      } else if (g.isOvertime && homeScore !== awayScore) {
        if (homeScore > awayScore) {
          home.wins++;
          home.otWins++;
          home.points += ps.otWinPoints ?? ps.winPoints;
        } else {
          home.losses++;
          home.otLosses++;
          home.points += ps.otLossPoints ?? ps.lossPoints;
        }
      } else {
        if (homeScore > awayScore) {
          home.wins++;
          home.regWins++;
          home.points += ps.regWinPoints ?? ps.winPoints;
        } else if (homeScore < awayScore) {
          home.losses++;
          home.regLosses++;
          home.points += ps.lossPoints;
        } else {
          home.draws++;
          home.points += ps.drawPoints;
        }
      }
    }

    // Accumulate Away
    if (away) {
      away.gamesPlayed++;
      away.goalsFor += awayScore;
      away.goalsAgainst += homeScore;
      away.yellowCards += g.awayYellowCards ?? 0;
      away.redCards += g.awayRedCards ?? 0;

      // Card deductions
      if (ps.yellowCardDeduction && g.awayYellowCards) {
        away.points -= g.awayYellowCards * ps.yellowCardDeduction;
      }
      if (ps.redCardDeduction && g.awayRedCards) {
        away.points -= g.awayRedCards * ps.redCardDeduction;
      }

      // Goal bonuses
      if (ps.goalBonusPerGoal && ps.goalBonusPerGoal > 0) {
        const cappedGoals = ps.maxGoalBonusPerGame != null
          ? Math.min(awayScore, ps.maxGoalBonusPerGame)
          : awayScore;
        const gBonus = cappedGoals * ps.goalBonusPerGoal;
        away.bonusPoints += gBonus;
        away.points += gBonus;
      }

      // Shutout bonuses
      if (homeScore === 0 && (ps.shutoutBonusPoints ?? 0) > 0) {
        const isEligibleShutout = !ps.requireWinForShutout || awayScore > homeScore;
        if (isEligibleShutout) {
          away.shutouts++;
          away.bonusPoints += ps.shutoutBonusPoints!;
          away.points += ps.shutoutBonusPoints!;
        }
      }

      // Match outcome & points
      if (g.isShootout && g.shootoutHomeScore != null && g.shootoutAwayScore != null) {
        if (awayScore > homeScore || (g.shootoutAwayScore > (g.shootoutHomeScore ?? 0))) {
          away.wins++;
          away.pkWins++;
          away.points += ps.pkWinPoints ?? ps.winPoints;
        } else {
          away.losses++;
          away.pkLosses++;
          away.points += ps.pkLossPoints ?? ps.lossPoints;
        }
      } else if (g.isOvertime && awayScore !== homeScore) {
        if (awayScore > homeScore) {
          away.wins++;
          away.otWins++;
          away.points += ps.otWinPoints ?? ps.winPoints;
        } else {
          away.losses++;
          away.otLosses++;
          away.points += ps.otLossPoints ?? ps.lossPoints;
        }
      } else {
        if (awayScore > homeScore) {
          away.wins++;
          away.regWins++;
          away.points += ps.regWinPoints ?? ps.winPoints;
        } else if (awayScore < homeScore) {
          away.losses++;
          away.regLosses++;
          away.points += ps.lossPoints;
        } else {
          away.draws++;
          away.points += ps.drawPoints;
        }
      }
    }
  });

  // Calculate secondary derived metrics
  teamRecordsMap.forEach((rec) => {
    rec.goalDifference = rec.goalsFor - rec.goalsAgainst;
    rec.pointsPerGame = rec.gamesPlayed > 0 ? Number((rec.points / rec.gamesPlayed).toFixed(4)) : 0;
    rec.disciplinaryPoints = (rec.yellowCards * 1) + (rec.redCards * 2);
  });

  const allRecords = Array.from(teamRecordsMap.values());

  // Group teams by primary ranking metric (Total Points vs Points Per Game)
  const isPPG = ruleset.rankingMethod === "POINTS_PER_GAME";
  const primaryGroupsMap = new Map<number, InternalTeamRecord[]>();

  allRecords.forEach((rec) => {
    const key = isPPG ? Math.round(rec.pointsPerGame * 1000) : rec.points;
    if (!primaryGroupsMap.has(key)) {
      primaryGroupsMap.set(key, []);
    }
    primaryGroupsMap.get(key)!.push(rec);
  });

  // Sort primary keys descending
  const sortedPrimaryKeys = Array.from(primaryGroupsMap.keys()).sort((a, b) => b - a);

  const rankedRecords: InternalTeamRecord[] = [];

  // For each point group, resolve ties
  sortedPrimaryKeys.forEach((key) => {
    const tiedGroup = primaryGroupsMap.get(key)!;
    if (tiedGroup.length === 1) {
      rankedRecords.push(tiedGroup[0]);
    } else {
      // Resolve multi-team tie
      const resolved = resolveTiedGroup(
        tiedGroup,
        eligibleGames,
        ruleset,
        0,
        auditTrail,
        1,
      );
      rankedRecords.push(...resolved);
    }
  });

  // Build final row output with sequential rank numbers
  const rows: StandingsRowOutput[] = rankedRecords.map((r, index) => ({
    rank: index + 1,
    teamId: r.teamId,
    teamName: r.teamName,
    clubName: r.clubName,
    gamesPlayed: r.gamesPlayed,
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    regWins: r.regWins,
    regLosses: r.regLosses,
    otWins: r.otWins,
    otLosses: r.otLosses,
    pkWins: r.pkWins,
    pkLosses: r.pkLosses,
    goalsFor: r.goalsFor,
    goalsAgainst: r.goalsAgainst,
    goalDifference: r.goalDifference,
    points: r.points,
    pointsPerGame: r.pointsPerGame,
    bonusPoints: r.bonusPoints,
    shutouts: r.shutouts,
    yellowCards: r.yellowCards,
    redCards: r.redCards,
    disciplinaryPoints: r.disciplinaryPoints,
    tiebreakerReason: r.tiebreakerReason,
  }));

  return { rows, auditTrail };
}

/**
 * Recursive Multi-Team Tie-Breaker Resolution Function
 */
function resolveTiedGroup(
  tiedTeams: InternalTeamRecord[],
  games: StandingsGameInput[],
  ruleset: StandingsRuleset,
  ruleIndex: number,
  auditTrail: TiebreakerAuditStep[],
  depth: number,
): InternalTeamRecord[] {
  if (tiedTeams.length <= 1) {
    return tiedTeams;
  }

  // If we have exhausted all criteria in the pipeline, sort as draw/coin toss
  if (ruleIndex >= ruleset.tieBreakerPipeline.length) {
    auditTrail.push({
      level: depth,
      criterion: "COIN_TOSS_OR_DRAW",
      description: "Exhausted all configured tiebreaker criteria",
      tiedTeamIds: tiedTeams.map((t) => t.teamId),
      notes: "Teams remained tied after all criteria; ranked by ID / draw.",
    });
    tiedTeams.forEach((t) => {
      if (!t.tiebreakerReason) t.tiebreakerReason = "Coin toss / draw (tied on all criteria)";
    });
    return [...tiedTeams].sort((a, b) => a.teamId - b.teamId);
  }

  const rule = ruleset.tieBreakerPipeline[ruleIndex];
  const isH2H = isHeadToHeadCriterion(rule.criterion);

  // Check 3+ Team Head-to-Head Elimination Policy
  if (isH2H && tiedTeams.length >= 3) {
    if (ruleset.threePlusTeamH2H === "COMPLETELY_ELIMINATE_H2H") {
      auditTrail.push({
        level: depth,
        criterion: rule.criterion,
        description: `Skipping ${rule.label || rule.criterion} (${tiedTeams.length} teams tied)`,
        tiedTeamIds: tiedTeams.map((t) => t.teamId),
        notes: "Head-to-head bypassed per 3+ team league policy (COMPLETELY_ELIMINATE_H2H).",
      });
      // Skip to next criterion without restarting
      return resolveTiedGroup(tiedTeams, games, ruleset, ruleIndex + 1, auditTrail, depth);
    }

    if (ruleset.threePlusTeamH2H === "REQUIRE_COMPLETE_ROUND_ROBIN") {
      const isComplete = isCompleteRoundRobin(tiedTeams, games);
      if (!isComplete) {
        auditTrail.push({
          level: depth,
          criterion: rule.criterion,
          description: `Skipping ${rule.label || rule.criterion} (incomplete matrix)`,
          tiedTeamIds: tiedTeams.map((t) => t.teamId),
          notes: "Tied teams did not all play an equal number of head-to-head matches; H2H bypassed.",
        });
        return resolveTiedGroup(tiedTeams, games, ruleset, ruleIndex + 1, auditTrail, depth);
      }
    }
  }

  // Calculate metric values for all tied teams under current rule
  const metricMap = new Map<number, number>();
  const tiedTeamIds = new Set(tiedTeams.map((t) => t.teamId));

  tiedTeams.forEach((team) => {
    const val = evaluateCriterionValue(team, tiedTeams, tiedTeamIds, games, rule, ruleset);
    metricMap.set(team.teamId, val);
  });

  // Group teams by metric value
  const metricGroups = new Map<number, InternalTeamRecord[]>();
  tiedTeams.forEach((team) => {
    const val = metricMap.get(team.teamId)!;
    if (!metricGroups.has(val)) {
      metricGroups.set(val, []);
    }
    metricGroups.get(val)!.push(team);
  });

  // Determine sort direction (Ascending for Goals Against / Discipline; Descending for all others)
  const isAscending = rule.criterion === "FEWEST_GOALS_AGAINST" || rule.criterion === "DISCIPLINARY_POINTS";
  const sortedMetricValues = Array.from(metricGroups.keys()).sort((a, b) =>
    isAscending ? a - b : b - a,
  );

  // If no separation occurred (all teams share the exact same metric value)
  if (sortedMetricValues.length === 1) {
    return resolveTiedGroup(tiedTeams, games, ruleset, ruleIndex + 1, auditTrail, depth);
  }

  // Separation occurred!
  auditTrail.push({
    level: depth,
    criterion: rule.criterion,
    description: `Evaluated ${rule.label || rule.criterion}`,
    tiedTeamIds: tiedTeams.map((t) => t.teamId),
    separatedTeamIds: metricGroups.get(sortedMetricValues[0])?.map((t) => t.teamId),
    notes: `Separated into ${sortedMetricValues.length} distinct metric tiers (${sortedMetricValues.join(", ")}).`,
  });

  const finalOrder: InternalTeamRecord[] = [];

  sortedMetricValues.forEach((val) => {
    const subGroup = metricGroups.get(val)!;
    if (subGroup.length === 1) {
      const soleTeam = subGroup[0];
      if (!soleTeam.tiebreakerReason) {
        soleTeam.tiebreakerReason = formatTiebreakerReason(rule, val);
      }
      finalOrder.push(soleTeam);
    } else {
      // Sub-tie remains
      if (ruleset.multiTeamResolution === "CASCADE_AND_RESTART") {
        // RESTART from Rule 0 for remaining tied sub-group!
        const subResolved = resolveTiedGroup(
          subGroup,
          games,
          ruleset,
          0, // Restart from beginning
          auditTrail,
          depth + 1,
        );
        finalOrder.push(...subResolved);
      } else {
        // CONTINUOUS_PIPELINE: continue from next rule without restarting
        const subResolved = resolveTiedGroup(
          subGroup,
          games,
          ruleset,
          ruleIndex + 1,
          auditTrail,
          depth + 1,
        );
        finalOrder.push(...subResolved);
      }
    }
  });

  return finalOrder;
}

/**
 * Evaluates the metric value for a team according to the specific tiebreaker criterion
 */
function evaluateCriterionValue(
  team: InternalTeamRecord,
  tiedGroup: InternalTeamRecord[],
  tiedTeamIds: Set<number>,
  allGames: StandingsGameInput[],
  rule: TieBreakerRuleConfig,
  ruleset: StandingsRuleset,
): number {
  switch (rule.criterion) {
    case "HEAD_TO_HEAD_POINTS": {
      // Matches where both teams belong to tiedGroup
      let pts = 0;
      allGames.forEach((g) => {
        if (!tiedTeamIds.has(g.homeTeamId) || !tiedTeamIds.has(g.awayTeamId)) return;
        if (g.homeTeamId === team.teamId) {
          if (g.homeScore > g.awayScore) pts += ruleset.pointSystem.winPoints;
          else if (g.homeScore === g.awayScore) pts += ruleset.pointSystem.drawPoints;
          else pts += ruleset.pointSystem.lossPoints;
        } else if (g.awayTeamId === team.teamId) {
          if (g.awayScore > g.homeScore) pts += ruleset.pointSystem.winPoints;
          else if (g.awayScore === g.homeScore) pts += ruleset.pointSystem.drawPoints;
          else pts += ruleset.pointSystem.lossPoints;
        }
      });
      return pts;
    }

    case "HEAD_TO_HEAD_GD": {
      let gd = 0;
      allGames.forEach((g) => {
        if (!tiedTeamIds.has(g.homeTeamId) || !tiedTeamIds.has(g.awayTeamId)) return;
        if (g.homeTeamId === team.teamId) {
          const raw = g.homeScore - g.awayScore;
          gd += clampPerGame(raw, rule.maxPerGame);
        } else if (g.awayTeamId === team.teamId) {
          const raw = g.awayScore - g.homeScore;
          gd += clampPerGame(raw, rule.maxPerGame);
        }
      });
      return gd;
    }

    case "HEAD_TO_HEAD_GOALS_FOR": {
      let gf = 0;
      allGames.forEach((g) => {
        if (!tiedTeamIds.has(g.homeTeamId) || !tiedTeamIds.has(g.awayTeamId)) return;
        if (g.homeTeamId === team.teamId) gf += clampGoalsFor(g.homeScore, rule.maxPerGame);
        else if (g.awayTeamId === team.teamId) gf += clampGoalsFor(g.awayScore, rule.maxPerGame);
      });
      return gf;
    }

    case "HEAD_TO_HEAD_AWAY_GOALS": {
      let awayG = 0;
      allGames.forEach((g) => {
        if (!tiedTeamIds.has(g.homeTeamId) || !tiedTeamIds.has(g.awayTeamId)) return;
        if (g.awayTeamId === team.teamId) awayG += g.awayScore;
      });
      return awayG;
    }

    case "COMMON_OPPONENTS_POINTS":
    case "COMMON_OPPONENTS_GD":
    case "COMMON_OPPONENTS_GOALS_FOR": {
      const commonOpponents = getCommonOpponents(tiedGroup, allGames);
      if (commonOpponents.size === 0) return 0;

      let pts = 0;
      let gd = 0;
      let gf = 0;

      allGames.forEach((g) => {
        const isHome = g.homeTeamId === team.teamId && commonOpponents.has(g.awayTeamId);
        const isAway = g.awayTeamId === team.teamId && commonOpponents.has(g.homeTeamId);
        if (!isHome && !isAway) return;

        const myScore = isHome ? g.homeScore : g.awayScore;
        const oppScore = isHome ? g.awayScore : g.homeScore;

        if (myScore > oppScore) pts += ruleset.pointSystem.winPoints;
        else if (myScore === oppScore) pts += ruleset.pointSystem.drawPoints;
        else pts += ruleset.pointSystem.lossPoints;

        gd += clampPerGame(myScore - oppScore, rule.maxPerGame);
        gf += clampGoalsFor(myScore, rule.maxPerGame);
      });

      if (rule.criterion === "COMMON_OPPONENTS_POINTS") return pts;
      if (rule.criterion === "COMMON_OPPONENTS_GD") return gd;
      return gf;
    }

    case "GOAL_DIFFERENTIAL": {
      // If scoped to division only
      const targetGames = filterGamesByScope(allGames, team, rule.scope);
      if (rule.maxPerGame != null) {
        let cappedGd = 0;
        targetGames.forEach((g) => {
          if (g.homeTeamId === team.teamId) {
            cappedGd += clampPerGame(g.homeScore - g.awayScore, rule.maxPerGame);
          } else if (g.awayTeamId === team.teamId) {
            cappedGd += clampPerGame(g.awayScore - g.homeScore, rule.maxPerGame);
          }
        });
        return cappedGd;
      }
      return team.goalDifference;
    }

    case "GOALS_FOR": {
      const targetGames = filterGamesByScope(allGames, team, rule.scope);
      if (rule.maxPerGame != null) {
        let cappedGf = 0;
        targetGames.forEach((g) => {
          if (g.homeTeamId === team.teamId) cappedGf += clampGoalsFor(g.homeScore, rule.maxPerGame);
          else if (g.awayTeamId === team.teamId) cappedGf += clampGoalsFor(g.awayScore, rule.maxPerGame);
        });
        return cappedGf;
      }
      return team.goalsFor;
    }

    case "FEWEST_GOALS_AGAINST": {
      return team.goalsAgainst;
    }

    case "TOTAL_WINS": {
      return team.wins;
    }

    case "REGULATION_WINS": {
      return team.regWins;
    }

    case "POINTS_PER_GAME": {
      return team.pointsPerGame;
    }

    case "DISCIPLINARY_POINTS": {
      return team.disciplinaryPoints;
    }

    case "COIN_TOSS_OR_DRAW":
    default: {
      return -team.teamId; // Deterministic tie-breaker fallback
    }
  }
}

/**
 * Clamps goal differential per game if a cap is specified
 */
function clampPerGame(rawDiff: number, maxCap?: number | null): number {
  if (maxCap == null) return rawDiff;
  return Math.max(-maxCap, Math.min(maxCap, rawDiff));
}

/**
 * Clamps goals for per game if a cap is specified
 */
function clampGoalsFor(rawGoals: number, maxCap?: number | null): number {
  if (maxCap == null) return rawGoals;
  return Math.min(maxCap, rawGoals);
}

/**
 * Determines whether a criterion is head-to-head based
 */
function isHeadToHeadCriterion(crit: string): boolean {
  return crit.startsWith("HEAD_TO_HEAD_");
}

/**
 * Verifies if all tied teams played an equal number of head-to-head matches against each other
 */
function isCompleteRoundRobin(tiedTeams: InternalTeamRecord[], games: StandingsGameInput[]): boolean {
  const ids = tiedTeams.map((t) => t.teamId);
  const pairCounts = new Map<string, number>();

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const key = `${Math.min(ids[i], ids[j])}_${Math.max(ids[i], ids[j])}`;
      pairCounts.set(key, 0);
    }
  }

  games.forEach((g) => {
    const key = `${Math.min(g.homeTeamId, g.awayTeamId)}_${Math.max(g.homeTeamId, g.awayTeamId)}`;
    if (pairCounts.has(key)) {
      pairCounts.set(key, pairCounts.get(key)! + 1);
    }
  });

  const counts = Array.from(pairCounts.values());
  // If any pair has 0 games, or pairs have unequal games
  if (counts.some((c) => c === 0)) return false;
  const firstCount = counts[0];
  return counts.every((c) => c === firstCount);
}

/**
 * Returns the set of common opponents that ALL teams in the tied group have played
 */
function getCommonOpponents(tiedGroup: InternalTeamRecord[], games: StandingsGameInput[]): Set<number> {
  const tiedIds = new Set(tiedGroup.map((t) => t.teamId));
  const teamOpponentSets: Set<number>[] = [];

  tiedGroup.forEach((team) => {
    const opps = new Set<number>();
    games.forEach((g) => {
      if (g.homeTeamId === team.teamId && !tiedIds.has(g.awayTeamId)) {
        opps.add(g.awayTeamId);
      } else if (g.awayTeamId === team.teamId && !tiedIds.has(g.homeTeamId)) {
        opps.add(g.homeTeamId);
      }
    });
    teamOpponentSets.push(opps);
  });

  if (teamOpponentSets.length === 0) return new Set<number>();

  // Intersection of all opponent sets
  const common = new Set<number>(teamOpponentSets[0]);
  for (let i = 1; i < teamOpponentSets.length; i++) {
    const current = teamOpponentSets[i];
    common.forEach((oppId) => {
      if (!current.has(oppId)) {
        common.delete(oppId);
      }
    });
  }

  return common;
}

/**
 * Filter games by scope (All matches vs Division Only)
 */
function filterGamesByScope(
  allGames: StandingsGameInput[],
  team: InternalTeamRecord,
  scope?: string,
): StandingsGameInput[] {
  if (scope === "DIVISION_ONLY" && team.divisionId != null) {
    return allGames.filter((g) => g.divisionId === team.divisionId);
  }
  return allGames;
}

/**
 * Formats a user-friendly tiebreaker reason for display on standings tables
 */
function formatTiebreakerReason(rule: TieBreakerRuleConfig, metricValue: number): string {
  switch (rule.criterion) {
    case "HEAD_TO_HEAD_POINTS":
      return `Head-to-Head Points (${metricValue} pts)`;
    case "HEAD_TO_HEAD_GD":
      return `Head-to-Head Goal Diff (${metricValue > 0 ? `+${metricValue}` : metricValue})`;
    case "HEAD_TO_HEAD_GOALS_FOR":
      return `Head-to-Head Goals For (${metricValue})`;
    case "COMMON_OPPONENTS_GD":
      return `Common Opponents Goal Diff (${metricValue > 0 ? `+${metricValue}` : metricValue})`;
    case "GOAL_DIFFERENTIAL":
      return rule.maxPerGame
        ? `Goal Diff capped at +${rule.maxPerGame} (${metricValue > 0 ? `+${metricValue}` : metricValue})`
        : `Overall Goal Diff (${metricValue > 0 ? `+${metricValue}` : metricValue})`;
    case "GOALS_FOR":
      return `Goals Scored (${metricValue})`;
    case "FEWEST_GOALS_AGAINST":
      return `Fewest Goals Against (${metricValue})`;
    case "TOTAL_WINS":
      return `Total Wins (${metricValue})`;
    case "REGULATION_WINS":
      return `Regulation Wins (${metricValue})`;
    case "DISCIPLINARY_POINTS":
      return `Fair Play (Fewest Card Points: ${metricValue})`;
    default:
      return `${rule.label || rule.criterion} (${metricValue})`;
  }
}

