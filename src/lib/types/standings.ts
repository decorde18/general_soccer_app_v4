export interface AdvancementZoneConfig {
  id: string;
  name: string;
  color: "emerald" | "blue" | "amber" | "rose" | "indigo" | "purple";
  startRank: number;
  endRank: number;
  type?: string;
  description?: string;
}

/**
 * Standings and Tie-Breaker Domain Types & Ruleset Configuration
 * Supports standard league, tournament 10-point, high school NFHS, collegiate, and custom point & tiebreaker rules.
 */

export type TieBreakerCriterionType =
  | "HEAD_TO_HEAD_POINTS"
  | "HEAD_TO_HEAD_GD"
  | "HEAD_TO_HEAD_GOALS_FOR"
  | "HEAD_TO_HEAD_AWAY_GOALS"
  | "COMMON_OPPONENTS_POINTS"
  | "COMMON_OPPONENTS_GD"
  | "COMMON_OPPONENTS_GOALS_FOR"
  | "GOAL_DIFFERENTIAL"
  | "GOALS_FOR"
  | "FEWEST_GOALS_AGAINST"
  | "TOTAL_WINS"
  | "REGULATION_WINS"
  | "POINTS_PER_GAME"
  | "DISCIPLINARY_POINTS"
  | "COIN_TOSS_OR_DRAW";

export type TieBreakerScope = "ALL_MATCHES" | "DIVISION_ONLY" | "COMMON_OPPONENTS_ONLY";

export type MultiTeamResolutionMode =
  | "CASCADE_AND_RESTART"    // When one team is separated, remaining tied teams restart from criterion #1
  | "CONTINUOUS_PIPELINE"    // Never restart; continue sequentially down the pipeline
  | "MINI_TABLE";            // Construct a mini-table sub-standings among tied teams

export type ThreePlusTeamH2HPolicy =
  | "COMPLETELY_ELIMINATE_H2H"       // Skip H2H entirely whenever 3 or more teams are tied
  | "REQUIRE_COMPLETE_ROUND_ROBIN"   // Only apply H2H if all tied teams played an equal number of H2H matches
  | "USE_AVAILABLE_GAMES";           // Evaluate H2H based on whatever games were played between them

export interface TieBreakerRuleConfig {
  id: string;
  criterion: TieBreakerCriterionType;
  label?: string;
  maxPerGame?: number | null; // e.g. 4 for capped GD (+4), null for uncapped
  minPerGame?: number | null;
  scope?: TieBreakerScope;
  description?: string;
}

export interface PointSystemConfig {
  winPoints: number;                  // Standard: 3 (or 6 for 10-pt, 4 for collegiate, 2 for NFHS)
  drawPoints: number;                 // Standard: 1 (or 3 for 10-pt)
  lossPoints: number;                 // Standard: 0

  // Overtime / Shootout Options
  regWinPoints?: number | null;       // Points for regulation win (if different from winPoints)
  otWinPoints?: number | null;        // Points for extra-time win
  otLossPoints?: number | null;       // Points for extra-time loss
  pkWinPoints?: number | null;        // Points for penalty shootout win (e.g. 2 in MLS/college)
  pkLossPoints?: number | null;       // Points for penalty shootout loss (e.g. 1 in MLS/college)

  // Goal & Shutout Bonuses
  goalBonusPerGoal?: number;          // e.g. 1 point per goal scored (10-pt system)
  maxGoalBonusPerGame?: number | null;// e.g. max 3 bonus points per game (10-pt system)
  shutoutBonusPoints?: number;        // e.g. 1 point for a clean sheet
  requireWinForShutout?: boolean;     // If true, 0-0 draw gets 0 shutout bonus; only shutout wins earn bonus

  // Disciplinary Point Deductions
  yellowCardDeduction?: number;       // Standings point deduction per yellow card (e.g. 0 or 1)
  redCardDeduction?: number;          // Standings point deduction per red card (e.g. 0 or 2)

