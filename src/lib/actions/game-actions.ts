"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireSession, verifyTeamAccess } from "@/lib/auth/auth-utils";
import { parseGameDatesAndTimesUTC } from "@/lib/utils/dateTimeUtils";
import {
  resolveHierarchyGameSettings,
  safeParseMatchRules,
  serializeCanonicalMatchRules,
} from "@/lib/utils/gameRules";

export interface CompetitionNodeInput {
  nodeId: number;
  isPrimary: boolean;
  countsForStandings: boolean;
}

export interface CreateGameData {
  seasonId: number;
  homeTeamSeasonId: number;
  awayTeamSeasonId: number;
  startDate: string; // YYYY-MM-DD
  startTime?: string | null; // HH:MM
  timezoneLabel?: string | null;
  locationId?: number | null;
  sublocationId?: number | null;
  gameType?: "league" | "tournament" | "friendly" | "playoff";
  competitionNodes?: CompetitionNodeInput[];
  defaultRegPeriods?: number; // default 2
  periodDuration?: number; // seconds, default 2400 (40 mins)
  otIfTied?: boolean;
  otDuration?: number; // seconds, default 600
  soIfTied?: boolean;
  notes?: string | null;
  matchRules?: Record<string, any> | null;
  videoLink?: string | null;
  gameSettings?: Record<string, any>;
  allowConflictOverride?: boolean;
}

/**
 * Check if a sublocation or location has an overlapping match scheduled at the given date/time
 */
export async function checkVenueConflict(data: {
  startDate: string;
  startTime?: string | null;
  locationId?: number | null;
  sublocationId?: number | null;
  excludeGameId?: number;
}) {
  if (!data.startDate || (!data.sublocationId && !data.locationId)) {
    return { hasConflict: false };
  }

  const matchDate = new Date(data.startDate);

  const existingGames = await prisma.games.findMany({
    where: {
      id: data.excludeGameId ? { not: data.excludeGameId } : undefined,
      start_date: matchDate,
      OR: [
        data.sublocationId ? { sublocation_id: data.sublocationId } : {},
        data.locationId ? { location_id: data.locationId } : {},
      ],
      status: { not: "cancelled" },
    },
    include: {
      locations: true,
      locations_sublocations: true,
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: { teams: true },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: { teams: true },
      },
    },
  });

  if (existingGames.length === 0) {
    return { hasConflict: false };
  }

  const conflicts = existingGames.map((g) => {
    const home = g.team_seasons_games_home_team_season_idToteam_seasons?.teams?.team_name || "Home";
    const away = g.team_seasons_games_away_team_season_idToteam_seasons?.teams?.team_name || "Away";
    const venue = g.locations_sublocations?.name
      ? `${g.locations?.name} - ${g.locations_sublocations?.name}`
      : g.locations?.name || "Venue";
    const timeStr = g.start_time ? new Date(g.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "TBD";

    return `${home} vs ${away} @ ${venue} (${timeStr})`;
  });

  return {
    hasConflict: true,
    message: `Warning: Double-booking detected at field/venue on this date: ${conflicts.join("; ")}`,
    conflicts,
  };
}

export async function getOrCreateTbdTeamSeason(seasonId: number) {
  let tbdClub = await prisma.clubs.findFirst({
    where: { name: "TBD" },
  });
  if (!tbdClub) {
    tbdClub = await prisma.clubs.create({
      data: { name: "TBD", abbreviation: "TBD", is_active: true },
    });
  }
  let tbdTeam = await prisma.teams.findFirst({
    where: { club_id: tbdClub.id, team_name: "TBD Opponent" },
  });
  if (!tbdTeam) {
    tbdTeam = await prisma.teams.create({
      data: { club_id: tbdClub.id, team_name: "TBD Opponent", gender: "MIXED", is_active: true },
    });
  }
  let tbdTeamSeason = await prisma.team_seasons.findFirst({
    where: { team_id: tbdTeam.id, season_id: seasonId },
  });
  if (!tbdTeamSeason) {
    tbdTeamSeason = await prisma.team_seasons.create({
      data: { team_id: tbdTeam.id, season_id: seasonId, is_active: true },
    });
  }
  return tbdTeamSeason.id;
}

