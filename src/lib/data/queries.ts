/**
 * lib/data/queries.ts
 *
 * All read queries in one place, built directly from the schema.
 * Each function returns typed, UI-ready data (camelCase, dates as strings).
 * For writes, use server actions in lib/actions/.
 */

import prisma from "@/lib/prisma";
import { ensureLegacyExtrasMigrated } from "@/lib/db/ensureLegacyExtrasMigrated";
import { formatTeamName } from "@/lib/utils/teamName";
import { calculateActivePlayerTimeOnField, getPlayerOnFieldIntervals } from "@/lib/utils/dateTimeUtils";
import { fuzzyFilterPeople } from "@/lib/utils/fuzzySearch";
import { calculateStandings } from "@/lib/standings/standingsEngine";
import { resolveStandingsRuleset } from "@/lib/standings/resolveStandingsRuleset";
import { safeParseMatchRules } from "@/lib/utils/gameRules";
import type { StandingsTeamInput, StandingsGameInput } from "@/lib/types/standings";

// ─── Shared helpers ───────────────────────────────────────────────────────────

function toDateString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const y = val.getUTCFullYear();
    const m = (val.getUTCMonth() + 1).toString().padStart(2, "0");
    const d = val.getUTCDate().toString().padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "string") return val.slice(0, 10);
  return null;
}

function toTimeString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const h = val.getUTCHours().toString().padStart(2, "0");
    const m = val.getUTCMinutes().toString().padStart(2, "0");
    const s = val.getUTCSeconds().toString().padStart(2, "0");
    return `${h}:${m}:${s}`;
  }
  if (typeof val === "string") return val;
  return null;
}

function toDateTimeString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string") return val;
  return null;
}

/**
 * Maps leagues.is_active (boolean) → UI status enum.
 * update this to just: return val as LeagueStatus
 */
function mapLeagueStatus(val: unknown): LeagueStatus {
  if (val === "active" || val === "upcoming" || val === "inactive") return val;
  return val ? "active" : "inactive";
}

// ─── Types ────────────────────────────────────────────────────────────────────

import type { OrganizationType } from "@/lib/types/organization";

export type LeagueStatus = "active" | "upcoming" | "inactive";
export type ClubType = OrganizationType | string;
export type TeamGender = "MALE" | "FEMALE" | "MIXED";
export type GameStatus =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "postponed"
  | "cancelled";
export type GameType =
  | "league"
  | "tournament"
  | "friendly"
  | "scrimmage"
  | "exhibition"
  | "playoff";
export type PlayerStatus =
  | "interested"
  | "rostered"
  | "trying out"
  | "not playing";
export type StaffRole =
  | "head_coach"
  | "assistant_coach"
  | "team_admin"
  | "stats_keeper";
export type ClubStaffRole = "club_admin" | "director" | "registrar";
export type CoachType =
  | "head_coach"
  | "assistant_coach"
  | "goalkeeper_coach"
  | "trainer"
  | "other";
export type StatSource = "manual" | "calculated" | "hybrid";
export type EventCategory = "training" | "social" | "team" | "other";

export interface League extends Record<string, unknown> {
  id: number;
  name: string;
  abbreviation: string | null;
  governingBodyId: number | null;
  governingBodyName: string | null;
  description: string | null;
  isTournament: boolean;
  status: LeagueStatus;
  matchRules?: string | null;
  createdAt: string | null;
  modifiedAt: string | null;
}

export interface GoverningBody {
  id: number;
  name: string;
  abbreviation: string | null;
  website: string | null;
}

export interface Club {
  id: number;
  name: string;
  abbreviation: string | null;
  location: string | null;
  locationId: number | null;
  logoUrl: string | null;
  foundedYear: number | null;
  contactInfo: string | null;
  type: ClubType;
  isActive: boolean;
  createdAt: string | null;
  modifiedAt: string | null;
}

export interface SeasonAgeGroup {
  id: number;
  ageGroupId: number;
  ageGroupName: string;
}

export interface Season {
  id: number;
  seasonName: string;
  startDate: string;
  endDate: string;
  status: string;
  isCurrent: boolean;
  createdAt: string | null;
  ageGroups?: SeasonAgeGroup[];
  ageGroupIds?: number[];
}

export interface AgeGroup {
  id: number;
  name: string;
  beginDate: string | null;
  endDate: string | null;
}

export interface Team {
  id: number;
  clubId: number;
  clubName: string;
  teamName: string;
  gender: TeamGender;
  isActive: boolean;
  createdAt: string | null;
}

export interface TeamSeason {
  id: number;
  teamId: number;
  teamName: string;
  clubId: number;
  clubName: string;
  seasonId: number;
  seasonName: string;
  ageGroup: number | null;
  ageGroupName: string | null;
  isActive: boolean;
  clubType?: string | null;
  gender?: string | null;
}

export interface SubTeamInfo {
  teamSeasonId: number;
  teamId: number;
  squadCode: string;
  squadName: string;
  teamName: string;
  isCurrent: boolean;
}

export interface SubTeamResolution {
  currentTeamSeason: TeamSeason | null;
  subTeams: SubTeamInfo[];
  programTeamSeasonIds: number[];
}

export interface LeagueNode {
  id: number;
  leagueId: number;
  leagueName: string;
  parentId: number | null;
  name: string;
  nodeType: string;
  level: number;
  displayOrder: number;
  startDate: string | null;
  endDate: string | null;
  matchRules?: string | null;
}

export interface LeagueNodeSeason {
  id: number;
  leagueNodeId: number;
  leagueNodeName: string;
  fullPath?: string;
  leagueId: number;
  leagueName: string;
  seasonId: number;
  seasonName: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
}

export interface Game {
  id: number;
  seasonId: number;
  seasonName: string;
  homeTeamSeasonId: number;
  homeTeamName: string;
  homeClubName: string;
  homeClubAbbreviation?: string | null;
  awayTeamSeasonId: number;
  awayTeamName: string;
  awayClubName: string;
  awayClubAbbreviation?: string | null;
  status: GameStatus;
  gameType: GameType;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  locationId: number | null;
  locationName: string | null;
  sublocationId?: number | null;
  sublocationName?: string | null;
  homeScore: number | null;
  awayScore: number | null;
  homePenaltyScore: number | null;
  awayPenaltyScore: number | null;
  finalStatus: string | null;
  notes: string | null;
  videoLink: string | null;
  timezoneLabel: string | null;
  leagueName?: string | null;
  settings: {
    playersOnField: number;
    periodCount?: number;
    periodDuration?: number;
    hasOvertime?: boolean;
    overtimePeriods?: number;
    overtimeDuration?: number;
    goldenGoal?: boolean;
    tiebreakerMode?: string;
    hasShootout?: boolean;
    clockDirection?: string;
    reentryRule?: string;
    maxTotalSubsPerTeam?: number;
    maxSubWindowsPerGame?: number;
    maxSubWindowsPerHalf?: number;
    autoStopClockOnMajorEvent?: boolean;
    clockRuleProfile?: string;
    mercyRuleGoalDiff?: number;
    mercyRuleRunningClock?: boolean;
  };
  ourName?: string;
  opponentName?: string;
  ourClubAbbreviation?: string | null;
  opponentClubAbbreviation?: string | null;
}

export interface Player {
  id: number; // player_teams.id (roster entry)
  personId: number;
  firstName: string;
  lastName: string;
  nickname: string | null;
  email: string | null;
  birthDate: string | null;
  gender: string | null;
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  jerseyNumber: number | null;
  altJerseyNumber: number | null;
  gkNumber: number | null;
  position: string | null;
  grade: string | null;
  status: PlayerStatus;
  captain: boolean;
  isActive: boolean;
  joinedDate: string | null;
  photoUrl?: string | null;
  photoStatus?: string | null;
  photoRejectionReason?: string | null;
  squadLevel?: string | null;
  squadLevels?: string[];
  teamSeasonIds?: number[];
}

export interface TeamStaffMember {
  id: number;
  personId: number;
  firstName: string;
  lastName: string;
  email: string | null;
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  seasonName: string;
  role: StaffRole;
  isActive: boolean;
  joinedDate: string | null;
  leftDate: string | null;
}

export interface ClubStaffMember {
  id: number;
  personId: number;
  firstName: string;
  lastName: string;
  email: string | null;
  clubId: number;
  clubName: string;
  role: ClubStaffRole;
  isActive: boolean;
  joinedDate: string | null;
  leftDate: string | null;
}

export interface StatsFilterOptions {
  seasonId?: number;
  leagueId?: number;
  leagueNodeSeasonId?: number;
  teamSeasonId?: number;
  clubId?: number;
  scope?: "season" | "career" | "competition";
}

export interface PlayerSeasonStats {
  id: number;
  playerId: number;
  firstName: string;
  lastName: string;
  teamSeasonId: number;
  teamName: string;
  goals: number;
  assists: number;
  points: number;
  plusMinus: number;
  yellowCards: number;
  redCards: number;
  gamesPlayed: number;
  gamesStarted: number;
  minutesPlayed: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  cleanSheets: number;
  penaltyGoals: number;
  statsSource: StatSource;
  notes: string | null;
}

export interface ComprehensiveTeamStats {
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  seasonName?: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifferential: number;
  pointsPerMatch: number;
  goalsForPerGame: number;
  goalsAgainstPerGame: number;
  cleanSheets: number;
  yellowCards: number;
  redCards: number;
}

export interface TeamSeasonRecord {
  id: number;
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  leagueNodeSeasonId: number | null;
  wins: number;
  losses: number;
  draws: number;
  goalsFor: number;
  goalsAgainst: number;
  gamesPlayed: number;
  points: number;
  recordSource: StatSource;
  bonusPoints?: number;
  shutouts?: number;
  pointsPerGame?: number;
  tiebreakerReason?: string;
  disciplinaryPoints?: number;
}

export interface Address {
  id: number;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
}

export interface Location {
  id: number;
  name: string;
  abbreviation: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
}

export interface EventRecord {
  id: number;
  title: string;
  description: string | null;
  startDatetime: string;
  endDatetime: string;
  isAllDay: boolean;
  teamSeasonId: number | null;
  teamName: string | null;
  eventTypeId: number | null;
  eventTypeName: string | null;
  eventCategory: EventCategory | null;
  locationId: number | null;
  locationName: string | null;
  videoLink: string | null;
  recurrenceRule: string | null;
}

// ─── Governing Bodies ─────────────────────────────────────────────────────────

export async function getGoverningBodies(): Promise<GoverningBody[]> {
  const bodies = await prisma.governing_bodies.findMany({
    orderBy: { name: "asc" },
  });
  return bodies.map((r) => ({
    id: r.id,
    name: r.name,
    abbreviation: r.abbreviation ?? null,
    website: r.website ?? null,
  }));
}

// ─── Leagues ──────────────────────────────────────────────────────────────────

export async function getLeagues(): Promise<League[]> {
  const leaguesData = await prisma.leagues.findMany({
    include: { governing_bodies: true },
    orderBy: { name: "asc" },
  });
  return leaguesData.map(mapLeagueRow);
}

export async function getLeagueById(id: number): Promise<League | null> {
  const leagueData = await prisma.leagues.findUnique({
    where: { id },
    include: { governing_bodies: true },
  });
  return leagueData ? mapLeagueRow(leagueData) : null;
}

function mapLeagueRow(r: any): League {
  return {
    id: r.id,
    name: r.name,
    abbreviation: r.abbreviation ?? null,
    governingBodyId: r.governing_body_id ?? null,
    governingBodyName:
      r.governing_bodies?.name ?? r.governing_body_name ?? null,
    description: r.description ?? null,
    isTournament: !!r.is_tournament,
    status: mapLeagueStatus(r.status),
    matchRules: r.match_rules ?? null,
    createdAt: toDateTimeString(r.created_at),
    modifiedAt: toDateTimeString(r.modified_at),
  };
}

// ─── League Nodes ─────────────────────────────────────────────────────────────

export async function getLeagueNodes(leagueId?: number): Promise<LeagueNode[]> {
  const nodes = await prisma.league_nodes.findMany({
    where: leagueId ? { league_id: leagueId } : undefined,
    include: { leagues: true },
    orderBy: [{ league_id: "asc" }, { level: "asc" }, { display_order: "asc" }],
  });
  return nodes.map((r) => ({
    id: r.id,
    leagueId: r.league_id,
    leagueName: r.leagues.name,
    parentId: r.parent_id ?? null,
    name: r.name,
    nodeType: r.node_type,
    level: r.level ?? 0,
    displayOrder: r.display_order ?? 0,
    startDate: toDateString(r.start_date),
    endDate: toDateString(r.end_date),
    matchRules: r.match_rules ?? null,
  }));
}

// ─── League Node Seasons ──────────────────────────────────────────────────────

export async function getLeagueNodeSeasons(
  leagueId?: number,
  seasonId?: number,
  leafOnly = true,
): Promise<LeagueNodeSeason[]> {
  const nodeSeasons = await prisma.league_node_seasons.findMany({
    where: {
      league_nodes: {
        ...(leagueId ? { league_id: leagueId } : {}),
        ...(leafOnly ? { other_league_nodes: { none: {} } } : {}),
      },
      season_id: seasonId ? seasonId : undefined,
    },
    include: {
      league_nodes: {
        include: { leagues: true },
      },
      seasons: true,
    },
    orderBy: [
      { league_nodes: { leagues: { name: "asc" } } },
      { league_nodes: { level: "asc" } },
      { league_nodes: { display_order: "asc" } },
    ],
  });
  // Build full hierarchy path (e.g. "Girls > U13 > South") for each node
  const leagueIds = Array.from(new Set(nodeSeasons.map((r) => r.league_nodes.league_id)));
  const allNodes = leagueIds.length > 0
    ? await prisma.league_nodes.findMany({
        where: { league_id: { in: leagueIds } },
        select: { id: true, name: true, parent_id: true, league_id: true },
      })
    : [];
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));

  const buildFullPath = (nodeId: number): string => {
    const parts: string[] = [];
    let curr = nodeMap.get(nodeId);
    const visited = new Set<number>();
    while (curr && !visited.has(curr.id)) {
      visited.add(curr.id);
      parts.unshift(curr.name);
      curr = curr.parent_id ? nodeMap.get(curr.parent_id) : undefined;
    }
    return parts.join(" > ");
  };

  return nodeSeasons.map((r) => ({
    id: r.id,
    leagueNodeId: r.league_node_id,
    leagueNodeName: r.league_nodes.name,
    fullPath: buildFullPath(r.league_node_id) || r.league_nodes.name,
    leagueId: r.league_nodes.league_id,
    leagueName: r.league_nodes.leagues.name,
    seasonId: r.season_id,
    seasonName: r.seasons.season_name,
    startDate: toDateString(r.start_date),
    endDate: toDateString(r.end_date),
    isActive: !!r.is_active,
  }));
}

// ─── Clubs ────────────────────────────────────────────────────────────────────

export async function getClubs(activeOnly = false): Promise<Club[]> {
  const clubs = await prisma.clubs.findMany({
    where: activeOnly ? { is_active: true } : undefined,
    orderBy: { name: "asc" },
  });
  return clubs.map(mapClubRow);
}

export async function getClubById(id: number): Promise<Club | null> {
  const club = await prisma.clubs.findUnique({
    where: { id },
  });
  return club ? mapClubRow(club) : null;
}