  // Forfeit Scoring
  forfeitWinnerGoals?: number;        // e.g. 3 or 1
  forfeitLoserGoals?: number;         // e.g. 0
  forfeitWinPoints?: number;          // e.g. 3 or 8 or 10
  forfeitLossPoints?: number;         // e.g. 0
}

export interface StandingsRuleset {
  id?: string;
  name: string;
  description?: string;
  rankingMethod: "TOTAL_POINTS" | "POINTS_PER_GAME";
  pointSystem: PointSystemConfig;
  multiTeamResolution: MultiTeamResolutionMode;
  threePlusTeamH2H: ThreePlusTeamH2HPolicy;
  tieBreakerPipeline: TieBreakerRuleConfig[];
  directQualifiersPerGroup?: number;
  advancementZones?: AdvancementZoneConfig[];
}

/**
 * Game match data passed into the standings calculation engine.
 */
export interface StandingsGameInput {
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  homeScore: number;
  awayScore: number;
  status: string; // "completed", etc.
  isShootout?: boolean;
  shootoutHomeScore?: number | null;
  shootoutAwayScore?: number | null;
  isOvertime?: boolean;
  countsForStandings?: boolean;
  isForfeit?: boolean;
  forfeitWinnerId?: number | null;
  homeYellowCards?: number;
  homeRedCards?: number;
  awayYellowCards?: number;
  awayRedCards?: number;
  gameDate?: string;
  divisionId?: number | null;
}

/**
 * Team descriptor passed into the standings calculation engine.
 */
export interface StandingsTeamInput {
  teamId: number;
  teamName: string;
  clubName?: string;
  divisionId?: number | null;
}

/**
 * Output row for ranked team standings.
 */
