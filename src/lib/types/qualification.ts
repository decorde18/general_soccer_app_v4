/**
 * Postseason Qualification, Playoff Seeding & Multi-Pool Ruleset Types
 */

import { StandingsRowOutput, StandingsGameInput } from "./standings";

export type AdvancementType =
  | "DIRECT_QUALIFICATION"
  | "WILDCARD"
  | "CONSOLATION"
  | "PROMOTION"
  | "RELEGATION";

export interface AdvancementZone {
  id: string;
  name: string;             // e.g. "Championship Playoff Berth", "Consolation Flight", "Relegation"
  color: "emerald" | "blue" | "amber" | "rose" | "indigo" | "purple";
  startRank: number;        // 1-indexed (e.g. 1)
  endRank: number;          // 1-indexed (e.g. 2 for top 2)
  type: AdvancementType;
  description?: string;
}

export type UnevenGroupNormalization =
  | "NONE"
  | "DROP_LOWEST_TEAM_RESULTS"  // FIFA/UEFA standard: discard matches vs last-place team in larger groups
  | "POINTS_PER_GAME";          // Rank by PPG, avg GD/game, avg GF/game

export type CrossGroupTieBreaker =
  | "GROUP_RANK"
  | "POINTS_PER_GAME"
  | "TOTAL_POINTS"
  | "GOAL_DIFFERENTIAL"
  | "GOALS_FOR"
  | "FEWEST_GOALS_AGAINST"
  | "DISCIPLINARY"
  | "COIN_TOSS";

export interface WildcardRuleConfig {
  totalWildcards: number;                     // e.g. 1 or 2
  eligibleGroupRanks: number[];               // e.g. [2, 3] (2nd and 3rd place teams)
  normalization: UnevenGroupNormalization;
  crossGroupTieBreakers: CrossGroupTieBreaker[];
}

export type BracketCrossoverPattern =
  | "STANDARD_CROSSOVER"      // 1A vs 2B, 1B vs 2A, etc.
  | "SAME_GROUP_AVOIDANCE"    // Re-seed wildcards to avoid rematching same-group opponents in quarterfinals
  | "OVERALL_SEEDING"         // Overall 1 vs 8, 2 vs 7, 3 vs 6, 4 vs 5
  | "CUSTOM";

export interface CustomBracketMapping {
  placeholderMatch: string;   // e.g. "Group A #1" or "Winner Pool A"
  sourceGroup: string;        // e.g. "Group A"
  sourceRank: number;         // e.g. 1
  flightName?: string;        // e.g. "Gold", "Silver"
}

export interface PlayoffRuleset {
  id?: string;
  name: string;
  description?: string;
  directQualifiersPerGroup: number;
  wildcardRule?: WildcardRuleConfig | null;
  zones: AdvancementZone[];
  crossoverPattern: BracketCrossoverPattern;
  customMappings?: CustomBracketMapping[];
}

/**
 * Group standings descriptor input for qualification calculation
 */
export interface GroupStandingsInput {
  groupId: number;
  groupName: string;
  standings: StandingsRowOutput[];
  games: StandingsGameInput[];
}

export interface QualifiedTeamResult {
  teamId: number;
  teamName: string;
  clubName: string;
  sourceGroupId: number;
  sourceGroupName: string;
  groupRank: number;
  advancementType: AdvancementType;
  advancementZoneName: string;
  overallSeed?: number;
  normalizedPoints?: number;
  normalizedGamesPlayed?: number;
  normalizedGD?: number;
  normalizedGF?: number;
  note?: string;
}

export interface BracketMatchupResolution {
  gameId: number;
  homePlaceholder: string;
  awayPlaceholder: string;
  resolvedHomeTeam?: { teamId: number; teamName: string; seed?: number } | null;
  resolvedAwayTeam?: { teamId: number; teamName: string; seed?: number } | null;
  status: "FULLY_RESOLVED" | "PARTIALLY_RESOLVED" | "UNRESOLVED";
}

export interface MultiGroupQualificationResult {
  directQualifiers: QualifiedTeamResult[];
  wildcards: QualifiedTeamResult[];
  consolationTeams: QualifiedTeamResult[];
  relegatedTeams: QualifiedTeamResult[];
  allAdvancingTeams: QualifiedTeamResult[];
  wildcardLeaderboard: QualifiedTeamResult[];
  bracketResolutions?: BracketMatchupResolution[];
}

/**
 * Standard Playoff Configuration Presets
 */
export const DEFAULT_PLAYOFF_PRESETS: Record<string, PlayoffRuleset> = {
  TOP_2_ADVANCE_CROSSOVER: {
    name: "Top 2 Advance (Standard Crossover)",
    description: "Top 2 teams from each group advance to Championship bracket (1A vs 2B, 1B vs 2A).",
    directQualifiersPerGroup: 2,
    crossoverPattern: "STANDARD_CROSSOVER",
    zones: [
      {
        id: "z_champ",
        name: "Championship Flight (Quarterfinals)",
        color: "emerald",
        startRank: 1,
        endRank: 2,
        type: "DIRECT_QUALIFICATION",
        description: "Advances to Championship Knockout Bracket",
      },
    ],
  },
  TOP_1_PLUS_WILDCARD: {
    name: "Group Winners + Best 2nd Place Wildcards",
    description: "Group winners advance directly; best second-place teams advance as wildcards with drop-lowest normalization.",
    directQualifiersPerGroup: 1,
    wildcardRule: {
      totalWildcards: 2,
      eligibleGroupRanks: [2],
      normalization: "DROP_LOWEST_TEAM_RESULTS",
      crossGroupTieBreakers: [
        "POINTS_PER_GAME",
        "GOAL_DIFFERENTIAL",
        "GOALS_FOR",
        "FEWEST_GOALS_AGAINST",
        "DISCIPLINARY",
      ],
    },
    crossoverPattern: "SAME_GROUP_AVOIDANCE",
    zones: [
      {
        id: "z_winners",
        name: "Direct Semifinal Berth",
        color: "emerald",
        startRank: 1,
        endRank: 1,
        type: "DIRECT_QUALIFICATION",
      },
      {
        id: "z_wildcard_zone",
        name: "Wildcard Contention",
        color: "blue",
        startRank: 2,
        endRank: 2,
        type: "WILDCARD",
      },
    ],
  },
  GOLD_AND_SILVER_FLIGHTS: {
    name: "Multi-Flight (Gold & Silver Flights)",
    description: "Top 2 advance to Gold Flight; 3rd & 4th advance to Silver Consolation Flight.",
    directQualifiersPerGroup: 2,
    crossoverPattern: "STANDARD_CROSSOVER",
    zones: [
      {
        id: "z_gold",
        name: "Gold Flight (Championship)",
        color: "emerald",
        startRank: 1,
        endRank: 2,
        type: "DIRECT_QUALIFICATION",
      },
      {
        id: "z_silver",
        name: "Silver Flight (Consolation)",
        color: "indigo",
        startRank: 3,
        endRank: 4,
        type: "CONSOLATION",
      },
    ],
  },
};