function mapClubRow(r: any): Club {
  return {
    id: r.id,
    name: r.name,
    abbreviation: r.abbreviation ?? null,
    location: r.location ?? null,
    locationId: r.location_id ?? null,
    logoUrl: r.logo_url ?? null,
    foundedYear: r.founded_year ?? null,
    contactInfo: r.contact_info ?? null,
    type: r.type ?? "club",
    isActive: !!r.is_active,
    createdAt: toDateTimeString(r.created_at),
    modifiedAt: toDateTimeString(r.modified_at),
  };
}

// ─── Seasons ──────────────────────────────────────────────────────────────────

export async function getSeasons(): Promise<Season[]> {
  const seasons = await prisma.seasons.findMany({
    orderBy: { start_date: "desc" },
    include: {
      season_age_groups: {
        include: {
          age_groups: true,
        },
      },
    },
  });
  return seasons.map(mapSeasonRow);
}

export async function getCurrentSeason(): Promise<Season | null> {
  const season = await prisma.seasons.findFirst({
    orderBy: { start_date: "desc" },
    include: {
      season_age_groups: {
        include: {
          age_groups: true,
        },
      },
    },
  });
  return season ? mapSeasonRow(season) : null;
}

export async function getSeasonById(id: number): Promise<Season | null> {
  const season = await prisma.seasons.findUnique({
    where: { id },
    include: {
      season_age_groups: {
        include: {
          age_groups: true,
        },
      },
    },
  });
  return season ? mapSeasonRow(season) : null;
}

function mapSeasonRow(r: any): Season {
  const ageGroups =
    r.season_age_groups?.map((sag: any) => ({
      id: sag.id,
      ageGroupId: sag.age_group_id,
      ageGroupName: sag.age_groups?.name || `Age Group #${sag.age_group_id}`,
    })) || [];

  return {
    id: r.id,
    seasonName: r.season_name,
    startDate: toDateString(r.start_date)!,
    endDate: toDateString(r.end_date)!,
    status: r.status || "upcoming",
    isCurrent: !!r.is_current,
    createdAt: toDateTimeString(r.created_at),
    ageGroups,
    ageGroupIds: ageGroups.map((ag: any) => ag.ageGroupId),
  };
}

// ─── Age Groups ───────────────────────────────────────────────────────────────

export async function getAgeGroups(): Promise<AgeGroup[]> {
  const groups = await prisma.age_groups.findMany({
    orderBy: { name: "asc" },
  });
  return groups.map((r) => ({
    id: r.id,
    name: r.name,
    beginDate: toDateString(r.begin_date),
    endDate: toDateString(r.end_date),
  }));
}

// ─── Teams ────────────────────────────────────────────────────────────────────

export async function getTeams(activeOnly = false): Promise<Team[]> {
  const teamsData = await prisma.teams.findMany({
    where: activeOnly ? { is_active: true } : undefined,
    include: { clubs: true },
    orderBy: [{ clubs: { name: "asc" } }, { team_name: "asc" }],
  });
  return teamsData.map(mapTeamRow);
}

export async function getTeamById(id: number): Promise<Team | null> {
  const teamData = await prisma.teams.findUnique({
    where: { id },
    include: { clubs: true },
  });
  return teamData ? mapTeamRow(teamData) : null;
}

export async function getTeamsByClub(clubId: number): Promise<Team[]> {
  const teamsData = await prisma.teams.findMany({
    where: { club_id: clubId },
    include: { clubs: true },
    orderBy: { team_name: "asc" },
  });
  return teamsData.map(mapTeamRow);
}

function mapTeamRow(r: any): Team {
  return {
    id: r.id,
    clubId: r.club_id,
    clubName: r.clubs?.name ?? r.club_name,
    teamName: r.team_name,
    gender: r.gender,
    isActive: !!r.is_active,
    createdAt: toDateTimeString(r.created_at),
  };
}

// ─── Team Seasons ─────────────────────────────────────────────────────────────

export async function getTeamSeasons(
  seasonId?: number,
  clubId?: number,
): Promise<TeamSeason[]> {
  const teamSeasons = await prisma.team_seasons.findMany({
    where: {
      season_id: seasonId ? seasonId : undefined,
      teams: clubId ? { club_id: clubId } : undefined,
    },
    include: {
      teams: {
        include: { clubs: true },
      },
      seasons: true,
      age_groups: true,
    },
    orderBy: [
      { seasons: { start_date: "desc" } },
      { teams: { clubs: { name: "asc" } } },
      { teams: { team_name: "asc" } },
    ],
  });
  return teamSeasons.map((r) => ({
    id: r.id,
    teamId: r.team_id,
    teamName: formatTeamName({ team_name: r.teams.team_name, club: r.teams.clubs }, "short"),
    clubId: r.teams.club_id,
    clubName: r.teams.clubs.name,
    seasonId: r.season_id,
    seasonName: r.seasons.season_name,
    ageGroup: r.age_group ?? null,
    ageGroupName: r.age_groups?.name ?? null,
    isActive: !!r.is_active,
    clubType: r.teams.clubs.type,
  }));
}

export async function getTeamSeasonById(
  id: number,
): Promise<TeamSeason | null> {
  const teamSeason = await prisma.team_seasons.findUnique({
    where: { id },
    include: {
      teams: {
        include: { clubs: true },
      },
      seasons: true,
      age_groups: true,
    },
  });
  if (!teamSeason) return null;
  return {
    id: teamSeason.id,
    teamId: teamSeason.team_id,
    teamName: teamSeason.teams.team_name,
    clubId: teamSeason.teams.club_id,
    clubName: teamSeason.teams.clubs.name,
    seasonId: teamSeason.season_id,
    seasonName: teamSeason.seasons.season_name,
    ageGroup: teamSeason.age_group ?? null,
    ageGroupName: teamSeason.age_groups?.name ?? null,
    isActive: !!teamSeason.is_active,
    clubType: teamSeason.teams.clubs.type,
    gender: teamSeason.teams.gender,
  };
}

// ─── Sub-Teams & Squad Resolution ─────────────────────────────────────────────

export async function resolveSubTeams(
  teamSeasonId: number
): Promise<SubTeamResolution> {
  const currentTs = await prisma.team_seasons.findUnique({
    where: { id: teamSeasonId },
    include: {
      teams: {
        include: {
          clubs: true,
        },
      },
      seasons: true,
      age_groups: true,
    },
  });

  if (!currentTs) {
    return {
      currentTeamSeason: null,
      subTeams: [],
      programTeamSeasonIds: [teamSeasonId],
    };
  }

  const teamInfo: TeamSeason = {
    id: currentTs.id,
    teamId: currentTs.team_id,
    teamName: currentTs.teams.team_name,
    clubId: currentTs.teams.club_id,
    clubName: currentTs.teams.clubs.name,
    clubType: currentTs.teams.clubs.type,
    seasonId: currentTs.season_id,
    seasonName: currentTs.seasons.season_name,
    ageGroup: currentTs.age_group,
    ageGroupName: currentTs.age_groups?.name ?? null,
    isActive: Boolean(currentTs.is_active),
    gender: currentTs.teams.gender,
  };

  const isHighSchool =
    currentTs.teams.clubs.type === "high_school" ||
    currentTs.teams.team_name.toLowerCase().includes("varsity") ||
    currentTs.teams.team_name.toLowerCase().includes("jv") ||
    currentTs.teams.team_name.toLowerCase().includes("freshman");

  const nameLower = currentTs.teams.team_name.toLowerCase();
  const isU12OrClubSquad =
    nameLower.includes("elite") ||
    nameLower.includes("lm") ||
    nameLower.includes("dc") ||
    nameLower.includes("premier") ||
    Boolean(currentTs.age_group);

  // If neither high school nor potential club squad, return self strictly
  if (!isHighSchool && !isU12OrClubSquad) {
    return {
      currentTeamSeason: teamInfo,
      subTeams: [],
      programTeamSeasonIds: [currentTs.id],
    };
  }

  // Find candidate sister teams under the same club, season, and gender
  const candidates = await prisma.team_seasons.findMany({
    where: {
      season_id: currentTs.season_id,
      is_active: true,
      teams: {
        club_id: currentTs.teams.club_id,
        gender: currentTs.teams.gender,
      },
    },
    include: {
      teams: true,
    },
    orderBy: { id: "asc" },
  });

  if (candidates.length <= 1) {
    return {
      currentTeamSeason: teamInfo,
      subTeams: [],
      programTeamSeasonIds: [currentTs.id],
    };
  }

  let matchedSisters: typeof candidates = [];

  if (isHighSchool) {
    // Only include teams that are high school squads (Varsity, JV, Frosh)
    matchedSisters = candidates.filter((ts) => {
      const tn = ts.teams.team_name.toLowerCase();
      return (
        tn.includes("varsity") ||
        tn.includes("jv") ||
        tn.includes("freshman") ||
        tn.includes("frosh")
      );
    });
  } else {
    // Club squads (e.g. U12 Elite with LM and DC)
    // Must either match age_group or share name roots (e.g. both have "u12" or "elite" or "lm" or "dc")
    const isCurrentLMOrDC = nameLower.includes("lm") || nameLower.includes("dc");
    const isCurrentElite = nameLower.includes("elite");

    matchedSisters = candidates.filter((ts) => {
      // Must be same age group if both have age group specified
      if (currentTs.age_group && ts.age_group && currentTs.age_group !== ts.age_group) {
        return false;
      }

      const tn = ts.teams.team_name.toLowerCase();
      const isSisterLMOrDC = tn.includes("lm") || tn.includes("dc");
      const isSisterElite = tn.includes("elite");

      if ((isCurrentLMOrDC || isCurrentElite) && (isSisterLMOrDC || isSisterElite)) {
        return true;
      }

      // Check common age prefix e.g. "u12" or "u-12"
      const ageMatchesCurrent = currentTs.teams.team_name.match(/u[- ]?(\d+)/i);
      const ageMatchesSister = ts.teams.team_name.match(/u[- ]?(\d+)/i);
      if (ageMatchesCurrent && ageMatchesSister && ageMatchesCurrent[1] === ageMatchesSister[1]) {
        return isSisterLMOrDC || isSisterElite;
      }

      return false;
    });
  }

  // If only 1 or 0 matched, no sub-teams exist
  if (matchedSisters.length <= 1) {
    return {
      currentTeamSeason: teamInfo,
      subTeams: [],
      programTeamSeasonIds: [currentTs.id],
    };
  }

  // Map to SubTeamInfo
  const subTeams: SubTeamInfo[] = matchedSisters.map((ts) => {
    const rawName = ts.teams.team_name;
    const squad = extractSquadLevel(rawName);
    let squadCode = squad;
    let squadName = squad;

    if (squad === "Varsity") {
      squadCode = "V";
      squadName = "Varsity (V)";
    } else if (squad === "JV") {
      squadCode = "JV";
      squadName = "Junior Varsity (JV)";
    } else if (squad === "Elite") {
      squadCode = "Elite";
      squadName = rawName.includes("U12") ? "U12 Elite" : "Elite";
    }

    return {
      teamSeasonId: ts.id,
      teamId: ts.team_id,
      squadCode,
      squadName,
      teamName: rawName,
      isCurrent: ts.id === currentTs.id,
    };
  });

  // Sort subTeams logically:
  // High School: Varsity (V) first, then JV, then others
  // Club: Elite first, then LM, DC, or alphabetically
  subTeams.sort((a, b) => {
    if (a.squadCode === "V") return -1;
    if (b.squadCode === "V") return 1;
    if (a.squadCode === "JV" && b.squadCode !== "V") return -1;
    if (b.squadCode === "JV" && a.squadCode !== "V") return 1;
    if (a.squadCode === "Elite") return -1;
    if (b.squadCode === "Elite") return 1;
    if (a.squadCode === "LM" && b.squadCode === "DC") return -1;
    if (a.squadCode === "DC" && b.squadCode === "LM") return 1;
    return a.squadName.localeCompare(b.squadName);
  });

  return {
    currentTeamSeason: teamInfo,
    subTeams,
    programTeamSeasonIds: subTeams.map((st) => st.teamSeasonId),
  };
}

// ─── Players (roster) ─────────────────────────────────────────────────────────

export function extractSquadLevel(teamName: string): string {
  const t = (teamName || "").toLowerCase();
  if (t.includes("navy")) return "JV Navy";
  if (t.includes("gold")) return "JV Gold";
  if (t.includes("freshman") || t.includes("frosh")) return "Freshman";
  if (t.includes("junior varsity") || t.includes("jv")) return "JV";
  if (t.includes("varsity")) return "Varsity";
  if (t.includes("dc")) return "DC";
  if (t.includes("lm")) return "LM";
  if (t.includes("premier")) return "Premier";
  if (t.includes("elite")) return "Elite";
  return teamName;
}

export async function getPlayersByTeamSeason(
  teamSeasonId: number,
  options?: {
    includeProgramPool?: boolean;
    targetTeamSeasonIds?: number[];
  }
): Promise<Player[]> {
  let targetTsIds = options?.targetTeamSeasonIds;

  if (!targetTsIds || targetTsIds.length === 0) {
    if (options?.includeProgramPool !== false) {
      const res = await resolveSubTeams(teamSeasonId);
      targetTsIds = res.programTeamSeasonIds;
    } else {
      targetTsIds = [teamSeasonId];
    }
  }

  const playersData = await prisma.player_teams.findMany({
    where: { team_season_id: { in: targetTsIds } },
    include: {
      people: true,
      team_seasons: {
        include: {
          teams: {
            include: { clubs: true },
          },
        },
      },
    },
    orderBy: [
      { people: { last_name: "asc" } },
      { people: { first_name: "asc" } },
    ],
  });

  const personMap = new Map<number, { primary: any; squadLevels: Set<string>; teamSeasonIds: Set<number> }>();

  for (const r of playersData) {
    const pId = r.player_id;
    const squad = extractSquadLevel(r.team_seasons?.teams?.team_name || "");

    if (!personMap.has(pId)) {
      personMap.set(pId, {
        primary: r,
        squadLevels: new Set([squad]),
        teamSeasonIds: new Set([r.team_season_id]),
      });
    } else {
      const entry = personMap.get(pId)!;
      entry.squadLevels.add(squad);
      entry.teamSeasonIds.add(r.team_season_id);
      if (r.team_season_id === teamSeasonId) {
        entry.primary = r;
      }
    }
  }

  const result: Player[] = [];
  for (const { primary, squadLevels, teamSeasonIds } of personMap.values()) {
    const player = mapPlayerRow(primary);
    const levelsArr = Array.from(squadLevels);
    player.squadLevels = levelsArr;
    player.squadLevel = levelsArr.join(" & ");
    player.teamSeasonIds = Array.from(teamSeasonIds);
    result.push(player);
  }

  return result.sort((a, b) => {
    const lastCompare = (a.lastName || "").localeCompare(b.lastName || "");
    if (lastCompare !== 0) return lastCompare;
    return (a.firstName || "").localeCompare(b.firstName || "");
  });
}


export async function getPlayersByPerson(personId: number): Promise<Player[]> {
  const playersData = await prisma.player_teams.findMany({
    where: { player_id: personId },
    include: {
      people: true,
      team_seasons: {
        include: {
          teams: {
            include: { clubs: true },
          },
        },
      },
    },
    orderBy: [{ team_seasons: { season_id: "desc" } }],
  });
  return playersData.map(mapPlayerRow);
}