async function ensureLeagueNodeSeason(rawNodeId: number, seasonId: number): Promise<{ nodeSeasonId: number; leagueNodeId: number } | null> {
  if (!rawNodeId || !seasonId) return null;

  const bySeasonId = await prisma.league_node_seasons.findUnique({
    where: { id: rawNodeId },
  });
  if (bySeasonId) {
    return { nodeSeasonId: bySeasonId.id, leagueNodeId: bySeasonId.league_node_id };
  }

  let nodeSeason = await prisma.league_node_seasons.findFirst({
    where: {
      league_node_id: rawNodeId,
      season_id: seasonId,
    },
  });

  if (!nodeSeason) {
    const leagueNode = await prisma.league_nodes.findUnique({
      where: { id: rawNodeId },
    });
    if (!leagueNode) return null;

    nodeSeason = await prisma.league_node_seasons.create({
      data: {
        league_node_id: rawNodeId,
        season_id: seasonId,
        status: "active",
        is_active: true,
      },
    });
  }

  return { nodeSeasonId: nodeSeason.id, leagueNodeId: nodeSeason.league_node_id };
}

/**
 * Schedule a new match fixture
 */
export async function createGame(data: CreateGameData) {
  await requireSession();

  let resolvedHomeId = data.homeTeamSeasonId;
  let resolvedAwayId = data.awayTeamSeasonId;

  if (resolvedHomeId === -999) {
    resolvedHomeId = await getOrCreateTbdTeamSeason(data.seasonId);
  } else {
    await verifyTeamAccess(resolvedHomeId);
  }

  if (resolvedAwayId === -999) {
    resolvedAwayId = await getOrCreateTbdTeamSeason(data.seasonId);
  } else if (resolvedHomeId !== -999) {
    // Verified home access above if not TBD
  }

  // Check venue conflict warning
  const conflictCheck = await checkVenueConflict({
    startDate: data.startDate,
    startTime: data.startTime,
    locationId: data.locationId,
    sublocationId: data.sublocationId,
  });

  if (conflictCheck.hasConflict && !data.allowConflictOverride) {
    return {
      success: false,
      warning: conflictCheck.message,
      requiresOverride: true,
    };
  }

  const startDateObj = new Date(data.startDate);

  let startTimeObj: Date | null = null;
  if (data.startTime) {
    const { startTime } = parseGameDatesAndTimesUTC(data.startDate, data.startTime);
    startTimeObj = startTime;
  }

  let effectiveSettings = data.gameSettings;
  if (!effectiveSettings && data.competitionNodes && data.competitionNodes.length > 0) {
    const primaryComp = data.competitionNodes.find((c) => c.isPrimary) || data.competitionNodes[0];
    if (primaryComp) {
      try {
        const allNodes = await prisma.league_nodes.findMany({
          select: { id: true, name: true, parent_id: true, league_id: true, match_rules: true },
        });
        const allLeagues = await prisma.leagues.findMany({
          select: { id: true, name: true, match_rules: true, reg_periods: true, period_duration: true, ot_if_tied: true, ot_duration: true, so_if_tied: true },
        });
        const { resolvedRules } = resolveHierarchyGameSettings({
          nodeId: primaryComp.nodeId,
          allNodes: allNodes.map((n) => ({
            id: n.id,
            name: n.name,
            parentId: n.parent_id,
            leagueId: n.league_id,
            matchRules: n.match_rules,
          })),
          allLeagues,
        });
        effectiveSettings = resolvedRules;
      } catch (err) {
        console.error("Failed to auto-resolve match settings from competition node:", err);
      }
    }
  }

  const matchRulesStr = serializeCanonicalMatchRules(effectiveSettings || data.matchRules || null);
  const plainNotesStr = data.notes && data.notes.trim().length > 0 ? data.notes.trim() : null;

  // 1. Create the game row
  const game = await prisma.games.create({
    data: {
      season_id: data.seasonId,
      home_team_season_id: resolvedHomeId,
      away_team_season_id: resolvedAwayId,
      start_date: startDateObj,
      start_time: startTimeObj,
      timezone_label: data.timezoneLabel ?? "CST",
      location_id: data.locationId ?? null,
      sublocation_id: data.sublocationId ?? null,
      game_type: data.gameType ?? "league",
      default_reg_periods: effectiveSettings?.periodCount ?? data.defaultRegPeriods ?? 2,
      period_duration: effectiveSettings?.periodDuration ?? data.periodDuration ?? 2400,
      ot_if_tied: effectiveSettings?.hasOvertime ?? data.otIfTied ?? false,
      ot_duration: effectiveSettings?.overtimeDuration ?? data.otDuration ?? 600,
      so_if_tied: effectiveSettings?.hasShootout ?? data.soIfTied ?? false,
      video_link: data.videoLink ? data.videoLink.trim() : null,
      match_rules: matchRulesStr,
      notes: plainNotesStr,
      status: "scheduled",
    },
  });

  // 2. Associate Competition Nodes & Standings Inclusions
  if (data.competitionNodes && data.competitionNodes.length > 0) {
    for (const item of data.competitionNodes) {
      const resolved = await ensureLeagueNodeSeason(item.nodeId, data.seasonId);
      if (resolved) {
        const existingGln = await prisma.game_league_nodes.findFirst({
          where: { game_id: game.id, league_node_id: resolved.nodeSeasonId },
        });
        if (!existingGln) {
          await prisma.game_league_nodes.create({
            data: {
              game_id: game.id,
              league_node_id: resolved.nodeSeasonId,
              is_primary: item.isPrimary ?? true,
            },
          });
        }

        const existingGsi = await prisma.game_standings_inclusions.findFirst({
          where: { game_id: game.id, league_node_id: resolved.leagueNodeId },
        });
        if (!existingGsi) {
          await prisma.game_standings_inclusions.create({
            data: {
              game_id: game.id,
              league_node_id: resolved.leagueNodeId,
              counts_for_standings: item.countsForStandings ?? true,
            },
          });
        }
      }
    }
  } else if (data.gameType === "league" && data.homeTeamSeasonId && data.awayTeamSeasonId) {
    // If no competition node was explicitly provided for a league game, check if both teams share an active league enrollment
    const homeEnrollments = await prisma.team_league_enrollments.findMany({
      where: { team_season_id: data.homeTeamSeasonId, is_active: true },
      select: { league_node_season_id: true },
    });
    const homeLnsIds = homeEnrollments.map((e) => e.league_node_season_id);
    if (homeLnsIds.length > 0) {
      const mutualEnrollment = await prisma.team_league_enrollments.findFirst({
        where: {
          team_season_id: data.awayTeamSeasonId,
          league_node_season_id: { in: homeLnsIds },
          is_active: true,
        },
        include: {
          league_node_seasons: true,
        },
      });
      if (mutualEnrollment?.league_node_seasons) {
        const lns = mutualEnrollment.league_node_seasons;
        await prisma.game_league_nodes.create({
          data: {
            game_id: game.id,
            league_node_id: lns.id,
            is_primary: true,
          },
        });
        if (lns.league_node_id) {
          await prisma.game_standings_inclusions.create({
            data: {
              game_id: game.id,
              league_node_id: lns.league_node_id,
              counts_for_standings: true,
            },
          });
        }
      }
    }
  }

  await ensureBothTeamsEnrolledInGameLeagueNodes(game.id);

  revalidatePath("/dashboard");
  revalidatePath("/leagues");
  revalidatePath(`/teams/${data.homeTeamSeasonId}`);
  revalidatePath(`/teams/${data.awayTeamSeasonId}`);

  return { success: true, game };
}

