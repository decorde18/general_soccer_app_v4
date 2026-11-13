/**
 * Standings Projections, Clinching, and Elimination Types
 */

export type ClinchStatus =
  | "clinched_title"
  | "clinched_playoff"
  | "eliminated_title"
  | "eliminated_playoff"
  | "in_contention";

export type ClinchBadge =
  | "c-div"      // Clinched division title / 1st place
  | "c-playoff"  // Clinched playoff qualification spot
  | "c-seed1"    // Clinched #1 overall seed
  | "e"          // Mathematically eliminated from division championship
  | "e-playoff"  // Mathematically eliminated from postseason advancement
  | null;

export interface TeamProjectionResult {
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  currentRank: number;
  currentPoints: number;
  gamesPlayed: number;
  gamesRemaining: number;
  maxPossiblePoints: number;
  minPossiblePoints: number;
  highestPossibleFinish: number;
  lowestPossibleFinish: number;
  finishRange: string; // e.g. "1st", "1st - 3rd"
  clinchStatus: ClinchStatus;
  clinchBadge: ClinchBadge;
  clinchNote: string;
  magicNumber: number | null; // Points needed by this team / dropped by chaser to guarantee 1st
}

export interface ProjectionsOptions {
  playoffSpots?: number | null;   // e.g. 2 for top 2 advance
  relegationSpots?: number | null;// e.g. bottom 2
  pointsPerWin?: number;          // Default: 3
  pointsPerLoss?: number;         // Default: 0
  totalScheduledMatchesPerTeam?: number | null; // Optional override if not all games are in DB
}

export interface UnplayedMatchInput {
  id: number;
  homeTeamSeasonId: number;
  awayTeamSeasonId: number;
  status?: string;
}