function mapPlayerRow(r: any): Player {
  const person = r.people ?? r;
  const teamSeason = r.team_seasons;
  const team = teamSeason?.teams;
  const club = team?.clubs;

  return {
    id: r.id,
    personId: r.player_id ?? r.person_id,
    firstName: person.first_name,
    lastName: person.last_name,
    nickname: person.nickname ?? null,
    email: person.email ?? null,
    birthDate: toDateString(person.birth_date),
    gender: person.gender ?? null,
    teamSeasonId: r.team_season_id,
    teamName: team?.team_name ?? r.team_name,
    clubName: club?.name ?? r.club_name,
    jerseyNumber: r.jersey_number ?? null,
    altJerseyNumber: r.alt_jersey_number ?? null,
    gkNumber: r.gk_number ?? null,
    position: r.position ?? null,
    grade: r.grade ?? null,
    status: r.status,
    captain: !!r.captain,
    isActive: !!r.is_active,
    joinedDate: toDateString(r.joined_date),
    photoUrl: person.photo_url ?? null,
    photoStatus: person.photo_status ?? "not_uploaded",
    photoRejectionReason: person.photo_rejection_reason ?? null,
  };
}

// ─── Team Staff ───────────────────────────────────────────────────────────────

export async function getTeamStaff(
  teamSeasonId: number,
): Promise<TeamStaffMember[]> {
  const staff = await prisma.team_staff.findMany({
    where: { team_season_id: teamSeasonId },
    include: {
      people: true,
      team_seasons: {
        include: {
          teams: { include: { clubs: true } },
          seasons: true,
        },
      },
    },
    orderBy: [{ role: "asc" }, { people: { last_name: "asc" } }],
  });
  return staff.map(mapTeamStaffRow);
}

export async function getTeamStaffByPerson(
  personId: number,
): Promise<TeamStaffMember[]> {
  const staff = await prisma.team_staff.findMany({
    where: { person_id: personId },
    include: {
      people: true,
      team_seasons: {
        include: {
          teams: { include: { clubs: true } },
          seasons: true,
        },
      },
    },
    orderBy: [{ team_seasons: { season_id: "desc" } }],
  });
  return staff.map(mapTeamStaffRow);
}

function mapTeamStaffRow(r: any): TeamStaffMember {
  const person = r.people ?? r;
  const teamSeason = r.team_seasons;
  const team = teamSeason?.teams;
  const club = team?.clubs;
  const season = teamSeason?.seasons;

  return {
    id: r.id,
    personId: r.person_id,
    firstName: person.first_name,
    lastName: person.last_name,
    email: person.email ?? null,
    teamSeasonId: r.team_season_id,
    teamName: team?.team_name ?? r.team_name,
    clubName: club?.name ?? r.club_name,
    seasonName: season?.season_name ?? r.season_name,
    role: r.role,
    isActive: !!r.is_active,
    joinedDate: toDateString(r.joined_date),
    leftDate: toDateString(r.left_date),
  };
}

// ─── Club Staff ───────────────────────────────────────────────────────────────

export async function getClubStaff(clubId: number): Promise<ClubStaffMember[]> {
  const staff = await prisma.club_staff.findMany({
    where: { club_id: clubId },
    include: {
      people: true,
      clubs: true,
    },
    orderBy: [{ role: "asc" }, { people: { last_name: "asc" } }],
  });
  return staff.map((r) => ({
    id: r.id,
    personId: r.person_id,
    firstName: r.people?.first_name ?? "",
    lastName: r.people?.last_name ?? "",
    email: r.people?.email ?? null,
    clubId: r.club_id,
    clubName: r.clubs?.name ?? "",
    role: r.role as ClubStaffRole,
    isActive: !!r.is_active,
    joinedDate: toDateString(r.joined_date),
    leftDate: toDateString(r.left_date),
  }));
}

// ─── Games ────────────────────────────────────────────────────────────────────