/**
 * Update an existing game fixture
 */
export async function updateGame(
  gameId: number,
  data: Partial<CreateGameData> & { status?: any }
) {
  await requireSession();

  const game = await prisma.games.findUnique({ where: { id: gameId } });
  if (!game) throw new Error("Game not found");

  await verifyTeamAccess(game.home_team_season_id);

  const updateData: any = {};

  if (data.startDate) updateData.start_date = new Date(data.startDate);
  if (data.startTime !== undefined) {
    if (data.startTime) {
      const dateStr = data.startDate || (game.start_date ? game.start_date.toISOString().split("T")[0] : "2026-01-01");
      const { startTime } = parseGameDatesAndTimesUTC(dateStr, data.startTime);
      updateData.start_time = startTime;
    } else {
      updateData.start_time = null;
    }
  }

  if (data.timezoneLabel !== undefined) updateData.timezone_label = data.timezoneLabel;
  if (data.locationId !== undefined) updateData.location_id = data.locationId;
  if (data.sublocationId !== undefined) updateData.sublocation_id = data.sublocationId;
  if (data.gameType) updateData.game_type = data.gameType;
  if (data.defaultRegPeriods !== undefined) updateData.default_reg_periods = data.defaultRegPeriods;
  if (data.periodDuration !== undefined) updateData.period_duration = data.periodDuration;
  if (data.otIfTied !== undefined) updateData.ot_if_tied = Boolean(data.otIfTied);
  if (data.otDuration !== undefined) updateData.ot_duration = Number(data.otDuration);
  if (data.soIfTied !== undefined) updateData.so_if_tied = Boolean(data.soIfTied);
  if (data.notes !== undefined) updateData.notes = data.notes;
  if (data.matchRules !== undefined) {
    const existingRules = safeParseMatchRules(game.match_rules) || {};
    const incomingRules = safeParseMatchRules(data.matchRules) || {};
    updateData.match_rules = serializeCanonicalMatchRules({ ...existingRules, ...incomingRules });
  }
  if (data.videoLink !== undefined) updateData.video_link = data.videoLink ? data.videoLink.trim() : null;
  if (data.status) updateData.status = data.status;

  const updated = await prisma.games.update({
    where: { id: gameId },
    data: updateData,
  });

  if (data.competitionNodes !== undefined) {
    if (data.competitionNodes.length > 0) {
      // Delete existing competition node associations
      await prisma.game_league_nodes.deleteMany({ where: { game_id: gameId } });
      await prisma.game_standings_inclusions.deleteMany({ where: { game_id: gameId } });

      // Re-create updated competition node associations
      for (const item of data.competitionNodes) {
        if (!item.nodeId) continue;
        const resolved = await ensureLeagueNodeSeason(item.nodeId, game.season_id);
        if (resolved) {
          const existingGln = await prisma.game_league_nodes.findFirst({
            where: { game_id: gameId, league_node_id: resolved.nodeSeasonId },
          });
          if (!existingGln) {
            await prisma.game_league_nodes.create({
              data: {
                game_id: gameId,
                league_node_id: resolved.nodeSeasonId,
                is_primary: item.isPrimary ?? true,
              },
            });
          }

          const existingGsi = await prisma.game_standings_inclusions.findFirst({
            where: { game_id: gameId, league_node_id: resolved.leagueNodeId },
          });
          if (!existingGsi) {
            await prisma.game_standings_inclusions.create({
              data: {
                game_id: gameId,
                league_node_id: resolved.leagueNodeId,
                counts_for_standings: item.countsForStandings ?? true,
              },
            });
          }
        }
      }
    } else {
      // Empty competitionNodes was sent (e.g. metadata-only update or async form race condition).
      // DO NOT wipe existing competition links for league/tournament games!
      const existingGlnCount = await prisma.game_league_nodes.count({ where: { game_id: gameId } });
      const targetGameType = data.gameType || game.game_type;
      if (existingGlnCount === 0 && targetGameType === "league") {
        // Auto-infer from mutual team enrollment
        const homeEnrollments = await prisma.team_league_enrollments.findMany({
          where: { team_season_id: game.home_team_season_id, is_active: true },
          select: { league_node_season_id: true },
        });
        const homeLnsIds = homeEnrollments.map((e) => e.league_node_season_id);
        if (homeLnsIds.length > 0) {
          const mutualEnrollment = await prisma.team_league_enrollments.findFirst({
            where: {
              team_season_id: game.away_team_season_id,
              league_node_season_id: { in: homeLnsIds },
              is_active: true,
            },
            include: {
              league_node_seasons: true,
            },
          });
          if (mutualEnrollment?.league_node_seasons) {
            const lns = mutualEnrollment.league_node_seasons;
            await prisma.game_league_nodes.create({
              data: {
                game_id: game.id,
                league_node_id: lns.id,
                is_primary: true,
              },
            });
            if (lns.league_node_id) {
              await prisma.game_standings_inclusions.create({
                data: {
                  game_id: game.id,
                  league_node_id: lns.league_node_id,
                  counts_for_standings: true,
                },
              });
            }
          }
        }
      }
    }
  }

  await ensureBothTeamsEnrolledInGameLeagueNodes(gameId);

  revalidatePath("/dashboard");
  revalidatePath("/leagues");
  revalidatePath(`/teams/${game.home_team_season_id}`);
  revalidatePath(`/teams/${game.away_team_season_id}`);

  return { success: true, game: updated };
}