export interface StandingsRowOutput {
  rank: number;
  teamId: number;
  teamName: string;
  clubName: string;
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
 * Audit log recording each step of tie-breaker resolution for transparency.
 */
export interface TiebreakerAuditStep {
  level: number;
  criterion: TieBreakerCriterionType;
  description: string;
  tiedTeamIds: number[];
  separatedTeamIds?: number[];
  eliminatedTeamIds?: number[];
  notes: string;
}

export interface StandingsEngineResult {
  rows: StandingsRowOutput[];
  auditTrail: TiebreakerAuditStep[];
}

/**
 * Standard Presets that can be loaded, repeated across divisions, and modified.
 */
export const STANDINGS_PRESETS: Record<string, StandingsRuleset> = {
  STANDARD_DEFAULT: {
    name: "Standard League & Tournament (3-1-0, H2H, GD)",
    description: "3 points for win, 1 for tie, 0 for loss. Tiebreakers: Head-to-Head, Goal Differential, Goals For.",
    rankingMethod: "TOTAL_POINTS",
    pointSystem: {
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      goalBonusPerGoal: 0,
      maxGoalBonusPerGame: null,
      shutoutBonusPoints: 0,
      requireWinForShutout: false,
      yellowCardDeduction: 0,
      redCardDeduction: 0,
      forfeitWinnerGoals: 3,
      forfeitLoserGoals: 0,
      forfeitWinPoints: 3,
      forfeitLossPoints: 0,
    },
    multiTeamResolution: "CASCADE_AND_RESTART",
    threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
    tieBreakerPipeline: [
      { id: "tb_h2h_pts", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
      { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential (Uncapped)", maxPerGame: null },
      { id: "tb_gf", criterion: "GOALS_FOR", label: "Goals For (Uncapped)", maxPerGame: null },
      { id: "tb_ga", criterion: "FEWEST_GOALS_AGAINST", label: "Fewest Goals Against" },
      { id: "tb_wins", criterion: "TOTAL_WINS", label: "Total Wins" },
      { id: "tb_draw", criterion: "COIN_TOSS_OR_DRAW", label: "Coin Toss / Random Draw" },
    ],
    directQualifiersPerGroup: 1,
    advancementZones: [
      {
        id: "zone_adv_1",
        name: "Advances to Final / Championship",
        color: "emerald",
        startRank: 1,
        endRank: 1,
        type: "DIRECT_QUALIFICATION",
        description: "1st Place advances to Championship Final",
      },
    ],
  },

  FIFA_STANDARD: {
    name: "Standard Soccer (3-1-0, H2H, GD)",
    description: "Standard 3 points for win, 1 point for tie, 0 for loss. Tiebreakers: Head-to-Head, Goal Differential, Goals For.",
    rankingMethod: "TOTAL_POINTS",
    pointSystem: {
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      goalBonusPerGoal: 0,
      maxGoalBonusPerGame: null,
      shutoutBonusPoints: 0,
      requireWinForShutout: false,
      yellowCardDeduction: 0,
      redCardDeduction: 0,
      forfeitWinnerGoals: 3,
      forfeitLoserGoals: 0,
      forfeitWinPoints: 3,
      forfeitLossPoints: 0,
    },
    multiTeamResolution: "CASCADE_AND_RESTART",
    threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
    tieBreakerPipeline: [
      { id: "tb_h2h_pts", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
      { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential (Uncapped)", maxPerGame: null },
      { id: "tb_gf", criterion: "GOALS_FOR", label: "Goals For (Uncapped)", maxPerGame: null },
      { id: "tb_ga", criterion: "FEWEST_GOALS_AGAINST", label: "Fewest Goals Against" },
      { id: "tb_wins", criterion: "TOTAL_WINS", label: "Total Wins" },
      { id: "tb_draw", criterion: "COIN_TOSS_OR_DRAW", label: "Coin Toss / Random Draw" },
    ],
    directQualifiersPerGroup: 1,
    advancementZones: [
      {
        id: "zone_adv_1",
        name: "Advances",
        color: "emerald",
        startRank: 1,
        endRank: 1,
        type: "DIRECT_QUALIFICATION",
      },
    ],
  },

  US_YOUTH_10_POINT: {
    name: "US Youth 10-Point Tournament System",
    description: "6 for win, 3 for tie, 1/goal (max 3), 1 shutout win. Max +4 GD per game. Restart on separation.",
    rankingMethod: "TOTAL_POINTS",
    pointSystem: {
      winPoints: 6,
      drawPoints: 3,
      lossPoints: 0,
      goalBonusPerGoal: 1,
      maxGoalBonusPerGame: 3,
      shutoutBonusPoints: 1,
      requireWinForShutout: true,
      yellowCardDeduction: 0,
      redCardDeduction: 0,
      forfeitWinnerGoals: 3,
      forfeitLoserGoals: 0,
      forfeitWinPoints: 10,
      forfeitLossPoints: 0,
    },
    multiTeamResolution: "CASCADE_AND_RESTART",
    threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
    tieBreakerPipeline: [
      { id: "tb_h2h_pts", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
      { id: "tb_gd_capped", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential (Max +4/game)", maxPerGame: 4 },
      { id: "tb_ga", criterion: "FEWEST_GOALS_AGAINST", label: "Fewest Goals Against (Uncapped)" },
      { id: "tb_gf_capped", criterion: "GOALS_FOR", label: "Goals For (Max 4/game)", maxPerGame: 4 },
      { id: "tb_gd_uncapped", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential (Uncapped)", maxPerGame: null },
      { id: "tb_draw", criterion: "COIN_TOSS_OR_DRAW", label: "Penalty Kicks / Coin Toss" },
    ],
  },

  HIGH_SCHOOL_NFHS: {
    name: "High School (NFHS) District / Conference",
    description: "In-district/division games, 3-1-0 points, Head-to-Head, Common Opponents, Max +4 GD, Restart on separation.",
    rankingMethod: "TOTAL_POINTS",
    pointSystem: {
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      goalBonusPerGoal: 0,
      maxGoalBonusPerGame: null,
      shutoutBonusPoints: 0,
      requireWinForShutout: false,
      yellowCardDeduction: 0,
      redCardDeduction: 0,
      forfeitWinnerGoals: 1,
      forfeitLoserGoals: 0,
      forfeitWinPoints: 3,
      forfeitLossPoints: 0,
    },
    multiTeamResolution: "CASCADE_AND_RESTART",
    threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
    tieBreakerPipeline: [
      { id: "tb_h2h_pts", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
      { id: "tb_comm_gd", criterion: "COMMON_OPPONENTS_GD", label: "Goal Differential vs Common Opponents (Max +4)", maxPerGame: 4 },
      { id: "tb_div_gd", criterion: "GOAL_DIFFERENTIAL", label: "Division Goal Differential (Max +4)", maxPerGame: 4, scope: "DIVISION_ONLY" },
      { id: "tb_div_ga", criterion: "FEWEST_GOALS_AGAINST", label: "Fewest Division Goals Against", scope: "DIVISION_ONLY" },
      { id: "tb_wins", criterion: "TOTAL_WINS", label: "Total Wins" },
      { id: "tb_overall_gd", criterion: "GOAL_DIFFERENTIAL", label: "Overall Goal Differential (Uncapped)", maxPerGame: null, scope: "ALL_MATCHES" },
      { id: "tb_draw", criterion: "COIN_TOSS_OR_DRAW", label: "Coin Toss" },
    ],
  },

  PRO_SHOOTOUT: {
    name: "Shootout League (MLS/Collegiate Style)",
    description: "Regulation win 3, PK win 2, PK loss 1, Reg loss 0. Ranked by points, regulation wins, overall GD.",
    rankingMethod: "TOTAL_POINTS",
    pointSystem: {
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      regWinPoints: 3,
      pkWinPoints: 2,
      pkLossPoints: 1,
      goalBonusPerGoal: 0,
      maxGoalBonusPerGame: null,
      shutoutBonusPoints: 0,
      requireWinForShutout: false,
      yellowCardDeduction: 0,
      redCardDeduction: 0,
      forfeitWinnerGoals: 3,
      forfeitLoserGoals: 0,
      forfeitWinPoints: 3,
      forfeitLossPoints: 0,
    },
    multiTeamResolution: "CONTINUOUS_PIPELINE",
    threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
    tieBreakerPipeline: [
      { id: "tb_wins", criterion: "TOTAL_WINS", label: "Total Wins (Reg + PK)" },
      { id: "tb_reg_wins", criterion: "REGULATION_WINS", label: "Regulation Wins" },
      { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential (Uncapped)", maxPerGame: null },
      { id: "tb_gf", criterion: "GOALS_FOR", label: "Goals For (Uncapped)", maxPerGame: null },
      { id: "tb_h2h_pts", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
      { id: "tb_disc", criterion: "DISCIPLINARY_POINTS", label: "Fair Play (Card Points)" },
      { id: "tb_draw", criterion: "COIN_TOSS_OR_DRAW", label: "Coin Toss" },
    ],
  },

  POINTS_PER_GAME_UNBALANCED: {
    name: "Points-Per-Game (Unbalanced Schedule)",
    description: "For leagues with unequal matches played. Ranked by PPG (Points / GP), then Win %, GD/GP, Head-to-Head.",
    rankingMethod: "POINTS_PER_GAME",
    pointSystem: {
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      goalBonusPerGoal: 0,
      maxGoalBonusPerGame: null,
      shutoutBonusPoints: 0,
      requireWinForShutout: false,
      yellowCardDeduction: 0,
      redCardDeduction: 0,
      forfeitWinnerGoals: 3,
      forfeitLoserGoals: 0,
      forfeitWinPoints: 3,
      forfeitLossPoints: 0,
    },
    multiTeamResolution: "CONTINUOUS_PIPELINE",
    threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
    tieBreakerPipeline: [
      { id: "tb_ppg", criterion: "POINTS_PER_GAME", label: "Points Per Game (PPG)" },
      { id: "tb_h2h_pts", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
      { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential", maxPerGame: null },
      { id: "tb_gf", criterion: "GOALS_FOR", label: "Goals For", maxPerGame: null },
      { id: "tb_draw", criterion: "COIN_TOSS_OR_DRAW", label: "Coin Toss" },
    ],
  },
};