export async function getGames(filters?: {
  seasonId?: number;
  teamSeasonId?: number;
  teamSeasonIds?: number[];
  leagueId?: number;
  status?: GameStatus;
  gameType?: GameType;
  clubType?: string;
}): Promise<Game[]> {
  const gamesData = await prisma.games.findMany({
    where: {
      season_id: filters?.seasonId ? filters.seasonId : undefined,
      OR: filters?.teamSeasonIds && filters.teamSeasonIds.length > 0
        ? [
            { home_team_season_id: { in: filters.teamSeasonIds } },
            { away_team_season_id: { in: filters.teamSeasonIds } },
          ]
        : filters?.teamSeasonId
        ? [
            { home_team_season_id: filters.teamSeasonId },
            { away_team_season_id: filters.teamSeasonId },
          ]
        : undefined,
      AND: [
        ...(filters?.leagueId
          ? [
              {
                OR: [
                  {
                    game_league_nodes: {
                      some: {
                        league_node_seasons: {
                          league_nodes: {
                            league_id: filters.leagueId,
                          },
                        },
                      },
                    },
                  },
                  {
                    game_standings_inclusions: {
                      some: {
                        counts_for_standings: true,
                        league_nodes: {
                          league_id: filters.leagueId,
                        },
                      },
                    },
                  },
                ],
              },
            ]
          : []),
        ...(filters?.clubType
          ? [
              {
                OR: [
                  {
                    team_seasons_games_home_team_season_idToteam_seasons: {
                      teams: {
                        clubs: {
                          type: filters.clubType as any,
                        },
                      },
                    },
                  },
                  {
                    team_seasons_games_away_team_season_idToteam_seasons: {
                      teams: {
                        clubs: {
                          type: filters.clubType as any,
                        },
                      },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
      status: filters?.status as any,
      game_type: filters?.gameType as any,
    },
    include: {
      seasons: true,
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
      locations: true,
      locations_sublocations: true,
      game_events_major: {
        include: {
          game_events_goals: true,
          game_events_penalties: true,
        },
      },
      game_league_nodes: {
        include: {
          league_node_seasons: {
            include: {
              league_nodes: {
                include: {
                  leagues: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: [{ start_date: "asc" }, { start_time: "asc" }],
  });
  return gamesData.map(mapGameRow);
}

export async function getGameById(id: number): Promise<Game | null> {
  const gameData = await prisma.games.findUnique({
    where: { id },
    include: {
      seasons: true,
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
      locations: true,
      locations_sublocations: true,
      game_events_major: {
        include: {
          game_events_goals: true,
          game_events_penalties: true,
        },
      },
      game_league_nodes: {
        include: {
          league_node_seasons: {
            include: {
              league_nodes: {
                include: {
                  leagues: true,
                },
              },
            },
          },
        },
      },
    },
  });
  return gameData ? mapGameRow(gameData) : null;
}

function mapGameRow(r: any): Game {
  const homeTeamSeason = r.team_seasons_games_home_team_season_idToteam_seasons;
  const awayTeamSeason = r.team_seasons_games_away_team_season_idToteam_seasons;
  const homeTeam = homeTeamSeason?.teams;
  const awayTeam = awayTeamSeason?.teams;

  const isPlayed = r.status === "completed" || r.status === "in_progress";

  let homeScore: number | null = null;
  let awayScore: number | null = null;
  let homePenaltyScore: number | null = null;
  let awayPenaltyScore: number | null = null;
  let finalStatus: string | null = null;

  if (isPlayed) {
    homeScore = 0;
    awayScore = 0;

    let hasShootout = false;
    let hasGoalEvents = false;

    r.game_events_major?.forEach((major: any) => {
      if (major.event_type === "goal" || (major.game_events_goals && major.game_events_goals.length > 0)) {
        major.game_events_goals?.forEach((goal: any) => {
          hasGoalEvents = true;
          if (goal.team_season_id === r.home_team_season_id) {
            homeScore = (homeScore || 0) + 1;
          } else {
            awayScore = (awayScore || 0) + 1;
          }
        });
      }

      if (
        major.game_events_penalties &&
        major.game_events_penalties.length > 0
      ) {
        major.game_events_penalties.forEach((pen: any) => {
          if (pen.is_shootout) {
            hasShootout = true;
            if (pen.outcome === "goal") {
              const isHomePenalty =
                pen.team_season_id === r.home_team_season_id;
              if (isHomePenalty) {
                homePenaltyScore = (homePenaltyScore || 0) + 1;
              } else {
                awayPenaltyScore = (awayPenaltyScore || 0) + 1;
              }
            }
          }
        });
      }
    });

    // Fallback to manual_score event when no detailed game_events_goals rows exist
    let manualOutcomeStatus: string | null = null;
    if (!hasGoalEvents) {
      const manualScoreEvent = r.game_events_major?.find(
        (m: any) => m.event_type === "manual_score" && m.details,
      );
      if (manualScoreEvent?.details) {
        try {
          const parsed =
            typeof manualScoreEvent.details === "string"
              ? JSON.parse(manualScoreEvent.details)
              : manualScoreEvent.details;
          if (typeof parsed?.home_score === "number") homeScore = parsed.home_score;
          if (typeof parsed?.away_score === "number") awayScore = parsed.away_score;
          if (parsed?.went_to_so) {
            hasShootout = true;
            if (typeof parsed.home_so_score === "number") homePenaltyScore = parsed.home_so_score;
            if (typeof parsed.away_so_score === "number") awayPenaltyScore = parsed.away_so_score;
          }
          if (parsed?.is_forfeit) {
            manualOutcomeStatus = "forfeit";
          } else if (parsed?.went_to_so) {
            manualOutcomeStatus = "penalty_kicks";
          } else if (parsed?.went_to_ot) {
            manualOutcomeStatus = "overtime";
          }
        } catch {}
      }
    }

    if (manualOutcomeStatus) {
      finalStatus = manualOutcomeStatus;
    } else if (hasShootout) {
      finalStatus = "penalty_kicks";
    } else {
      let maxPeriod = 0;
      r.game_events_major?.forEach((major: any) => {
        if (major.period > maxPeriod) {
          maxPeriod = major.period;
        }
      });
      if (maxPeriod > r.default_reg_periods) {
        finalStatus = "overtime";
      } else {
        finalStatus = "regulation";
      }
    }
  }

  const parsedRules = safeParseMatchRules(r.match_rules);

  const primaryNode =
    r.game_league_nodes?.find((n: any) => n.is_primary) ||
    r.game_league_nodes?.[0];
  const leagueObj = primaryNode?.league_node_seasons?.league_nodes?.leagues;
  const nodeObj = primaryNode?.league_node_seasons?.league_nodes;
  const leagueName = leagueObj?.name || nodeObj?.name || null;
  const nodeName = nodeObj?.name || "";
  const playersOnField =
    parsedRules?.playersOnField ?? getPlayersOnFieldFromNodeName(nodeName);

  return {
    id: r.id,
    seasonId: r.season_id,
    seasonName: r.seasons?.season_name ?? r.season_name,
    homeTeamSeasonId: r.home_team_season_id,
    homeTeamName: formatTeamName(
      { team_name: homeTeam?.team_name ?? r.home_team_name, club: homeTeam?.clubs ?? { name: r.home_club_name, abbreviation: r.home_club_abbreviation } },
      "short"
    ),
    homeClubName: homeTeam?.clubs?.name ?? r.home_club_name,
    homeClubAbbreviation: homeTeam?.clubs?.abbreviation ?? null,
    awayTeamSeasonId: r.away_team_season_id,
    awayTeamName: formatTeamName(
      { team_name: awayTeam?.team_name ?? r.away_team_name, club: awayTeam?.clubs ?? { name: r.away_club_name, abbreviation: r.away_club_abbreviation } },
      "short"
    ),
    awayClubName: awayTeam?.clubs?.name ?? r.away_club_name,
    awayClubAbbreviation: awayTeam?.clubs?.abbreviation ?? null,
    status: r.status as GameStatus,
    gameType: r.game_type as GameType,
    startDate: toDateString(r.start_date)!,
    startTime: toTimeString(r.start_time),
    endDate: toDateString(r.end_date),
    endTime: toTimeString(r.end_time),
    locationId: r.location_id ?? null,
    locationName: r.locations?.name ?? r.location_name ?? null,
    sublocationId: r.sublocation_id ?? null,
    sublocationName: r.locations_sublocations?.name ?? null,
    homeScore,
    awayScore,
    homePenaltyScore,
    awayPenaltyScore,
    finalStatus,
    notes: r.notes ?? null,
    videoLink: r.video_link ?? null,
    timezoneLabel: r.timezone_label ?? null,
    leagueName,
    settings: {
      playersOnField,
      periodCount: parsedRules?.periodCount ?? r.default_reg_periods ?? 2,
      periodDuration: parsedRules?.periodDuration ?? r.period_duration ?? 2400,
      hasOvertime: parsedRules?.hasOvertime ?? Boolean(r.ot_if_tied),
      overtimePeriods: parsedRules?.overtimePeriods ?? 2,
      overtimeDuration: parsedRules?.overtimeDuration ?? r.ot_duration ?? 600,
      goldenGoal: Boolean(parsedRules?.goldenGoal),
      tiebreakerMode: parsedRules?.tiebreakerMode ?? (r.ot_if_tied ? "overtime_then_pk" : r.so_if_tied ? "pk_only" : "none"),
      hasShootout: parsedRules?.hasShootout ?? Boolean(r.so_if_tied),
      clockDirection: parsedRules?.clockDirection ?? "up",
      reentryRule: parsedRules?.reentryRule ?? "unlimited",
      maxTotalSubsPerTeam: parsedRules?.maxTotalSubsPerTeam,
      maxSubWindowsPerGame: parsedRules?.maxSubWindowsPerGame,
      maxSubWindowsPerHalf: parsedRules?.maxSubWindowsPerHalf,
      autoStopClockOnMajorEvent: parsedRules?.autoStopClockOnMajorEvent ?? (
        Boolean(leagueName?.toLowerCase().match(/nfhs|high school|highschool|varsity|\bjv\b/))
      ),
      clockRuleProfile: parsedRules?.clockRuleProfile ?? (
        leagueName?.toLowerCase().match(/nfhs|high school|highschool|varsity|\bjv\b/) ? "NFHS" : "USSF"
      ),
      mercyRuleGoalDiff: parsedRules?.mercyRuleGoalDiff ?? 5,
      mercyRuleRunningClock: parsedRules?.mercyRuleRunningClock ?? false,
    },
  };
}

function getPlayersOnFieldFromNodeName(nodeName?: string): number {
  if (!nodeName) return 11;
  const name = nodeName.toLowerCase();
  if (
    name.includes("u9") ||
    name.includes("u10") ||
    name.includes("7v7") ||
    name.includes("7 v 7")
  ) {
    return 7;
  }
  if (
    name.includes("u11") ||
    name.includes("u12") ||
    name.includes("9v9") ||
    name.includes("9 v 9")
  ) {
    return 9;
  }
  return 11;
}

// ─── Player Season Stats ──────────────────────────────────────────────────────

export async function getPlayerStatsByTeamSeason(
  teamSeasonId: number,
): Promise<PlayerSeasonStats[]> {
  const roster = await prisma.player_teams.findMany({
    where: {
      team_season_id: teamSeasonId,
      status: "rostered",
      is_active: true,
    },
    include: {
      people: true,
      team_seasons: {
        include: { teams: true },
      },
    },
  });

  return getStatsForRoster(roster, teamSeasonId);
}

export async function getPlayerStatsByPerson(
  personId: number,
): Promise<PlayerSeasonStats[]> {
  const roster = await prisma.player_teams.findMany({
    where: {
      player_id: personId,
      status: "rostered",
    },
    include: {
      people: true,
      team_seasons: {
        include: { teams: true },
      },
    },
  });

  const statsList: PlayerSeasonStats[] = [];
  for (const r of roster) {
    const playerStats = await getStatsForRoster([r], r.team_season_id);
    if (playerStats.length > 0) {
      statsList.push(playerStats[0]);
    }
  }

  return statsList;
}

/**
 * Helper to calculate actual minutes played and on-field intervals for a player in a game.
 * Unplayed/scheduled/postponed/cancelled games return isPlayedGame: false.
 */
function calculatePlayerGameMinutes(pg: any): {
  isPlayedGame: boolean;
  minutesPlayed: number;
  intervals: { start: number; end: number }[];
} {
  const game = pg.games;
  if (!game) {
    return { isPlayedGame: false, minutesPlayed: 0, intervals: [] };
  }

  const status = game.status;
  // Unplayed/scheduled/cancelled/postponed games MUST NOT contribute to player statistics
  if (status === "scheduled" || status === "cancelled" || status === "postponed") {
    return { isPlayedGame: false, minutesPlayed: 0, intervals: [] };
  }

  const statusInPg = pg.game_status;
  const isStarted = pg.started || statusInPg === "starter" || statusInPg === "goalkeeper";

  // Fast path: if frozen playing_time_seconds is recorded on player_games
  if (pg.playing_time_seconds !== null && pg.playing_time_seconds !== undefined) {
    const minutes = Math.round(Number(pg.playing_time_seconds) / 60);
    const isPlayed = isStarted || statusInPg === "dressed" || minutes > 0;
    // If plus_minus is also frozen on pg, skip sub timeline simulation completely
    if (pg.plus_minus !== null && pg.plus_minus !== undefined) {
      return { isPlayedGame: isPlayed, minutesPlayed: minutes, intervals: [] };
    }
  }

  const allSubs = game.game_subs || [];
  const subsIn = allSubs.filter((s: any) => s.in_player_id === pg.id || s.in_player_id === pg.player_id);
  const subsOut = allSubs.filter((s: any) => s.out_player_id === pg.id || s.out_player_id === pg.player_id);

  const periodData = (game.game_periods || []).slice().sort((a: any, b: any) => a.period_number - b.period_number);
  const p1Start = periodData[0]?.start_time ? Number(periodData[0].start_time) : null;
  const periodIntervals: { start: number; end: number }[] = [];
  const periodOffsets = new Map<number, number>();
  const regSecs = game.period_duration || 2400;

  if (p1Start && periodData.length > 0) {
    periodData.forEach((p: any, idx: number) => {
      const pStartMs = p.start_time ? Number(p.start_time) : null;
      const pEndMs = p.end_time ? Number(p.end_time) : null;
      if (pStartMs) {
        const startSec = Math.max(0, Math.floor((pStartMs - p1Start) / 1000));
        let endSec = startSec + regSecs;
        if (pEndMs) {
          endSec = Math.max(startSec, Math.floor((pEndMs - p1Start) / 1000));
        }
        periodIntervals.push({ start: startSec, end: endSec });
        periodOffsets.set(p.period_number || idx + 1, startSec);
      } else {
        const startSec = idx * regSecs;
        periodIntervals.push({ start: startSec, end: startSec + regSecs });
        periodOffsets.set(p.period_number || idx + 1, startSec);
      }
    });
  } else {
    const totalReg = regSecs * (game.default_reg_periods || 2);
    periodIntervals.push({ start: 0, end: totalReg });
    periodOffsets.set(1, 0);
    periodOffsets.set(2, regSecs);
  }

  const majorEvents = (game.game_events_major || []).slice().sort((a: any, b: any) => {
    if (a.period !== b.period) return a.period - b.period;
    return Number(a.game_time || 0) - Number(b.game_time || 0);
  });

  const stoppageIntervals: { startTime: number; endTime: number | null }[] = [];
  majorEvents.forEach((e: any, idx: number) => {
    if (e.clock_should_run === false || e.clock_should_run === 0) {
      if (e.event_type === "card" && (!e.game_events_discipline || e.game_events_discipline.length === 0)) {
        return;
      }
      if (e.event_type === "goal" && (!e.game_events_goals || e.game_events_goals.length === 0)) {
        return;
      }
      const pOffset = periodOffsets.get(Number(e.period || 1)) || 0;
      const startCumSecs = pOffset + Number(e.game_time || 0);
      let endCumSecs: number | null = null;
      if (e.end_time !== null && e.end_time !== undefined) {
        endCumSecs = pOffset + Number(e.end_time);
      } else {
        const nextEvent = majorEvents.slice(idx + 1).find((ne: any) => ne.period === e.period);
        if (nextEvent) {
          endCumSecs = pOffset + Number(nextEvent.game_time || 0);
        } else {
          const pIdx = Number(e.period || 1) - 1;
          const pEnd = periodIntervals[pIdx] ? periodIntervals[pIdx].end : null;
          endCumSecs = pEnd;
        }
      }
      stoppageIntervals.push({ startTime: startCumSecs, endTime: endCumSecs });
    }
  });

  const activeSeconds = calculateActivePlayerTimeOnField(
    isStarted,
    subsIn,
    subsOut,
    periodIntervals,
    stoppageIntervals,
    0
  );

  const shiftIntervals = getPlayerOnFieldIntervals(
    isStarted,
    subsIn,
    subsOut,
    periodIntervals,
    0
  );

  const minutesPlayed =
    pg.playing_time_seconds !== null && pg.playing_time_seconds !== undefined
      ? Math.round(Number(pg.playing_time_seconds) / 60)
      : Math.round(activeSeconds / 60);
  return { isPlayedGame: true, minutesPlayed, intervals: shiftIntervals };
}

async function getStatsForRoster(
  roster: any[],
  teamSeasonId: number,
): Promise<PlayerSeasonStats[]> {
  if (roster.length === 0) return [];
  const personIds = roster.map((r) => r.player_id);

  const playerGames = await prisma.player_games.findMany({
    where: {
      player_id: { in: personIds },
      team_season_id: teamSeasonId,
    },
    include: {
      people: true,
      team_seasons: { include: { teams: true } },
      game_events_discipline: true,
      game_events_player_actions: true,
      game_events_goals_game_events_goals_scorer_player_game_idToplayer_games: true,
      game_events_goals_game_events_goals_assist_player_game_idToplayer_games: true,
      games: {
        include: {
          game_subs: true,
          game_periods: true,
          game_events_major: { include: { game_events_goals: true } },
        },
      },
    },
  });

  const pgMap = new Map<number, any[]>();
  playerGames.forEach((pg) => {
    if (!pgMap.has(pg.player_id)) {
      pgMap.set(pg.player_id, []);
    }
    pgMap.get(pg.player_id)!.push(pg);
  });

  return roster
    .map((r) => {
      const pgs = pgMap.get(r.player_id) || [];

      let goals = 0;
      let assists = 0;
      let yellowCards = 0;
      let redCards = 0;
      let gamesPlayed = 0;
      let gamesStarted = 0;
      let minutesPlayed = 0;
      let plusMinus = 0;
      let shots = 0;
      let shotsOnTarget = 0;
      let saves = 0;
      let cleanSheets = 0;
      let penaltyGoals = 0;

      pgs.forEach((pg) => {
        const { isPlayedGame, minutesPlayed: gameMins, intervals } = calculatePlayerGameMinutes(pg);
        if (!isPlayedGame) return;

        const status = pg.game_status;
        const isStarted = pg.started || status === "starter" || status === "goalkeeper";
        if (status === "starter" || status === "goalkeeper" || status === "dressed" || gameMins > 0) {
          gamesPlayed++;
        }
        if (isStarted) {
          gamesStarted++;
        }

        minutesPlayed += gameMins;

        const scorerGoals =
          pg.game_events_goals_game_events_goals_scorer_player_game_idToplayer_games || [];
        scorerGoals.forEach((goal: any) => {
          if (!goal.is_own_goal) {
            goals++;
            if (goal.goal_types && goal.goal_types.toLowerCase().includes("penalty")) {
              penaltyGoals++;
            }
          }
        });

        const assistGoals =
          pg.game_events_goals_game_events_goals_assist_player_game_idToplayer_games || [];
        assists += assistGoals.length;

        pg.game_events_discipline?.forEach((card: any) => {
          if (card.card_type === "yellow") yellowCards++;
          else if (card.card_type === "red") redCards++;
          else if (card.card_type === "yellow_red") {
            yellowCards++;
            redCards++;
          }
        });

        pg.game_events_player_actions?.forEach((act: any) => {
          if (act.event_type === "shot") shots++;
          else if (act.event_type === "shot_on_target") {
            shots++;
            shotsOnTarget++;
          } else if (act.event_type === "save") {
            saves++;
          }
        });

        const game = pg.games;
        const isGk = status === "goalkeeper" || pg.position_id === 1;

        if (isGk && game) {
          let opposingGoals = 0;
          let hasGoalEvents = false;
          game.game_events_major?.forEach((major: any) => {
            major.game_events_goals?.forEach((goal: any) => {
              hasGoalEvents = true;
              const isOpposingGoal = goal.team_season_id !== pg.team_season_id;
              if (isOpposingGoal) {
                opposingGoals++;
              }
            });
          });
          if (!hasGoalEvents) {
            opposingGoals =
              pg.team_season_id === game.home_team_season_id
                ? (game.away_score ?? 0)
                : (game.home_score ?? 0);
          }

          if (opposingGoals === 0) {
            cleanSheets++;
          }
        }

        // Prioritize frozen plus_minus from player_games
        if (pg.plus_minus !== null && pg.plus_minus !== undefined) {
          plusMinus += Number(pg.plus_minus);
        } else if (game) {
          game.game_events_major?.forEach((major: any) => {
            major.game_events_goals?.forEach((goal: any) => {
              const goalTime = Number(major.game_time || 0);
              const wasOnField = intervals.some(
                (inv) => goalTime >= inv.start && goalTime <= inv.end
              );
              if (wasOnField) {
                if (goal.team_season_id === pg.team_season_id) {
                  plusMinus += 1;
                } else {
                  plusMinus -= 1;
                }
              }
            });
          });
        }
      });

      const person = r.people;
      return {
        id: r.id,
        playerId: r.player_id,
        firstName: person.first_name,
        lastName: person.last_name,
        teamSeasonId: teamSeasonId,
        teamName: formatTeamName(
          { team_name: r.team_seasons?.teams?.team_name, club: r.team_seasons?.teams?.clubs },
          "short"
        ),
        goals,
        assists,
        points: goals * 2 + assists,
        plusMinus,
        yellowCards,
        redCards,
        gamesPlayed,
        gamesStarted,
        minutesPlayed,
        shots,
        shotsOnTarget,
        saves,
        cleanSheets,
        penaltyGoals,
        statsSource: "calculated" as const,
        notes: null,
      };
    })
    .sort((a, b) => b.goals - a.goals || a.lastName.localeCompare(b.lastName));
}

export async function getComprehensivePlayerStats(
  options: StatsFilterOptions = {},
): Promise<PlayerSeasonStats[]> {
  const { seasonId, leagueId, leagueNodeSeasonId, teamSeasonId, clubId, scope } = options;

  const playerGameWhere: any = {};

  if (teamSeasonId) {
    if (scope === "career") {
      // In career scope, resolve the underlying team_id across all seasons (not just this single season's teamSeasonId)
      const targetTs = await prisma.team_seasons.findUnique({
        where: { id: teamSeasonId },
        select: { team_id: true },
      });
      if (targetTs) {
        playerGameWhere.team_seasons = {
          ...playerGameWhere.team_seasons,
          team_id: targetTs.team_id,
        };
      } else {
        playerGameWhere.team_season_id = teamSeasonId;
      }
    } else {
      playerGameWhere.team_season_id = teamSeasonId;
    }
  }
  if (seasonId && scope !== "career") {
    playerGameWhere.team_seasons = {
      ...playerGameWhere.team_seasons,
      season_id: seasonId,
    };
  }
  if (clubId) {
    playerGameWhere.team_seasons = {
      ...playerGameWhere.team_seasons,
      teams: { club_id: clubId },
    };
  }

  if (leagueId || leagueNodeSeasonId) {
    let targetLnsIds: number[] = [];
    let targetLeagueNodeIds: number[] = [];

    if (leagueNodeSeasonId) {
      targetLnsIds.push(leagueNodeSeasonId);

      const currentLns = await prisma.league_node_seasons.findUnique({
        where: { id: leagueNodeSeasonId },
        include: {
          league_nodes: {
            include: {
              leagues: true,
            },
          },
        },
      });

      if (currentLns) {
        if (currentLns.league_node_id) {
          targetLeagueNodeIds.push(currentLns.league_node_id);
        }

        // Expand to all related node seasons (children, siblings, parent in this competition/tournament)
        const relatedNodeSeasons = await prisma.league_node_seasons.findMany({
          where: {
            OR: [
              { league_nodes: { league_id: currentLns.league_nodes.league_id } },
              { league_nodes: { parent_id: currentLns.league_node_id } },
              currentLns.league_nodes.parent_id
                ? { league_nodes: { id: currentLns.league_nodes.parent_id } }
                : {},
            ],
          },
          select: { id: true, league_node_id: true },
        });

        relatedNodeSeasons.forEach((r) => {
          targetLnsIds.push(r.id);
          if (r.league_node_id) targetLeagueNodeIds.push(r.league_node_id);
        });
      }
    } else if (leagueId) {
      const lnsList = await prisma.league_node_seasons.findMany({
        where: {
          league_nodes: {
            league_id: leagueId,
          },
        },
        select: { id: true, league_node_id: true },
      });
      targetLnsIds = lnsList.map((lns) => lns.id);
      targetLeagueNodeIds = lnsList.map((lns) => lns.league_node_id);
    }

    targetLnsIds = Array.from(new Set(targetLnsIds));
    targetLeagueNodeIds = Array.from(new Set(targetLeagueNodeIds));

    const matchConditions: any[] = [];
    if (targetLnsIds.length > 0) {
      matchConditions.push({
        game_league_nodes: {
          some: {
            OR: [
              { league_node_id: { in: targetLnsIds } },
              { league_node_seasons: { id: { in: targetLnsIds } } },
            ],
          },
        },
      });
    }
    if (targetLeagueNodeIds.length > 0) {
      matchConditions.push({
        game_league_nodes: {
          some: { league_node_id: { in: targetLeagueNodeIds } },
        },
      });
      matchConditions.push({
        game_standings_inclusions: {
          some: { league_node_id: { in: targetLeagueNodeIds } },
        },
      });
    }

    if (matchConditions.length > 0) {
      playerGameWhere.games = {
        OR: matchConditions,
      };
    } else {
      // Specified league has no node seasons / linked games in database
      return [];
    }
  }

  const playerGames = await prisma.player_games.findMany({
    where: playerGameWhere,
    include: {
      people: true,
      team_seasons: {
        include: {
          teams: {
            include: { clubs: true },
          },
        },
      },
      game_events_discipline: true,
      game_events_player_actions: true,
      game_events_goals_game_events_goals_scorer_player_game_idToplayer_games: true,
      game_events_goals_game_events_goals_assist_player_game_idToplayer_games: true,
      games: {
        include: {
          game_subs: true,
          game_periods: true,
          game_events_major: {
            include: {
              game_events_goals: true,
            },
          },
        },
      },
    },
  });

  const mapKey = (pg: any) =>
    scope === "career" ? `p_${pg.player_id}` : `p_${pg.player_id}_ts_${pg.team_season_id}`;

  const aggregatedMap = new Map<string, PlayerSeasonStats>();

  playerGames.forEach((pg: any) => {
    if (!pg.people || isPlaceholderTeamName(pg.team_seasons?.teams?.team_name)) return;

    const { isPlayedGame, minutesPlayed: gameMins, intervals } = calculatePlayerGameMinutes(pg);
    if (!isPlayedGame) return;

    const key = mapKey(pg);
    if (!aggregatedMap.has(key)) {
      aggregatedMap.set(key, {
        id: pg.id,
        playerId: pg.player_id,
        firstName: pg.people.first_name,
        lastName: pg.people.last_name,
        teamSeasonId: pg.team_season_id,
        teamName: formatTeamName(
          { team_name: pg.team_seasons?.teams?.team_name, club: pg.team_seasons?.teams?.clubs },
          "short"
        ),
        goals: 0,
        assists: 0,
        points: 0,
        plusMinus: 0,
        yellowCards: 0,
        redCards: 0,
        gamesPlayed: 0,
        gamesStarted: 0,
        minutesPlayed: 0,
        shots: 0,
        shotsOnTarget: 0,
        saves: 0,
        cleanSheets: 0,
        penaltyGoals: 0,
        statsSource: "calculated" as const,
        notes: null,
      });
    }

    const rec = aggregatedMap.get(key)!;

    const status = pg.game_status;
    const isStarted = pg.started || status === "starter" || status === "goalkeeper";

    if (status === "starter" || status === "goalkeeper" || status === "dressed" || gameMins > 0) {
      rec.gamesPlayed++;
    }
    if (isStarted) {
      rec.gamesStarted++;
    }

    rec.minutesPlayed += gameMins;

    const scorerGoals =
      pg.game_events_goals_game_events_goals_scorer_player_game_idToplayer_games || [];
    scorerGoals.forEach((goal: any) => {
      if (!goal.is_own_goal) {
        rec.goals++;
        if (goal.goal_types && goal.goal_types.toLowerCase().includes("penalty")) {
          rec.penaltyGoals++;
        }
      }
    });

    const assistGoals =
      pg.game_events_goals_game_events_goals_assist_player_game_idToplayer_games || [];
    rec.assists += assistGoals.length;

    pg.game_events_discipline?.forEach((card: any) => {
      if (card.card_type === "yellow") rec.yellowCards++;
      else if (card.card_type === "red") rec.redCards++;
      else if (card.card_type === "yellow_red") {
        rec.yellowCards++;
        rec.redCards++;
      }
    });

    pg.game_events_player_actions?.forEach((act: any) => {
      if (act.event_type === "shot") rec.shots++;
      else if (act.event_type === "shot_on_target") {
        rec.shots++;
        rec.shotsOnTarget++;
      } else if (act.event_type === "save") {
        rec.saves++;
      }
    });

    const game = pg.games;
    const isGk = status === "goalkeeper" || pg.position_id === 1;

    if (isGk && game) {
      let opposingGoals = 0;
      let hasGoalEvents = false;
      game.game_events_major?.forEach((major: any) => {
        major.game_events_goals?.forEach((goal: any) => {
          hasGoalEvents = true;
          const isOpposingGoal = goal.team_season_id !== pg.team_season_id;
          if (isOpposingGoal) {
            opposingGoals++;
          }
        });
      });
      if (!hasGoalEvents) {
        opposingGoals =
          pg.team_season_id === game.home_team_season_id
            ? (game.away_score ?? 0)
            : (game.home_score ?? 0);
      }

      if (opposingGoals === 0) {
        rec.cleanSheets++;
      }
    }

    // Prioritize frozen plus_minus from player_games
    if (pg.plus_minus !== null && pg.plus_minus !== undefined) {
      rec.plusMinus += Number(pg.plus_minus);
    } else if (game) {
      game.game_events_major?.forEach((major: any) => {
        major.game_events_goals?.forEach((goal: any) => {
          const goalTime = Number(major.game_time || 0);
          const wasOnField = intervals.some(
            (inv) => goalTime >= inv.start && goalTime <= inv.end
          );
          if (wasOnField) {
            if (goal.team_season_id === pg.team_season_id) {
              rec.plusMinus += 1;
            } else {
              rec.plusMinus -= 1;
            }
          }
        });
      });
    }
  });

  const result = Array.from(aggregatedMap.values()).map((r) => ({
    ...r,
    points: r.goals * 2 + r.assists,
  }));

  result.sort(
    (a, b) =>
      b.goals - a.goals ||
      b.assists - a.assists ||
      b.plusMinus - a.plusMinus ||
      a.lastName.localeCompare(b.lastName)
  );

  return result;
}

export async function getComprehensiveTeamStats(
  options: StatsFilterOptions = {},
): Promise<ComprehensiveTeamStats[]> {
  const { seasonId, leagueId, leagueNodeSeasonId, teamSeasonId, clubId, scope } = options;

  let records: TeamSeasonRecord[] = [];

  let targetLnsId = leagueNodeSeasonId;
  if (!targetLnsId && leagueId) {
    const firstLns = await prisma.league_node_seasons.findFirst({
      where: {
        league_nodes: {
          league_id: leagueId,
        },
        ...(seasonId && scope !== "career" ? { season_id: seasonId } : {}),
      },
      select: { id: true },
    });
    if (firstLns) {
      targetLnsId = firstLns.id;
    } else {
      return [];
    }
  }

  let effectiveTeamSeasonId = teamSeasonId;
  let targetTeamId: number | undefined;

  if (teamSeasonId && scope === "career") {
    const ts = await prisma.team_seasons.findUnique({
      where: { id: teamSeasonId },
      select: { team_id: true },
    });
    if (ts) {
      targetTeamId = ts.team_id;
      effectiveTeamSeasonId = undefined;
    }
  }

  if (targetLnsId) {
    records = await getTeamSeasonRecords(targetLnsId, effectiveTeamSeasonId);
  } else {
    records = await getTeamSeasonRecords(undefined, effectiveTeamSeasonId);
  }

  // Filter by seasonId (when scope !== "career"), clubId, or targetTeamId (when scope === "career")
  if ((seasonId && scope !== "career") || clubId || targetTeamId) {
    const matchingTs = await prisma.team_seasons.findMany({
      where: {
        ...(seasonId && scope !== "career" ? { season_id: seasonId } : {}),
        ...(targetTeamId ? { team_id: targetTeamId } : {}),
        ...(clubId ? { teams: { club_id: clubId } } : {}),
      },
      select: { id: true, team_id: true },
    });
    const allowedTsIds = new Set(matchingTs.map((t) => t.id));
    records = records.filter((r) => allowedTsIds.has(r.teamSeasonId));
  }

  if (scope === "career") {
    // Aggregate across all seasons by teamName + clubName so career team stats show all-time totals
    const careerMap = new Map<string, TeamSeasonRecord>();
    for (const r of records) {
      const key = `${r.clubName}__${r.teamName}`;
      if (!careerMap.has(key)) {
        careerMap.set(key, { ...r });
      } else {
        const agg = careerMap.get(key)!;
        agg.gamesPlayed = (agg.gamesPlayed || 0) + (r.gamesPlayed || 0);
        agg.wins = (agg.wins || 0) + (r.wins || 0);
        agg.losses = (agg.losses || 0) + (r.losses || 0);
        agg.draws = (agg.draws || 0) + (r.draws || 0);
        agg.points = (agg.points || 0) + (r.points || 0);
        agg.goalsFor = (agg.goalsFor || 0) + (r.goalsFor || 0);
        agg.goalsAgainst = (agg.goalsAgainst || 0) + (r.goalsAgainst || 0);
      }
    }
    records = Array.from(careerMap.values());
  }

  return records.map((r) => {
    const gp = r.gamesPlayed || 0;
    const gf = r.goalsFor || 0;
    const ga = r.goalsAgainst || 0;
    const pts = r.points || 0;

    return {
      teamSeasonId: r.teamSeasonId,
      teamName: r.teamName,
      clubName: r.clubName,
      gamesPlayed: gp,
      wins: r.wins || 0,
      losses: r.losses || 0,
      draws: r.draws || 0,
      points: pts,
      goalsFor: gf,
      goalsAgainst: ga,
      goalDifferential: gf - ga,
      pointsPerMatch: gp > 0 ? Number((pts / gp).toFixed(2)) : 0,
      goalsForPerGame: gp > 0 ? Number((gf / gp).toFixed(2)) : 0,
      goalsAgainstPerGame: gp > 0 ? Number((ga / gp).toFixed(2)) : 0,
      cleanSheets: 0,
      yellowCards: 0,
      redCards: 0,
    };
  });
}

// ─── Team Season Records (standings) ─────────────────────────────────────────

export function isPlaceholderTeamName(name?: string | null): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  return (
    /^Group\s+[A-Z0-9]\s*#/i.test(trimmed) ||
    /^Winner/i.test(trimmed) ||
    /^Runner-?Up/i.test(trimmed) ||
    /^TBD/i.test(trimmed) ||
    /Placeholder/i.test(trimmed)
  );
}

export async function getTeamSeasonRecords(
  leagueNodeSeasonId?: number,
  teamSeasonId?: number,
): Promise<TeamSeasonRecord[]> {
  let enrolledTeamSeasonIds: number[] = [];
  const enrolledTeamSeasonsMap = new Map<number, any>();

  let targetNodeSeasonIds: number[] = [];
  let targetNodeIds: number[] = [];
  let currentLns: any = null;
  let isParentContainer = false;
  let otherDivisionEnrolledTeamIds = new Set<number>();

  if (leagueNodeSeasonId) {
    targetNodeSeasonIds.push(leagueNodeSeasonId);

    currentLns = await prisma.league_node_seasons.findUnique({
      where: { id: leagueNodeSeasonId },
      include: { league_nodes: true },
    });

    if (currentLns) {
      if (currentLns.league_node_id) targetNodeIds.push(currentLns.league_node_id);

      // 1. If this node is a parent container with children, include child nodes for games & enrollments
      const childNodes = await prisma.league_nodes.findMany({
        where: { parent_id: currentLns.league_node_id },
      });
      if (childNodes.length > 0) {
        isParentContainer = true;
        childNodes.forEach((cn) => targetNodeIds.push(cn.id));
        const childLns = await prisma.league_node_seasons.findMany({
          where: {
            league_node_id: { in: childNodes.map((cn) => cn.id) },
            season_id: currentLns.season_id,
          },
        });
        childLns.forEach((clns) => targetNodeSeasonIds.push(clns.id));
      }

      // 2. Walk ALL ancestor nodes up to the league/conference root AND include sibling division nodes
      //    so games assigned to the conference/league root or to a sibling division (cross-division games)
      //    are all counted for teams enrolled in this division.
      if (currentLns.league_nodes?.parent_id) {
        const siblingNodes = await prisma.league_nodes.findMany({
          where: { parent_id: currentLns.league_nodes.parent_id },
        });
        if (siblingNodes.length > 0) {
          siblingNodes.forEach((sn) => targetNodeIds.push(sn.id));
          const siblingLns = await prisma.league_node_seasons.findMany({
            where: {
              league_node_id: { in: siblingNodes.map((sn) => sn.id) },
              season_id: currentLns.season_id,
            },
          });
          siblingLns.forEach((slns) => targetNodeSeasonIds.push(slns.id));
        }

        const visitedAncestors = new Set<number>([currentLns.league_node_id]);
        let currParentId: number | null = currentLns.league_nodes.parent_id;
        while (currParentId && !visitedAncestors.has(currParentId)) {
          visitedAncestors.add(currParentId);
          targetNodeIds.push(currParentId);

          const [ancestorLns, ancestorNode] = await Promise.all([
            prisma.league_node_seasons.findFirst({
              where: {
                league_node_id: currParentId,
                season_id: currentLns.season_id,
              },
            }),
            prisma.league_nodes.findUnique({
              where: { id: currParentId },
              select: { parent_id: true },
            }),
          ]);
          if (ancestorLns) targetNodeSeasonIds.push(ancestorLns.id);
          currParentId = ancestorNode?.parent_id ?? null;
        }
      }
    }

    targetNodeSeasonIds = Array.from(new Set(targetNodeSeasonIds));
    targetNodeIds = Array.from(new Set(targetNodeIds));

    // STRICT: Only parent container nodes aggregate enrollments across children.
    // Leaf division nodes ONLY pull teams directly enrolled in that specific division!
    const enrollmentNodeSeasonIds = isParentContainer
      ? targetNodeSeasonIds
      : [leagueNodeSeasonId];

    const enrollments = await prisma.team_league_enrollments.findMany({
      where: {
        league_node_season_id: { in: enrollmentNodeSeasonIds },
        is_active: true,
      },
      include: {
        team_seasons: {
          include: { teams: { include: { clubs: true } } },
        },
      },
    });
    enrolledTeamSeasonIds = enrollments.map((e) => e.team_season_id);
    enrollments.forEach((e) => {
      enrolledTeamSeasonsMap.set(e.team_season_id, e.team_seasons);
    });

    // Track teams explicitly enrolled in OTHER divisions of the same league & season
    // so sibling division teams (e.g. North) are never pulled into South,
    // while un-enrolled league opponents (e.g. in U14) can still appear when games are directly tagged to the division.
    if (!isParentContainer && currentLns?.league_nodes?.league_id && currentLns?.season_id) {
      const otherEnrollments = await prisma.team_league_enrollments.findMany({
        where: {
          is_active: true,
          league_node_season_id: { not: leagueNodeSeasonId },
          league_node_seasons: {
            season_id: currentLns.season_id,
            league_nodes: {
              league_id: currentLns.league_nodes.league_id,
            },
          },
        },
        select: { team_season_id: true },
      });
      otherDivisionEnrolledTeamIds = new Set(otherEnrollments.map((e) => e.team_season_id));
    }
  }

  const andConditions: any[] = [{ status: "completed" }];

  if (targetNodeSeasonIds.length > 0 || targetNodeIds.length > 0) {
    const nodeOrConditions: any[] = [];
    if (targetNodeSeasonIds.length > 0) {
      nodeOrConditions.push({
        game_league_nodes: {
          some: { league_node_id: { in: targetNodeSeasonIds } },
        },
      });
    }
    if (targetNodeIds.length > 0) {
      nodeOrConditions.push({
        game_standings_inclusions: {
          some: { league_node_id: { in: targetNodeIds }, counts_for_standings: true },
        },
      });
    }
    andConditions.push({ OR: nodeOrConditions });
  }

  if (teamSeasonId) {
    andConditions.push({
      OR: [
        { home_team_season_id: teamSeasonId },
        { away_team_season_id: teamSeasonId },
      ],
    });
  }

  const whereClause: any = {
    AND: andConditions,
  };

  const gamesData = await prisma.games.findMany({
    where: whereClause,
    include: {
      game_events_major: {
        include: {
          game_events_goals: true,
        },
      },
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
      game_league_nodes: true,
      game_standings_inclusions: true,
    },
  });

  const recordsMap = new Map<
    string,
    {
      teamSeasonId: number;
      teamName: string;
      clubName: string;
      leagueNodeSeasonId: number | null;
      wins: number;
      losses: number;
      draws: number;
      goalsFor: number;
      goalsAgainst: number;
      gamesPlayed: number;
      points: number;
    }
  >();

  // Initialize with enrolled teams (excluding placeholder teams)
  if (leagueNodeSeasonId) {
    enrolledTeamSeasonsMap.forEach((ts, tsId) => {
      if (isPlaceholderTeamName(ts?.teams?.team_name)) return;
      const key = `${tsId}_${leagueNodeSeasonId}`;
      recordsMap.set(key, {
        teamSeasonId: tsId,
        teamName: formatTeamName({ team_name: ts.teams.team_name, club: ts.teams.clubs }, "short"),
        clubName: ts.teams.clubs.name,
        leagueNodeSeasonId: leagueNodeSeasonId,
        wins: 0,
        losses: 0,
        draws: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        gamesPlayed: 0,
        points: 0,
      });
    });
  }

  const getOrCreateRecord = (
    tsId: number,
    lnId: number,
    teamSeasonObj: any,
  ) => {
    const team = teamSeasonObj?.teams;
    if (isPlaceholderTeamName(team?.team_name)) return null;

    const key = `${tsId}_${lnId}`;
    if (!recordsMap.has(key)) {
      recordsMap.set(key, {
        teamSeasonId: tsId,
        teamName: formatTeamName({ team_name: team?.team_name, club: team?.clubs }, "short"),
        clubName: team?.clubs?.name ?? "",
        leagueNodeSeasonId: lnId,
        wins: 0,
        losses: 0,
        draws: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        gamesPlayed: 0,
        points: 0,
      });
    }
    return recordsMap.get(key)!;
  };

  const eligibleGameIds = new Set<number>();

  gamesData.forEach((g: any) => {
    let homeScore = g.home_score ?? 0;
    let awayScore = g.away_score ?? 0;
    if (g.game_events_major && g.game_events_major.length > 0) {
      let eventHomeGoals = 0;
      let eventAwayGoals = 0;
      let hasGoalEvents = false;
      g.game_events_major.forEach((major: any) => {
        if (major.event_type === "goal" || (major.game_events_goals && major.game_events_goals.length > 0)) {
          major.game_events_goals?.forEach((goal: any) => {
            hasGoalEvents = true;
            const isHomeScorer = goal.team_season_id === g.home_team_season_id;
            if (goal.team_season_id === g.home_team_season_id) {
              eventHomeGoals++;
            } else {
              eventAwayGoals++;
            }
          });
        }
      });
      if (hasGoalEvents) {
        homeScore = eventHomeGoals;
        awayScore = eventAwayGoals;
      } else {
        const manualScoreEvent = g.game_events_major.find(
          (m: any) => m.event_type === "manual_score" && m.details,
        );
        if (manualScoreEvent?.details) {
          try {
            const parsed =
              typeof manualScoreEvent.details === "string"
                ? JSON.parse(manualScoreEvent.details)
                : manualScoreEvent.details;
            if (typeof parsed?.home_score === "number") homeScore = parsed.home_score;
            if (typeof parsed?.away_score === "number") awayScore = parsed.away_score;
          } catch {}
        }
      }
    }

    const nodes = g.game_league_nodes.map((n: any) => n.league_node_id);
    const targetNodes = leagueNodeSeasonId
      ? [leagueNodeSeasonId]
      : teamSeasonId
        ? [null]
        : nodes.length > 0
          ? nodes
          : [0];

    targetNodes.forEach((lnId: number | null) => {
      const targetLnId = leagueNodeSeasonId || lnId;

      // Check game_standings_inclusions for target node if applicable
      if (targetLnId && g.game_standings_inclusions?.length > 0) {
        const inclusion = g.game_standings_inclusions.find(
          (inc: any) => inc.league_node_id === targetLnId,
        );
        if (inclusion && inclusion.counts_for_standings === false) {
          return;
        }
      }

      const isTaggedToExactDivision = leagueNodeSeasonId
        ? Boolean(
            g.game_league_nodes?.some((n: any) => n.league_node_id === leagueNodeSeasonId) ||
            (currentLns?.league_node_id &&
              g.game_standings_inclusions?.some(
                (inc: any) => inc.league_node_id === currentLns.league_node_id && inc.counts_for_standings !== false,
              )),
          )
        : false;

      if (leagueNodeSeasonId) {
        const isDirectlyTagged =
          g.game_league_nodes?.some((n: any) => targetNodeSeasonIds.includes(n.league_node_id)) ||
          g.game_standings_inclusions?.some((inc: any) => targetNodeIds.includes(inc.league_node_id) && inc.counts_for_standings !== false);

        if (!isDirectlyTagged) {
          // If not tagged to this division/conference hierarchy, only count if BOTH teams are enrolled in this division
          if (enrolledTeamSeasonIds.length > 0) {
            const homeEnrolled = enrolledTeamSeasonsMap.has(g.home_team_season_id);
            const awayEnrolled = enrolledTeamSeasonsMap.has(g.away_team_season_id);
            if (!homeEnrolled || !awayEnrolled) {
              return;
            }
          } else {
            return;
          }
        }
      }

      const homeEnrolled = leagueNodeSeasonId ? enrolledTeamSeasonsMap.has(g.home_team_season_id) : true;
      const awayEnrolled = leagueNodeSeasonId ? enrolledTeamSeasonsMap.has(g.away_team_season_id) : true;

      const homeEligible =
        !leagueNodeSeasonId ||
        homeEnrolled ||
        ((isTaggedToExactDivision || awayEnrolled) && !otherDivisionEnrolledTeamIds.has(g.home_team_season_id));
      const awayEligible =
        !leagueNodeSeasonId ||
        awayEnrolled ||
        ((isTaggedToExactDivision || homeEnrolled) && !otherDivisionEnrolledTeamIds.has(g.away_team_season_id));

      const homeRec =
        (!teamSeasonId || g.home_team_season_id === teamSeasonId) &&
        homeEligible
          ? getOrCreateRecord(
              g.home_team_season_id,
              Number(targetLnId ?? leagueNodeSeasonId ?? 0),
              g.team_seasons_games_home_team_season_idToteam_seasons,
            )
          : null;
      const awayRec =
        (!teamSeasonId || g.away_team_season_id === teamSeasonId) &&
        awayEligible
          ? getOrCreateRecord(
              g.away_team_season_id,
              Number(targetLnId ?? leagueNodeSeasonId ?? 0),
              g.team_seasons_games_away_team_season_idToteam_seasons,
            )
          : null;

      if (homeRec || awayRec) {
        eligibleGameIds.add(g.id);
      }

      if (homeRec) {
        homeRec.gamesPlayed++;
        homeRec.goalsFor += homeScore;
        homeRec.goalsAgainst += awayScore;

        if (homeScore > awayScore) {
          homeRec.wins++;
          homeRec.points += 3;
        } else if (homeScore < awayScore) {
          homeRec.losses++;
        } else {
          homeRec.draws++;
          homeRec.points += 1;
        }
      }

      if (awayRec) {
        awayRec.gamesPlayed++;
        awayRec.goalsFor += awayScore;
        awayRec.goalsAgainst += homeScore;

        if (homeScore < awayScore) {
          awayRec.wins++;
          awayRec.points += 3;
        } else if (homeScore > awayScore) {
          awayRec.losses++;
        } else {
          awayRec.draws++;
          awayRec.points += 1;
        }
      }
    });
  });

  if (teamSeasonId && recordsMap.size === 0) {
    const teamSeason = await prisma.team_seasons.findUnique({
      where: { id: teamSeasonId },
      include: { teams: { include: { clubs: true } } },
    });
    if (teamSeason && !isPlaceholderTeamName(teamSeason.teams.team_name)) {
      const team = teamSeason.teams;
      return [
        {
          id: teamSeasonId,
          teamSeasonId: teamSeasonId,
          teamName: formatTeamName({ team_name: team.team_name, club: team.clubs }, "short"),
          clubName: team.clubs.name,
          leagueNodeSeasonId: null,
          wins: 0,
          losses: 0,
          draws: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          gamesPlayed: 0,
          points: 0,
          recordSource: "calculated" as const,
        },
      ];
    }
  }

  // Resolve ruleset for this division node or league
  const ruleset = await resolveStandingsRuleset(
    currentLns?.league_node_id,
    currentLns?.league_nodes?.league_id,
  );

  const engineTeams: StandingsTeamInput[] = Array.from(recordsMap.values())
    .filter((r) => !isPlaceholderTeamName(r.teamName))
    .map((r) => ({
      teamId: r.teamSeasonId,
      teamName: r.teamName,
      clubName: r.clubName,
      divisionId: leagueNodeSeasonId || null,
    }));

  const engineGames: StandingsGameInput[] = gamesData
    .filter((g: any) => eligibleGameIds.has(g.id))
    .map((g: any) => {
    let homeScore = g.home_score ?? 0;
    let awayScore = g.away_score ?? 0;
    if (g.game_events_major && g.game_events_major.length > 0) {
      let eventHomeGoals = 0;
      let eventAwayGoals = 0;
      let hasGoalEvents = false;
      g.game_events_major.forEach((major: any) => {
        if (major.event_type === "goal" || (major.game_events_goals && major.game_events_goals.length > 0)) {
          major.game_events_goals?.forEach((goal: any) => {
            hasGoalEvents = true;
            if (goal.team_season_id === g.home_team_season_id) {
              eventHomeGoals++;
            } else {
              eventAwayGoals++;
            }
          });
        }
      });
      if (hasGoalEvents) {
        homeScore = eventHomeGoals;
        awayScore = eventAwayGoals;
      } else {
        const manualScoreEvent = g.game_events_major.find(
          (m: any) => m.event_type === "manual_score" && m.details,
        );
        if (manualScoreEvent?.details) {
          try {
            const parsed =
              typeof manualScoreEvent.details === "string"
                ? JSON.parse(manualScoreEvent.details)
                : manualScoreEvent.details;
            if (typeof parsed?.home_score === "number") homeScore = parsed.home_score;
            if (typeof parsed?.away_score === "number") awayScore = parsed.away_score;
          } catch {}
        }
      }
    }
    return {
      id: g.id,
      homeTeamId: g.home_team_season_id,
      awayTeamId: g.away_team_season_id,
      homeScore,
      awayScore,
      status: g.status || "completed",
      isShootout: Boolean(g.is_shootout || g.so_if_tied),
      countsForStandings: true,
      divisionId: leagueNodeSeasonId || null,
    };
  });

  const { rows } = calculateStandings(engineTeams, engineGames, ruleset);

  let result = rows.map((r) => ({
    id: r.rank,
    teamSeasonId: r.teamId,
    teamName: r.teamName,
    clubName: r.clubName,
    leagueNodeSeasonId: leagueNodeSeasonId || null,
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    goalsFor: r.goalsFor,
    goalsAgainst: r.goalsAgainst,
    gamesPlayed: r.gamesPlayed,
    points: r.points,
    recordSource: "calculated" as const,
    bonusPoints: r.bonusPoints,
    shutouts: r.shutouts,
    pointsPerGame: r.pointsPerGame,
    tiebreakerReason: r.tiebreakerReason,
    disciplinaryPoints: r.disciplinaryPoints,
  }));

  return result;
}

// ─── Locations ────────────────────────────────────────────────────────────────

export async function getAddresses(): Promise<Address[]> {
  const bodies = await prisma.addresses.findMany({
    orderBy: { city: "asc" },
  });
  return bodies.map((r) => ({
    id: r.id,
    addressLine1: r.address_line1,
    addressLine2: r.address_line2 ?? null,
    city: r.city ?? null,
    state: r.state ?? null,
    country: r.country ?? null,
    postalCode: r.postal_code ?? null,
  }));
}
export async function getLocations(): Promise<Location[]> {
  const locations = await prisma.locations.findMany({
    include: { addresses: true },
    orderBy: { name: "asc" },
  });
  return locations.map((r) => ({
    id: r.id,
    name: r.name,
    abbreviation: r.abbreviation ?? null,
    addressLine1: r.addresses?.address_line1 ?? null,
    addressLine2: r.addresses?.address_line2 ?? null,
    city: r.addresses?.city ?? null,
    state: r.addresses?.state ?? null,
    postalCode: r.addresses?.postal_code ?? null,
    country: r.addresses?.country ?? null,
  }));
}
export async function getsubLocations(): Promise<any[]> {
  const subLocations = await prisma.locations_sublocations.findMany({
    include: { locations: { include: { addresses: true } } },
    orderBy: { name: "asc" },
  });
  return subLocations.map((r) => ({
    id: r.id,
    name: r.name,
    capacity: r.capacity ?? null,
    description: r.description ?? null,
    surfaceType: r.surface_type,
    isActive: !!r.is_active,
    locationId: r.location_id,
    locationName: r.locations?.name ?? null,
    addressLine1: r.locations?.addresses?.address_line1 ?? null,
    addressLine2: r.locations?.addresses?.address_line2 ?? null,
    city: r.locations?.addresses?.city ?? null,
    state: r.locations?.addresses?.state ?? null,
    postalCode: r.locations?.addresses?.postal_code ?? null,
    country: r.locations?.addresses?.country ?? null,
  }));
}

// ─── Events ───────────────────────────────────────────────────────────────────

export async function getEvents(teamSeasonId?: number): Promise<EventRecord[]> {
  const events = await prisma.events.findMany({
    where: { team_season_id: teamSeasonId ? teamSeasonId : undefined },
    include: {
      team_seasons: {
        include: { teams: true },
      },
      event_types: true,
      locations: true,
    },
    orderBy: { start_datetime: "asc" },
  });
  return events.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description ?? null,
    startDatetime: toDateTimeString(r.start_datetime)!,
    endDatetime: toDateTimeString(r.end_datetime)!,
    isAllDay: !!r.is_all_day,
    teamSeasonId: r.team_season_id ?? null,
    teamName: r.team_seasons?.teams?.team_name ?? null,
    eventTypeId: r.event_type_id ?? null,
    eventTypeName: r.event_types?.name ?? null,
    eventCategory: (r.event_types?.category as EventCategory) ?? null,
    locationId: r.location_id ?? null,
    locationName: r.locations?.name ?? null,
    videoLink: r.video_link ?? null,
    recurrenceRule: r.recurrence_rule ?? null,
  }));
}

// ─── Admin Users & People ───────────────────────────────────────────────────

export interface AdminUser {
  id: number;
  personId: number;
  firstName: string;
  lastName: string;
  email: string | null;
  systemAdmin: boolean;
  rolesList: string;
  createdAt: string | null;
  modifiedAt: string | null;
}

export async function getUsers(): Promise<AdminUser[]> {
  const userRows = await prisma.users.findMany({
    include: {
      people: {
        include: {
          club_staff: true,
          team_staff: true,
          player_teams: true,
          player_relationships_player_relationships_related_person_idTopeople: true,
        },
      },
    },
    orderBy: {
      people: {
        last_name: "asc",
      },
    },
  });

  return userRows.map((u) => {
    const roles: string[] = [];
    if (u.system_admin) roles.push("Admin");
    if (
      u.people.club_staff.some((cs) => cs.role === "club_admin" && cs.is_active)
    ) {
      roles.push("Club Admin");
    }
    if (
      u.people.team_staff.some((ts) => ts.role === "team_admin" && ts.is_active)
    ) {
      roles.push("Team Admin");
    }
    if (
      u.people.team_staff.some(
        (ts) =>
          (ts.role === "head_coach" || ts.role === "assistant_coach") &&
          ts.is_active,
      )
    ) {
      roles.push("Coach");
    }
    if (
      u.people.player_teams.some(
        (pt) => pt.status === "rostered" && pt.is_active,
      )
    ) {
      roles.push("Player");
    }
    if (
      u.people.player_relationships_player_relationships_related_person_idTopeople.some(
        (pr) => pr.relationship === "Parent" || pr.relationship === "Guardian",
      )
    ) {
      roles.push("Parent");
    }

    return {
      id: u.id,
      personId: u.person_id,
      firstName: u.people.first_name,
      lastName: u.people.last_name,
      email: u.people.email,
      systemAdmin: u.system_admin,
      rolesList: roles.length > 0 ? roles.join(", ") : "No assigned roles",
      createdAt: toDateTimeString(u.created_at),
      modifiedAt: toDateTimeString(u.modified_at),
    };
  });
}

export interface AdminPerson {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  displayName: string;
}

export async function getPeople(): Promise<AdminPerson[]> {
  const people = await prisma.people.findMany({
    orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
  });

  return people.map((p) => ({
    id: p.id,
    firstName: p.first_name,
    lastName: p.last_name,
    email: p.email,
    displayName: `${p.first_name} ${p.last_name} (${p.email || "No Email"})`,
  }));
}

// ─── Club Staff Records ─────────────────────────────────────────────────────

export interface ClubStaffRecord {
  id: number;
  clubId: number;
  clubName: string;
  personId: number;
  personName: string;
  role: string;
  isActive: boolean;
}

export async function getClubStaffRecords(): Promise<ClubStaffRecord[]> {
  const staff = await prisma.club_staff.findMany({
    include: {
      clubs: true,
      people: true,
    },
    orderBy: [{ clubs: { name: "asc" } }, { people: { last_name: "asc" } }],
  });

  return staff.map((s) => ({
    id: s.id,
    clubId: s.club_id,
    clubName: s.clubs.name,
    personId: s.person_id,
    personName: `${s.people.first_name} ${s.people.last_name}`,
    role: s.role,
    isActive: !!s.is_active,
  }));
}

// ─── Team Staff Records ─────────────────────────────────────────────────────

export interface TeamStaffRecord {
  id: number;
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  seasonName: string;
  personId: number;
  personName: string;
  role: string;
  isActive: boolean;
}

export async function getTeamStaffRecords(): Promise<TeamStaffRecord[]> {
  const staff = await prisma.team_staff.findMany({
    include: {
      team_seasons: {
        include: {
          teams: { include: { clubs: true } },
          seasons: true,
        },
      },
      people: true,
    },
    orderBy: [
      { team_seasons: { teams: { team_name: "asc" } } },
      { people: { last_name: "asc" } },
    ],
  });

  return staff.map((s) => ({
    id: s.id,
    teamSeasonId: s.team_season_id,
    teamName: s.team_seasons.teams.team_name,
    clubName: s.team_seasons.teams.clubs.name,
    seasonName: s.team_seasons.seasons.season_name,
    personId: s.person_id,
    personName: `${s.people.first_name} ${s.people.last_name}`,
    role: s.role,
    isActive: !!s.is_active,
  }));
}

// ─── Team League Enrollments ────────────────────────────────────────────────

export interface TeamLeagueEnrollmentRecord {
  id: number;
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  clubType?: string | null;
  seasonId: number;
  seasonName: string;
  leagueId: number;
  leagueName: string;
  leagueNodeId: number;
  leagueNodeName: string;
  leagueNodeSeasonId: number;
  isActive: boolean;
}

export async function getTeamLeagueEnrollments(): Promise<
  TeamLeagueEnrollmentRecord[]
> {
  const enrollments = await prisma.team_league_enrollments.findMany({
    select: {
      id: true,
      team_season_id: true,
      league_node_season_id: true,
      is_active: true,
      team_seasons: {
        select: {
          teams: {
            select: {
              team_name: true,
              clubs: { select: { name: true, type: true } },
            },
          },
        },
      },
      league_node_seasons: {
        select: {
          season_id: true,
          league_node_id: true,
          seasons: { select: { season_name: true } },
          league_nodes: {
            select: {
              name: true,
              league_id: true,
              leagues: { select: { name: true } },
            },
          },
        },
      },
    },
    orderBy: [
      { id: "desc" },
    ],
    take: 2000,
  });

  return enrollments.map((e) => ({
    id: e.id,
    teamSeasonId: e.team_season_id,
    teamName: e.team_seasons.teams.team_name,
    clubName: e.team_seasons.teams.clubs.name,
    clubType: e.team_seasons.teams.clubs.type,
    seasonId: e.league_node_seasons.season_id,
    seasonName: e.league_node_seasons.seasons.season_name,
    leagueId: e.league_node_seasons.league_nodes.league_id,
    leagueName: e.league_node_seasons.league_nodes.leagues.name,
    leagueNodeId: e.league_node_seasons.league_node_id,
    leagueNodeName: e.league_node_seasons.league_nodes.name,
    leagueNodeSeasonId: e.league_node_season_id,
    isActive: !!e.is_active,
  }));
}

export interface TeamLeagueLink {
  leagueId: number;
  leagueName: string;
  leagueNodeId: number;
  leagueNodeName: string;
  leagueNodeSeasonId: number;
  leagueAbbreviation?: string | null;
  isTournament?: boolean;
  record?: {
    wins: number;
    losses: number;
    draws: number;
    points: number;
  } | null;
  position?: number | null;
}

export async function getLeaguesForTeamSeason(
  teamSeasonId: number,
): Promise<TeamLeagueLink[]> {
  const enrollments = await prisma.team_league_enrollments.findMany({
    where: { team_season_id: teamSeasonId, is_active: true },
    include: {
      league_node_seasons: {
        include: {
          league_nodes: {
            include: { leagues: true, other_league_nodes: true },
          },
        },
      },
    },
  });

  // Sort enrollments: prioritize terminal leaf subnodes (no children) and deeper levels
  const sortedEnrollments = [...enrollments].sort((a, b) => {
    const aIsLeaf = a.league_node_seasons.league_nodes.other_league_nodes.length === 0 ? 1 : 0;
    const bIsLeaf = b.league_node_seasons.league_nodes.other_league_nodes.length === 0 ? 1 : 0;
    if (aIsLeaf !== bIsLeaf) return bIsLeaf - aIsLeaf;
    return (b.league_node_seasons.league_nodes.level ?? 0) - (a.league_node_seasons.league_nodes.level ?? 0);
  });

  const uniqueMap = new Map<number, TeamLeagueLink>();

  sortedEnrollments.forEach((e) => {
    const leagueNode = e.league_node_seasons.league_nodes;
    const leagueId = leagueNode.league_id;
    const nodeName = leagueNode.name;
    const leagueName = leagueNode.leagues.name;

    if (!uniqueMap.has(leagueId)) {
      uniqueMap.set(leagueId, {
        leagueId,
        leagueName,
        leagueNodeId: e.league_node_seasons.league_node_id,
        leagueNodeName: nodeName,
        leagueNodeSeasonId: e.league_node_season_id,
        leagueAbbreviation:
          leagueNode.leagues.abbreviation ?? null,
        isTournament: !!leagueNode.leagues.is_tournament,
      });
    }
  });

  return Array.from(uniqueMap.values());
}

export interface GuestPlayerOption {
  personId: number;
  firstName: string;
  lastName: string;
  email: string | null;
  clubName: string;
  teamName: string;
  ageGroupName: string | null;
}

export async function getGuestPlayerOptions(filters?: {
  clubId?: number;
  ageGroupId?: number;
  teamId?: number;
  seasonId?: number;
  searchQuery?: string;
  excludeTeamSeasonId?: number;
}): Promise<GuestPlayerOption[]> {
  const whereClause: any = {
    is_active: true,
  };

  let targetSeasonId = filters?.seasonId;

  if (filters?.excludeTeamSeasonId) {
    const [existingRoster, targetTs] = await Promise.all([
      prisma.player_teams.findMany({
        where: { team_season_id: filters.excludeTeamSeasonId, is_active: true },
        select: { player_id: true },
      }),
      !targetSeasonId
        ? prisma.team_seasons.findUnique({
            where: { id: filters.excludeTeamSeasonId },
            select: { season_id: true },
          })
        : null,
    ]);

    if (targetTs?.season_id) {
      targetSeasonId = targetTs.season_id;
    }

    const excludeIds = existingRoster.map((r) => r.player_id);
    if (excludeIds.length > 0) {
      whereClause.player_id = { notIn: excludeIds };
    }
  }

  whereClause.team_seasons = {
    is_active: true,
    ...(targetSeasonId ? { season_id: targetSeasonId } : {}),
  };

  if (filters?.teamId) {
    whereClause.team_seasons.team_id = filters.teamId;
  } else if (filters?.clubId) {
    whereClause.team_seasons.teams = { club_id: filters.clubId };
  }

  if (filters?.ageGroupId) {
    whereClause.team_seasons.age_group = filters.ageGroupId;
  }

  const rostered = await prisma.player_teams.findMany({
    where: whereClause,
    include: {
      people: true,
      team_seasons: {
        include: {
          teams: { include: { clubs: true } },
          age_groups: true,
        },
      },
    },
    orderBy: [
      { people: { last_name: "asc" } },
      { people: { first_name: "asc" } },
    ],
    take: 300,
  });

  const seen = new Set<number>();
  const deduped: GuestPlayerOption[] = [];

  rostered.forEach((r) => {
    if (seen.has(r.player_id)) return;
    seen.add(r.player_id);
    deduped.push({
      personId: r.player_id,
      firstName: r.people.first_name,
      lastName: r.people.last_name,
      email: r.people.email,
      clubName: r.team_seasons.teams.clubs.name,
      teamName: r.team_seasons.teams.team_name,
      ageGroupName: r.team_seasons.age_groups?.name ?? null,
    });
  });

  if (filters?.searchQuery && filters.searchQuery.trim().length > 0) {
    const candidates = deduped.map((d) => ({
      ...d,
      id: d.personId,
      fullName: `${d.firstName} ${d.lastName}`,
    }));
    const ranked = fuzzyFilterPeople(candidates, filters.searchQuery.trim(), 0.4);
    return ranked.map((r) => ({
      personId: r.personId,
      firstName: r.firstName,
      lastName: r.lastName,
      email: r.email,
      clubName: r.clubName,
      teamName: r.teamName,
      ageGroupName: r.ageGroupName,
    }));
  }

  return deduped;
}

export interface ExistingGuestPlayer {
  playerGameId: number;
  gameId: number;
  personId: number;
  firstName: string;
  lastName: string;
  jerseyNumber: number | null;
  teamSeasonId: number;
  teamName: string;
}

export async function getExistingGuestPlayers(
  gameIds: number[],
): Promise<ExistingGuestPlayer[]> {
  if (gameIds.length === 0) return [];

  const pgRows = await prisma.player_games.findMany({
    where: {
      game_id: { in: gameIds },
      is_guest: true,
    },
    include: {
      people: {
        include: {
          player_teams: true,
        },
      },
      team_seasons: {
        include: { teams: true },
      },
    },
  });

  return pgRows.map((r) => {
    const pt = r.people.player_teams.find(
      (p) => p.team_season_id === r.team_season_id,
    );
    return {
      playerGameId: r.id,
      gameId: r.game_id,
      personId: r.player_id,
      firstName: r.people.first_name,
      lastName: r.people.last_name,
      jerseyNumber: pt?.jersey_number ?? null,
      teamSeasonId: r.team_season_id,
      teamName: r.team_seasons?.teams?.team_name ?? "",
    };
  });
}

export interface ChildPlayer {
  personId: number;
  firstName: string;
  lastName: string;
  teamSeasons: {
    teamSeasonId: number;
    teamName: string;
    clubName: string;
    seasonName: string;
  }[];
}

export async function getParentChildren(
  parentPersonId: number,
): Promise<ChildPlayer[]> {
  const rels = await prisma.player_relationships.findMany({
    where: {
      related_person_id: parentPersonId,
      relationship: { in: ["Parent", "Guardian"] },
    },
    include: {
      people_player_relationships_player_idTopeople: {
        include: {
          player_teams: {
            include: {
              team_seasons: {
                include: {
                  teams: { include: { clubs: true } },
                  seasons: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return rels.map((r) => {
    const child = r.people_player_relationships_player_idTopeople;
    return {
      personId: r.player_id,
      firstName: child.first_name,
      lastName: child.last_name,
      teamSeasons: child.player_teams.map((pt) => ({
        teamSeasonId: pt.team_season_id,
        teamName: pt.team_seasons.teams.team_name,
        clubName: pt.team_seasons.teams.clubs.name,
        seasonName: pt.team_seasons.seasons.season_name,
      })),
    };
  });
}

export async function getDashboardTeamSeasons(
  teamIds: number[],
): Promise<TeamSeason[]> {
  if (teamIds.length === 0) return [];
  const teamSeasons = await prisma.team_seasons.findMany({
    where: {
      team_id: { in: teamIds },
      is_active: true,
    },
    include: {
      teams: {
        include: { clubs: true },
      },
      seasons: true,
      age_groups: true,
    },
    orderBy: [{ seasons: { start_date: "desc" } }],
  });

  return teamSeasons.map((r) => ({
    id: r.id,
    teamId: r.team_id,
    teamName: r.teams.team_name,
    clubId: r.teams.club_id,
    clubName: r.teams.clubs.name,
    seasonId: r.season_id,
    seasonName: r.seasons.season_name,
    ageGroup: r.age_group ?? null,
    ageGroupName: r.age_groups?.name ?? null,
    isActive: !!r.is_active,
    clubType: r.teams.clubs.type,
  }));
}

export async function getPlayerTeamSeasons(
  personId: number,
): Promise<TeamSeason[]> {
  const ptRows = await prisma.player_teams.findMany({
    where: { player_id: personId, is_active: true },
    include: {
      team_seasons: {
        include: {
          teams: { include: { clubs: true } },
          seasons: true,
          age_groups: true,
        },
      },
    },
  });

  return ptRows.map((pt) => {
    const ts = pt.team_seasons;
    return {
      id: ts.id,
      teamId: ts.team_id,
      teamName: ts.teams.team_name,
      clubId: ts.teams.club_id,
      clubName: ts.teams.clubs.name,
      seasonId: ts.season_id,
      seasonName: ts.seasons.season_name,
      ageGroup: ts.age_group ?? null,
      ageGroupName: ts.age_groups?.name ?? null,
      isActive: !!ts.is_active,
      clubType: ts.teams.clubs.type,
    };
  });
}

// ─── Player Relationships & Admin Helpers ─────────────────────────────────────

export async function getPlayerRelationships() {
  const rels = await prisma.player_relationships.findMany({
    include: {
      people_player_relationships_player_idTopeople: true,
      people_player_relationships_related_person_idTopeople: true,
    },
    orderBy: { id: "desc" },
  });
  return rels.map((r) => ({
    id: r.id,
    player_id: r.player_id,
    playerName: `${r.people_player_relationships_player_idTopeople.first_name} ${r.people_player_relationships_player_idTopeople.last_name}`,
    related_person_id: r.related_person_id,
    parentName: `${r.people_player_relationships_related_person_idTopeople.first_name} ${r.people_player_relationships_related_person_idTopeople.last_name}`,
    relationship: r.relationship,
    created_at: toDateTimeString(r.created_at),
  }));
}

export async function getAllPeople() {
  const people = await prisma.people.findMany({
    orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
  });
  return people.map((p) => ({
    id: p.id,
    name: `${p.first_name} ${p.last_name}`,
    email: p.email ?? "",
  }));
}

export async function getTeamEventsAndGames(teamSeasonIds: number[]) {
  if (teamSeasonIds.length === 0) return { games: [], events: [] };

  const [gamesData, eventsData] = await Promise.all([
    prisma.games.findMany({
      where: {
        OR: [
          { home_team_season_id: { in: teamSeasonIds } },
          { away_team_season_id: { in: teamSeasonIds } },
        ],
      },
      include: {
        seasons: true,
        team_seasons_games_home_team_season_idToteam_seasons: {
          include: { teams: { include: { clubs: true } } },
        },
        team_seasons_games_away_team_season_idToteam_seasons: {
          include: { teams: { include: { clubs: true } } },
        },
        locations: true,
      },
      orderBy: [{ start_date: "asc" }, { start_time: "asc" }],
    }),
    prisma.events.findMany({
      where: {
        team_season_id: { in: teamSeasonIds },
      },
      include: {
        locations: true,
        event_types: true,
      },
      orderBy: { start_datetime: "asc" },
    }),
  ]);

  return {
    games: gamesData.map(mapGameRow),
    events: eventsData.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      startDatetime: toDateTimeString(e.start_datetime),
      endDatetime: toDateTimeString(e.end_datetime),
      isAllDay: !!e.is_all_day,
      locationName: e.locations?.name ?? null,
      eventType: e.event_types?.name ?? "Event",
      teamSeasonId: e.team_season_id,
    })),
  };
}

export async function getParentStaffContacts(teamSeasonIds: number[]) {
  if (teamSeasonIds.length === 0) return [];
  const staff = await prisma.team_staff.findMany({
    where: {
      team_season_id: { in: teamSeasonIds },
      is_active: true,
    },
    include: {
      people: true,
      team_seasons: {
        include: { teams: { include: { clubs: true } } },
      },
    },
  });

  return staff.map((s) => ({
    id: s.id,
    personId: s.person_id,
    firstName: s.people.first_name,
    lastName: s.people.last_name,
    email: s.people.email,
    phone: s.people.phone,
    role: s.role,
    teamName: s.team_seasons.teams.team_name,
    clubName: s.team_seasons.teams.clubs.name,
  }));
}

// ─── Rollover & Transfer Helpers ─────────────────────────────────────────────

export interface RolloverTeamSeason {
  id: number;
  seasonId: number;
  seasonName: string;
  seasonStatus: string;
  clubId: number;
  clubName: string;
  teamId: number;
  teamName: string;
  ageGroupId: number | null;
  ageGroupName: string | null;
  playerCount: number;
  isActive: boolean;
}

export interface RolloverPlayer {
  id: number; // player_teams id
  personId: number;
  firstName: string;
  lastName: string;
  jerseyNumber: number | null;
  position: string | null;
  grade: string | null;
  status: string | null;
  photoUrl?: string | null;
}

export async function getTeamSeasonsForRollover(): Promise<RolloverTeamSeason[]> {
  // Ensure every active team in the system has a team_seasons entry for active or upcoming season
  const activeOrUpcomingSeasons = await prisma.seasons.findMany({
    where: {
      OR: [{ status: "active" }, { status: "upcoming" }],
    },
    orderBy: { start_date: "desc" },
  });

  if (activeOrUpcomingSeasons.length > 0) {
    const primarySeason = activeOrUpcomingSeasons[0];
    const allTeams = await prisma.teams.findMany({ select: { id: true } });
    
    const existingTeamSeasons = await prisma.team_seasons.findMany({
      where: { season_id: primarySeason.id },
      select: { team_id: true },
    });

    const existingTeamIds = new Set(existingTeamSeasons.map((ts) => ts.team_id));
    const missingTeamIds = allTeams.filter((t) => !existingTeamIds.has(t.id)).map((t) => t.id);

    if (missingTeamIds.length > 0) {
      await prisma.team_seasons.createMany({
        data: missingTeamIds.map((tId) => ({
          team_id: tId,
          season_id: primarySeason.id,
          is_active: true,
        })),
      });
    }
  }

  const list = await prisma.team_seasons.findMany({
    include: {
      seasons: true,
      teams: {
        include: {
          clubs: true,
        },
      },
      age_groups: true,
      _count: {
        select: { player_teams: true },
      },
    },
    orderBy: [
      { seasons: { start_date: "desc" } },
      { teams: { clubs: { name: "asc" } } },
      { teams: { team_name: "asc" } },
    ],
  });

  return list.map((ts) => ({
    id: ts.id,
    seasonId: ts.season_id,
    seasonName: ts.seasons.season_name,
    seasonStatus: ts.seasons.status,
    clubId: ts.teams.club_id,
    clubName: ts.teams.clubs.name,
    teamId: ts.team_id,
    teamName: ts.teams.team_name,
    ageGroupId: ts.age_group,
    ageGroupName: ts.age_groups?.name ?? null,
    playerCount: ts._count.player_teams,
    isActive: !!ts.is_active,
  }));
}

export async function getTeamRosterForRollover(teamSeasonId: number): Promise<RolloverPlayer[]> {
  const roster = await prisma.player_teams.findMany({
    where: { team_season_id: teamSeasonId },
    include: {
      people: true,
    },
    orderBy: [
      { jersey_number: "asc" },
      { people: { last_name: "asc" } },
      { people: { first_name: "asc" } },
    ],
  });

  return roster.map((pt) => ({
    id: pt.id,
    personId: pt.player_id,
    firstName: pt.people.first_name,
    lastName: pt.people.last_name,
    jerseyNumber: pt.jersey_number ?? null,
    position: pt.position ?? null,
    grade: pt.grade ?? null,
    status: pt.status ?? "rostered",
  }));
}

// ─── Player Profile & Career Stats ───────────────────────────────────────────

export interface PlayerSeasonStat {
  teamSeasonId: number;
  seasonId: number;
  seasonName: string;
  seasonStatus: string;
  clubName: string;
  teamName: string;
  ageGroupName: string | null;
  jerseyNumber: number | null;
  position: string | null;
  grade: string | null;
  gamesPlayed: number;
  gamesStarted: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  shots: number;
  saves: number;
  cleanSheets: number;
  minutesPlayed: number;
  plusMinus: number;
}

export interface PlayerAwardItem {
  id: number;
  title: string;
  category: string;
  organization: string | null;
  year: number | null;
  seasonName: string | null;
  notes: string | null;
}

export interface PlayerLetterItem {
  id: number;
  seasonId: number;
  seasonName: string;
  varsityLetter: boolean;
  numberPatch: number | null;
  certificate: boolean;
  bar: boolean;
  ball: boolean;
  numberPatchNeeded: boolean;
  varsityPatchNeeded: boolean;
}

export interface PlayerProfileData {
  personId: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  gender: string | null;
  seasonStats: PlayerSeasonStat[];
  awards?: PlayerAwardItem[];
  letters?: PlayerLetterItem[];
  careerTotals: {
    gamesPlayed: number;
    gamesStarted: number;
    goals: number;
    assists: number;
    yellowCards: number;
    redCards: number;
    shots: number;
    saves: number;
    cleanSheets: number;
    minutesPlayed: number;
    plusMinus: number;
  };
}

export async function getPlayerProfile(personId: number): Promise<PlayerProfileData | null> {
  await ensureLegacyExtrasMigrated();
  const rawLetters = await prisma.$queryRawUnsafe<any[]>(`SELECT l.*, s.season_name FROM \`player_season_letters\` l JOIN \`seasons\` s ON s.id = l.season_id WHERE l.player_id = ? ORDER BY s.start_date DESC, l.id DESC`, personId);
  const person = await prisma.people.findUnique({
    where: { id: personId },
    include: {
      awards: {
        include: { seasons: true },
        orderBy: [{ year: "desc" }, { id: "desc" }],
      },
      player_teams: {
        where: { status: "rostered" },
        include: {
          team_seasons: {
            include: {
              seasons: true,
              teams: { include: { clubs: true } },
              age_groups: true,
            },
          },
        },
        orderBy: { team_seasons: { seasons: { start_date: "desc" } } },
      },
    },
  });

  if (!person) return null;

  const playerGames = await prisma.player_games.findMany({
    where: { player_id: personId },
    include: {
      game_events_discipline: true,
      game_events_player_actions: true,
      game_events_goals_game_events_goals_scorer_player_game_idToplayer_games: true,
      game_events_goals_game_events_goals_assist_player_game_idToplayer_games: true,
      games: {
        include: {
          game_subs: true,
          game_periods: true,
          game_events_major: {
            include: {
              game_events_goals: true,
            },
          },
        },
      },
    },
  });

  const gamesByTeamSeason = new Map<number, any[]>();
  playerGames.forEach((pg) => {
    if (!gamesByTeamSeason.has(pg.team_season_id)) {
      gamesByTeamSeason.set(pg.team_season_id, []);
    }
    gamesByTeamSeason.get(pg.team_season_id)!.push(pg);
  });

  const seasonStats: PlayerSeasonStat[] = person.player_teams.map((pt) => {
    const ts = pt.team_seasons;
    const pgs = gamesByTeamSeason.get(ts.id) || [];

    let gamesPlayed = 0;
    let gamesStarted = 0;
    let minutesPlayed = 0;
    let goals = 0;
    let assists = 0;
    let yellowCards = 0;
    let redCards = 0;
    let shots = 0;
    let saves = 0;
    let cleanSheets = 0;
    let plusMinus = 0;

    pgs.forEach((pg) => {
      const { isPlayedGame, minutesPlayed: gameMins, intervals } = calculatePlayerGameMinutes(pg);
      if (!isPlayedGame) return;

      const status = pg.game_status;
      if (status === "starter" || status === "goalkeeper" || status === "dressed" || gameMins > 0) {
        gamesPlayed++;
      }
      if (pg.started || status === "starter" || status === "goalkeeper") {
        gamesStarted++;
      }

      const scorerGoals = pg.game_events_goals_game_events_goals_scorer_player_game_idToplayer_games || [];
      scorerGoals.forEach((g: any) => {
        if (!g.is_own_goal) goals++;
      });

      const assistGoals = pg.game_events_goals_game_events_goals_assist_player_game_idToplayer_games || [];
      assists += assistGoals.length;

      pg.game_events_discipline?.forEach((card: any) => {
        if (card.card_type === "yellow") yellowCards++;
        else if (card.card_type === "red") redCards++;
        else if (card.card_type === "yellow_red") {
          yellowCards++;
          redCards++;
        }
      });

      pg.game_events_player_actions?.forEach((act: any) => {
        if (act.event_type === "shot" || act.event_type === "shot_on_target") shots++;
        else if (act.event_type === "save") saves++;
      });

      const game = pg.games;
      const isGk = status === "goalkeeper" || pg.position_id === 1;

      if (isGk && game) {
        let opposingGoals = 0;
        let hasGoalEvents = false;
        game.game_events_major?.forEach((major: any) => {
          major.game_events_goals?.forEach((goal: any) => {
            hasGoalEvents = true;
            const isOpposingGoal = goal.team_season_id !== pg.team_season_id;
            if (isOpposingGoal) {
              opposingGoals++;
            }
          });
        });
        if (!hasGoalEvents) {
          opposingGoals =
            pg.team_season_id === game.home_team_season_id
              ? (game.away_score ?? 0)
              : (game.home_score ?? 0);
        }

        if (opposingGoals === 0) {
          cleanSheets++;
        }
      }

      // Prioritize frozen plus_minus from player_games
      if (pg.plus_minus !== null && pg.plus_minus !== undefined) {
        plusMinus += Number(pg.plus_minus);
      } else if (game) {
        game.game_events_major?.forEach((major: any) => {
          major.game_events_goals?.forEach((goal: any) => {
            const goalTime = Number(major.game_time || 0);
            const wasOnField = intervals.some(
              (inv) => goalTime >= inv.start && goalTime <= inv.end
            );
            if (wasOnField) {
              if (goal.team_season_id === pg.team_season_id) {
                plusMinus += 1;
              } else {
                plusMinus -= 1;
              }
            }
          });
        });
      }

      minutesPlayed += gameMins;
    });

    return {
      teamSeasonId: ts.id,
      seasonId: ts.season_id,
      seasonName: ts.seasons.season_name,
      seasonStatus: ts.seasons.status,
      clubName: ts.teams.clubs.name,
      teamName: ts.teams.team_name,
      ageGroupName: ts.age_groups?.name ?? null,
      jerseyNumber: pt.jersey_number ?? null,
      position: pt.position ?? null,
      grade: pt.grade ?? null,
      gamesPlayed,
      gamesStarted,
      goals,
      assists,
      yellowCards,
      redCards,
      shots,
      saves,
      cleanSheets,
      minutesPlayed,
      plusMinus,
    };
  });

  const careerTotals = seasonStats.reduce(
    (acc, curr) => ({
      gamesPlayed: acc.gamesPlayed + curr.gamesPlayed,
      gamesStarted: acc.gamesStarted + curr.gamesStarted,
      goals: acc.goals + curr.goals,
      assists: acc.assists + curr.assists,
      yellowCards: acc.yellowCards + curr.yellowCards,
      redCards: acc.redCards + curr.redCards,
      shots: acc.shots + curr.shots,
      saves: acc.saves + curr.saves,
      cleanSheets: acc.cleanSheets + curr.cleanSheets,
      minutesPlayed: acc.minutesPlayed + curr.minutesPlayed,
      plusMinus: acc.plusMinus + curr.plusMinus,
    }),
    {
      gamesPlayed: 0,
      gamesStarted: 0,
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      shots: 0,
      saves: 0,
      cleanSheets: 0,
      minutesPlayed: 0,
      plusMinus: 0,
    }
  );

  return {
    personId: person.id,
    firstName: person.first_name,
    lastName: person.last_name,
    email: person.email ?? null,
    phone: person.phone ?? null,
    birthDate: toDateString(person.birth_date),
    gender: person.gender ?? null,
    seasonStats,
    awards: (person.awards || []).map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      organization: a.organization ?? null,
      year: a.year ?? null,
      seasonName: a.seasons?.season_name ?? null,
      notes: a.notes ?? null,
    })),
    letters: (rawLetters || []).map((l: any) => ({
      id: Number(l.id),
      seasonId: Number(l.season_id),
      seasonName: l.season_name ?? "",
      varsityLetter: Boolean(l.varsity_letter),
      numberPatch: l.number_patch ?? null,
      certificate: Boolean(l.certificate),
      bar: Boolean(l.bar),
      ball: Boolean(l.ball),
      numberPatchNeeded: Boolean(l.number_patch_needed),
      varsityPatchNeeded: Boolean(l.varsity_patch_needed),
    })),
    careerTotals,
  };
}