function buildHierarchyTitle(node: any): string {
  if (!node) return "League";
  const parts: string[] = [node.name];
  let curr = node.league_nodes;
  while (curr) {
    parts.unshift(curr.name);
    curr = curr.league_nodes;
  }
  if (node.leagues?.name) {
    parts.unshift(node.leagues.name);
  }
  return parts.join(" > ");
}

function buildHierarchyTitleWithMap(node: any, nodeMap: Map<number, any>): string {
  if (!node) return "League";
  const parts: string[] = [node.name];
  let currParentId = node.parent_id;
  while (currParentId && nodeMap.has(currParentId)) {
    const parent = nodeMap.get(currParentId);
    parts.unshift(parent.name);
    currParentId = parent.parent_id;
  }
  if (node.leagues?.name) {
    parts.unshift(node.leagues.name);
  }
  return parts.join(" > ");
}

/**
 * Fetch attached competition nodes and standing inclusions for editing a game
 */
export async function getGameEditDetailsAction(gameId: number) {
  const game = await prisma.games.findUnique({
    where: { id: gameId },
    include: {
      game_league_nodes: {
        include: {
          league_node_seasons: {
            include: {
              league_nodes: {
                include: {
                  leagues: true,
                  league_nodes: {
                    include: {
                      league_nodes: {
                        include: {
                          league_nodes: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      game_standings_inclusions: {
        include: {
          league_nodes: {
            include: {
              leagues: true,
            },
          },
        },
      },
    },
  });

  if (!game) return null;

  const attachedCompetitions = game.game_league_nodes.map((gln) => {
    const lns = gln.league_node_seasons;
    const node = lns?.league_nodes;
    const gsi = game.game_standings_inclusions.find(
      (inc) => inc.league_node_id === node?.id
    );

    return {
      nodeId: node?.id || 0,
      nodeSeasonId: gln.league_node_id,
      isPrimary: gln.is_primary,
      countsForStandings: gsi ? gsi.counts_for_standings !== false : true,
      leagueId: node?.league_id || 0,
      leagueName: node?.leagues?.name || "League",
      nodeName: node?.name || "",
      isTournament: node?.leagues?.is_tournament || false,
      displayName: node ? buildHierarchyTitle(node) : "League",
    };
  });

  return {
    gameId: game.id,
    seasonId: game.season_id,
    gameType: game.game_type,
    videoLink: game.video_link ?? null,
    attachedCompetitions,
  };
}

/**
 * Cancel a game match
 */
export async function cancelGame(gameId: number) {
  await requireSession();

  const game = await prisma.games.findUnique({ where: { id: gameId } });
  if (!game) throw new Error("Game not found");

  await verifyTeamAccess(game.home_team_season_id);

  const updated = await prisma.games.update({
    where: { id: gameId },
    data: { status: "cancelled" },
  });

  revalidatePath("/dashboard");
  revalidatePath("/leagues");
  revalidatePath(`/teams/${game.home_team_season_id}`);
  revalidatePath(`/teams/${game.away_team_season_id}`);

  return { success: true, game: updated };
}

/**
 * Permanently delete a game match fixture
 */
export async function deleteGame(gameId: number) {
  await requireSession();

  const game = await prisma.games.findUnique({ where: { id: gameId } });
  if (!game) throw new Error("Game not found");

  await verifyTeamAccess(game.home_team_season_id);

  await prisma.$transaction([
    prisma.game_league_nodes.deleteMany({ where: { game_id: gameId } }),
    prisma.game_standings_inclusions.deleteMany({ where: { game_id: gameId } }),
    prisma.game_subs.deleteMany({ where: { game_id: gameId } }),
    prisma.player_games.deleteMany({ where: { game_id: gameId } }),
    prisma.games.delete({ where: { id: gameId } }),
  ]);

  revalidatePath("/dashboard");
  revalidatePath("/leagues");
  revalidatePath(`/teams/${game.home_team_season_id}`);
  revalidatePath(`/teams/${game.away_team_season_id}`);

  return { success: true };
}

/**
 * Fetch active seasons, clubs, teams, competition nodes, age groups, team enrollments, and timezones
 */
export async function getSchedulerOptions() {
  const [seasons, clubs, teamSeasons, leagueNodes, ageGroups, enrollments] = await Promise.all([
    prisma.seasons.findMany({
      orderBy: { start_date: "desc" },
    }),
    prisma.clubs.findMany({
      where: { is_active: true },
      select: {
        id: true,
        name: true,
        abbreviation: true,
        location: true,
        type: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.team_seasons.findMany({
      where: { is_active: true },
      select: {
        id: true,
        team_id: true,
        season_id: true,
        age_group: true,
        teams: {
          select: {
            team_name: true,
            club_id: true,
            clubs: {
              select: {
                name: true,
                type: true,
              },
            },
          },
        },
        age_groups: {
          select: {
            name: true,
          },
        },
      },
    }),
    prisma.league_nodes.findMany({
      select: {
        id: true,
        name: true,
        parent_id: true,
        league_id: true,
        match_rules: true,
        leagues: {
          select: {
            id: true,
            name: true,
            is_tournament: true,
            match_rules: true,
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.age_groups.findMany({
      orderBy: { name: "asc" },
    }),
    prisma.team_league_enrollments.findMany({
      where: { is_active: true },
      select: {
        team_season_id: true,
        league_node_seasons: {
          select: {
            league_node_id: true,
            season_id: true,
          },
        },
      },
    }),
  ]);

  const teamsList = teamSeasons.map((ts) => {
    const clubId = ts.teams?.club_id || 0;
    const clubName = ts.teams?.clubs?.name || "";
    const teamName = ts.teams?.team_name || "Team";
    const ageGroup = ts.age_groups?.name || "";
    const displayName = [clubName, teamName, ageGroup].filter(Boolean).join(" ");

    return {
      teamSeasonId: ts.id,
      teamId: ts.team_id,
      seasonId: ts.season_id,
      clubId: clubId,
      clubName: clubName,
      clubType: ts.teams?.clubs?.type || "club",
      teamName: teamName,
      ageGroup: ageGroup,
      ageGroupId: ts.age_group,
      displayName: displayName || `Team Season #${ts.id}`,
    };
  });

  const nodeMap = new Map<number, any>(leagueNodes.map((n) => [n.id, n]));
  const parentIds = new Set(
    leagueNodes.map((n) => n.parent_id).filter((id): id is number => id !== null && id !== undefined)
  );
  const terminalNodes = leagueNodes.filter((node) => !parentIds.has(node.id));

  return {
    seasons: seasons.map((s) => ({
      id: s.id,
      name: s.season_name,
    })),
    clubs: clubs.map((c) => ({
      id: c.id,
      name: c.name,
      abbreviation: c.abbreviation,
      location: c.location,
      type: c.type || "club",
    })),
    teams: teamsList,
    leagueNodes: (() => {
      const allNodesLike = leagueNodes.map((n) => ({
        id: n.id,
        name: n.name,
        parentId: n.parent_id,
        leagueId: n.league_id,
        matchRules: n.match_rules,
      }));
      const allLeaguesMap = new Map<number, any>();
      leagueNodes.forEach((n) => {
        if (n.leagues && !allLeaguesMap.has(n.leagues.id)) {
          allLeaguesMap.set(n.leagues.id, n.leagues);
        }
      });
      const allLeaguesLike = Array.from(allLeaguesMap.values());

      return terminalNodes.map((node) => {
        const { resolvedRules } = resolveHierarchyGameSettings({
          nodeId: node.id,
          allNodes: allNodesLike,
          leagueId: node.league_id,
          allLeagues: allLeaguesLike,
        });

        return {
          id: node.id,
          leagueId: node.league_id,
          leagueName: node.leagues?.name || "League",
          nodeName: node.name,
          isTournament: node.leagues?.is_tournament || false,
          displayName: buildHierarchyTitleWithMap(node, nodeMap),
          defaultGameSettings: resolvedRules,
        };
      });
    })(),
    enrollments: enrollments.map((e) => ({
      teamSeasonId: e.team_season_id,
      leagueNodeId: e.league_node_seasons.league_node_id,
      seasonId: e.league_node_seasons.season_id,
    })),
    ageGroups: ageGroups.map((ag) => ({
      id: ag.id,
      name: ag.name,
      defaultPeriodDuration: ag.default_period_duration || 2400,
      defaultOtIfTied: ag.default_ot_if_tied || false,
      defaultOtDuration: ag.default_ot_duration || 600,
      defaultSoIfTied: ag.default_so_if_tied || true,
    })),
    timezones: ["EST", "CST", "MST", "PST", "UTC"],
  };
}

/**
 * Fetch available venue complexes and their sublocations
 */
export async function getVenueOptions() {
  const locations = await prisma.locations.findMany({
    include: {
      locations_sublocations: {
        where: { is_active: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return locations.map((loc) => ({
    id: loc.id,
    name: loc.name,
    sublocations: loc.locations_sublocations.map((sub) => ({
      id: sub.id,
      name: sub.name,
    })),
  }));
}

/**
 * Fetch default match parameters from a team's most recently scheduled match
 */
export async function getLatestGameDefaults(teamSeasonId: number) {
  if (!teamSeasonId) return null;

  const latestGame = await prisma.games.findFirst({
    where: {
      OR: [
        { home_team_season_id: teamSeasonId },
        { away_team_season_id: teamSeasonId },
      ],
    },
    orderBy: { id: "desc" },
  });

  if (!latestGame) return null;

  const parsedRules = safeParseMatchRules(latestGame.match_rules);
  const playersOnField = parsedRules?.playersOnField ?? 11;

  return {
    locationId: latestGame.location_id,
    sublocationId: latestGame.sublocation_id,
    gameType: latestGame.game_type,
    periodDuration: latestGame.period_duration ? Math.round(latestGame.period_duration / 60) : 40,
    playersOnField,
  };
}

/**
 * Ensures that both the Home and Away team of a game are enrolled
 * in team_league_enrollments for all attached league node seasons.
 * Rule: "If it is a league game for one, it is a league game for both."
 */
export async function ensureBothTeamsEnrolledInGameLeagueNodes(gameId: number) {
  const game = await prisma.games.findUnique({
    where: { id: gameId },
    include: {
      game_league_nodes: true,
    },
  });

  if (!game) return;

  const { home_team_season_id, away_team_season_id } = game;
  const teamSeasonIds = [home_team_season_id, away_team_season_id].filter(Boolean);

  for (const gln of game.game_league_nodes) {
    const lnsId = gln.league_node_id; // in schema, league_node_id is league_node_seasons.id
    if (!lnsId) continue;

    for (const tsId of teamSeasonIds) {
      const existing = await prisma.team_league_enrollments.findFirst({
        where: {
          team_season_id: tsId,
          league_node_season_id: lnsId,
        },
      });

      if (!existing) {
        await prisma.team_league_enrollments.create({
          data: {
            team_season_id: tsId,
            league_node_season_id: lnsId,
            is_active: true,
          },
        });
      }
    }

    // Ensure game_standings_inclusions entry exists for the underlying league_node_id
    const lns = await prisma.league_node_seasons.findUnique({
      where: { id: lnsId },
    });

    if (lns?.league_node_id) {
      const existingGsi = await prisma.game_standings_inclusions.findFirst({
        where: { game_id: gameId, league_node_id: lns.league_node_id },
      });

      if (!existingGsi) {
        await prisma.game_standings_inclusions.create({
          data: {
            game_id: gameId,
            league_node_id: lns.league_node_id,
            counts_for_standings: game.game_type !== "friendly",
          },
        });
      }
    }
  }
}

/**
 * Deletes pending substitutions from ended/completed games.
 * If targetGameId is supplied, cleans up only that game.
 * If omitted, cleans up all games whose status is 'completed'.
 */
export async function deletePendingSubsFromEndedGames(targetGameId?: number) {
  if (targetGameId) {
    const deleted = await prisma.game_subs.deleteMany({
      where: {
        game_id: targetGameId,
        sub_time: null,
      },
    });
    return { count: deleted.count };
  }

  const deleted = await prisma.game_subs.deleteMany({
    where: {
      sub_time: null,
      games: {
        status: "completed",
      },
    },
  });
  return { count: deleted.count };
}

