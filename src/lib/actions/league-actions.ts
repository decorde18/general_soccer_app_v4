"use server";

import { revalidatePath } from "next/cache";
import { verifyAdmin } from "@/lib/auth/auth-utils";
import prisma from "@/lib/prisma";
import { getTeamSeasonRecords } from "@/lib/data/queries";
import { leagueSchema } from "@/lib/validations/schemas";
import { normalizeGender } from "@/lib/utils/gender";
import type { GameSettings } from "@/types/game";
import { SYSTEM_DEFAULT_GAME_SETTINGS } from "@/lib/utils/gameRules";
import { isTbdOrSeedTeam } from "@/lib/utils/locationUtils";
import { evaluateMultiGroupQualification } from "@/lib/standings/qualificationEngine";
import { DEFAULT_PLAYOFF_PRESETS, type GroupStandingsInput } from "@/lib/types/qualification";

export async function createLeague(data: Record<string, string>) {
  await verifyAdmin();

  // Validate server-side with Zod
  const parsedData = leagueSchema.parse(data);

  let parsedRules: Partial<GameSettings> | null = null;
  if (parsedData.matchRules) {
    try {
      parsedRules = JSON.parse(parsedData.matchRules);
    } catch {}
  }

  const effectiveRules: GameSettings = {
    ...SYSTEM_DEFAULT_GAME_SETTINGS,
    ...(parsedRules || {}),
  };

  try {
    const newLeague = await prisma.leagues.create({
      data: {
        name: parsedData.name,
        abbreviation: parsedData.abbreviation,
        governing_body_id: parsedData.governingBodyName,
        status: parsedData.status,
        description: parsedData.description,
        is_tournament: parsedData.isTournament,
        match_rules: JSON.stringify(effectiveRules),
        reg_periods: effectiveRules.periodCount,
        period_duration: effectiveRules.periodDuration ? Math.round(effectiveRules.periodDuration / 60) : 40,
        ot_if_tied: effectiveRules.hasOvertime,
        ot_duration: effectiveRules.overtimeDuration ? Math.round(effectiveRules.overtimeDuration / 60) : 10,
        so_if_tied: effectiveRules.hasShootout,
      },
    });
    
    revalidatePath("/leagues");
    return newLeague;
  } catch (error) {
    console.error("Error creating league:", error);
    throw new Error("Failed to create league");
  }
}

export async function updateLeague(id: unknown, data: Record<string, string>) {
  await verifyAdmin();
  const numId = Number(id);
  if (!numId) throw new Error("ID required");

  // Partial validation for updates
  const parsedData = leagueSchema.partial().parse(data);

  await prisma.leagues.update({
    where: { id: numId },
    data: {
      name: parsedData.name,
      abbreviation: parsedData.abbreviation,
      governing_body_id: parsedData.governingBodyName !== undefined ? parsedData.governingBodyName : undefined,
      status: parsedData.status,
      description: parsedData.description,
      is_tournament: parsedData.isTournament,
      match_rules: parsedData.matchRules,
    },
  });

  revalidatePath("/leagues");
}

export async function updateLeagueMatchRules(leagueId: number, rules: GameSettings) {
  await verifyAdmin();
  const numId = Number(leagueId);
  if (!numId) throw new Error("ID required");

  await prisma.leagues.update({
    where: { id: numId },
    data: {
      match_rules: JSON.stringify(rules),
      reg_periods: rules.periodCount,
      period_duration: rules.periodDuration ? Math.round(rules.periodDuration / 60) : undefined,
      ot_if_tied: rules.hasOvertime,
      ot_duration: rules.overtimeDuration ? Math.round(rules.overtimeDuration / 60) : undefined,
      so_if_tied: rules.hasShootout,
    },
  });

  revalidatePath("/leagues");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function deleteLeague(id: unknown) {
  await verifyAdmin();
  const numId = Number(id);
  if (!numId) throw new Error("ID required");

  await prisma.leagues.delete({
    where: { id: numId },
  });

  revalidatePath("/leagues");
}

/**
 * Server action to reorganize league node trees so Gender is above Age Group above Division/Group
 */
export async function reorganizeLeagueNodeHierarchy(leagueId?: number) {
  await verifyAdmin();

  const whereClause = leagueId ? { league_id: leagueId } : {};
  const nodes = await prisma.league_nodes.findMany({
    where: whereClause,
    orderBy: { level: "asc" },
  });

  // Re-parent nodes to enforce Gender (level 0) -> Age Group (level 1) -> Division/Group (level 2)
  for (const node of nodes) {
    if (node.node_type === "gender") {
      await prisma.league_nodes.update({
        where: { id: node.id },
        data: { parent_id: null, level: 0 },
      });
    } else if (node.node_type === "age_group" && node.parent_id) {
      const parent = nodes.find((n) => n.id === node.parent_id);
      if (parent && parent.node_type !== "gender") {
        // Find or create gender parent node
        const genderName = normalizeGender(node.name);

        let genderNode = nodes.find((n) => n.league_id === node.league_id && n.node_type === "gender" && n.name === genderName);
        if (!genderNode) {
          genderNode = await prisma.league_nodes.create({
            data: {
              league_id: node.league_id,
              name: genderName,
              node_type: "gender",
              level: 0,
            },
          });
        }
        await prisma.league_nodes.update({
          where: { id: node.id },
          data: { parent_id: genderNode.id, level: 1 },
        });
      }
    }
  }

  revalidatePath("/leagues");
  revalidatePath("/admin/leagues");
  return { success: true, count: nodes.length };
}

/**
 * Server Action: Quick create league/tournament inline from importer with match rules
 */
export async function createInlineLeague(name: string, isTournament: boolean = false, matchRules?: string) {
  await verifyAdmin();

  const trimmed = name.trim();
  if (!trimmed) throw new Error("League name required");

  const existing = await prisma.leagues.findFirst({
    where: { name: { equals: trimmed } },
  });
  if (existing) {
    return { id: existing.id, name: existing.name, isTournament: existing.is_tournament ?? false };
  }

  const created = await prisma.leagues.create({
    data: {
      name: trimmed,
      is_tournament: isTournament,
      match_rules: matchRules || null,
      status: "active",
    },
  });

  revalidatePath("/admin/importer");
  revalidatePath("/leagues");
  return { id: created.id, name: created.name, isTournament: created.is_tournament ?? false };
}

/**
 * Server Action: Carryover team enrollments from previous season to target season
 */
export async function carryoverLeagueTeamsFromPreviousSeason(leagueId: number, fromSeasonId: number, toSeasonId: number) {
  await verifyAdmin();

  // Find all node seasons in previous season for this league
  const prevNodeSeasons = await prisma.league_node_seasons.findMany({
    where: {
      season_id: fromSeasonId,
      league_nodes: { league_id: leagueId },
    },
    include: {
      team_league_enrollments: true,
      league_nodes: true,
    },
  });

  let totalCarriedOver = 0;

  for (const prevNs of prevNodeSeasons) {
    // Find or create target node season in toSeasonId
    let targetNs = await prisma.league_node_seasons.findFirst({
      where: {
        league_node_id: prevNs.league_node_id,
        season_id: toSeasonId,
      },
    });

    if (!targetNs) {
      targetNs = await prisma.league_node_seasons.create({
        data: {
          league_node_id: prevNs.league_node_id,
          season_id: toSeasonId,
          is_active: true,
        },
      });
    }

    for (const enroll of prevNs.team_league_enrollments) {
      const existingEnroll = await prisma.team_league_enrollments.findFirst({
        where: {
          team_season_id: enroll.team_season_id,
          league_node_season_id: targetNs.id,
        },
      });
      if (!existingEnroll) {
        await prisma.team_league_enrollments.create({
          data: {
            team_season_id: enroll.team_season_id,
            league_node_season_id: targetNs.id,
            is_active: true,
          },
        });
        totalCarriedOver++;
      }
    }
  }

  revalidatePath("/admin/importer");
  revalidatePath("/leagues");
  return { success: true, totalCarriedOver };
}

/**
 * Server Action: Quick create league node (division) inline from importer
 */
export async function createInlineLeagueNode(
  leagueId: number,
  name: string,
  seasonId?: number,
  parentId?: number | null
) {
  await verifyAdmin();

  const trimmed = name.trim();
  if (!trimmed) throw new Error("Division node name required");

  // Determine starting parent ID
  let currentParentId: number | null = null;
  if (parentId) {
    const parentNode = await prisma.league_nodes.findUnique({
      where: { id: parentId },
    });
    if (parentNode) {
      currentParentId = parentNode.id;
    } else {
      const parentNodeSeason = await prisma.league_node_seasons.findUnique({
        where: { id: parentId },
      });
      if (parentNodeSeason) {
        currentParentId = parentNodeSeason.league_node_id;
      }
    }
  }

  // If no parent was specified, check if there is a root tournament / root level 0 node in this league
  if (!currentParentId) {
    const rootNode = await prisma.league_nodes.findFirst({
      where: {
        league_id: leagueId,
        parent_id: null,
        level: 0,
      },
    });
    if (rootNode) {
      currentParentId = rootNode.id;
    }
  }

  // Split hierarchy path if user entered e.g. "Girls > U11/U12 Girls Yellow"
  // Note: we match > or surrounded slashes " / ", but do not split on raw "/" so "U11/U12" is preserved
  const segments = trimmed
    .split(/\s*(?:>|\s\/\s)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    throw new Error("Invalid division node name");
  }

  const createdOrFoundNodes: { node: any; nodeSeasonId: number }[] = [];
  let lastNode: any = null;

  for (let i = 0; i < segments.length; i++) {
    const segName = segments[i];

    // Find if node exists under currentParentId (or root if null)
    let node = await prisma.league_nodes.findFirst({
      where: {
        league_id: leagueId,
        parent_id: currentParentId,
        name: { equals: segName },
      },
    });

    if (!node) {
      // Determine level and node_type
      let parentLevel = 0;
      if (currentParentId) {
        const pNode = await prisma.league_nodes.findUnique({
          where: { id: currentParentId },
          select: { level: true },
        });
        parentLevel = pNode?.level ?? 0;
      }

      const nextLevel = currentParentId ? parentLevel + 1 : 0;

      // Infer node_type based on segment name and level
      let nodeType: "tournament" | "gender" | "age_group" | "division" | "group" = "division";
      const segLower = segName.toLowerCase();
      if (/^(girls?|boys?|female|male|coed|men|women)$/i.test(segLower)) {
        nodeType = "gender";
      } else if (/\b(under\s*\d+|\d+u|u-?\d+|\d+\/\d+)\b/i.test(segLower) || /^u\d+/i.test(segLower)) {
        nodeType = "age_group";
      } else if (/\b(group|bracket)\b/i.test(segLower)) {
        nodeType = "group";
      } else if (nextLevel === 0) {
        nodeType = "tournament";
      } else if (nextLevel === 1) {
        nodeType = "gender";
      } else {
        nodeType = "division";
      }

      node = await prisma.league_nodes.create({
        data: {
          league_id: leagueId,
          parent_id: currentParentId,
          name: segName,
          node_type: nodeType,
          level: nextLevel,
        },
      });
    }

    // Ensure league_node_seasons record if seasonId provided
    let nodeSeasonId = node.id;
    if (seasonId) {
      let nodeSeason = await prisma.league_node_seasons.findFirst({
        where: {
          league_node_id: node.id,
          season_id: seasonId,
        },
      });
      if (!nodeSeason) {
        nodeSeason = await prisma.league_node_seasons.create({
          data: {
            league_node_id: node.id,
            season_id: seasonId,
            is_active: true,
          },
        });
      }
      nodeSeasonId = nodeSeason.id;
    }

    createdOrFoundNodes.push({ node, nodeSeasonId });
    currentParentId = node.id;
    lastNode = node;
  }

  const lastEntry = createdOrFoundNodes[createdOrFoundNodes.length - 1];

  revalidatePath("/admin/importer");
  revalidatePath("/leagues");

  return {
    id: lastEntry.nodeSeasonId,
    leagueNodeId: lastNode.id,
    parentId: lastNode.parent_id,
    name: lastNode.name,
    level: lastNode.level,
    allNodes: createdOrFoundNodes.map((item) => ({
      id: item.nodeSeasonId,
      leagueNodeId: item.node.id,
      parentId: item.node.parent_id,
      leagueId: item.node.league_id,
      name: item.node.name,
      level: item.node.level,
    })),
  };
}

/**
 * Server Action: Parse a raw division string into a distinct 4-level hierarchy:
 * Gender (Level 0) -> Age Group (Level 1) -> Division (Level 2) -> Group (Level 3)
 */
export async function resolveOrCreateDivisionHierarchy(
  rawDivisionStr: string,
  leagueId: number,
  seasonId: number
) {
  await verifyAdmin();

  const trimmed = rawDivisionStr.trim();
  if (!trimmed || !leagueId) throw new Error("Raw division string and leagueId required");

  // 1. Gender Extraction
  const genderName = normalizeGender(trimmed);

  // 2. Age Group Extraction (e.g. "Under 13", "U13", "13U")
  let ageName = "U13";
  const ageMatch = trimmed.match(/\b(under\s*\d+|\d+u|u-?\d+)\b/i);
  if (ageMatch) {
    const num = ageMatch[0].match(/\d+/)?.[0];
    if (num) ageName = `Under ${num}`;
  }

  // 3. Group Extraction (e.g. "Group A", "Bracket B")
  let groupName: string | null = null;
  const groupMatch = trimmed.match(/\b(group\s+[a-z0-9]+|bracket\s+[a-z0-9]+)\b/i);
  if (groupMatch) {
    groupName = groupMatch[0].trim();
  }

  // 4. Division Name Extraction (remainder of string after removing gender, age, group)
  let divisionName = trimmed
    .replace(/\b(girls?|boys?|female|male|coed|g\d+|b\d+)\b/gi, "")
    .replace(/\b(under\s*\d+|\d+u|u-?\d+)\b/gi, "")
    .replace(/\b(group\s+[a-z0-9]+|bracket\s+[a-z0-9]+)\b/gi, "")
    .trim();

  if (!divisionName) {
    divisionName = "Division 1";
  }

  // --- BUILD / MATCH ENFORCED SEQUENTIAL HIERARCHY ---

  // Level 0: Gender Node
  let genderNode = await prisma.league_nodes.findFirst({
    where: { league_id: leagueId, node_type: "gender", name: genderName, parent_id: null },
  });
  if (!genderNode) {
    genderNode = await prisma.league_nodes.create({
      data: { league_id: leagueId, name: genderName, node_type: "gender", level: 0 },
    });
  }

  // Level 1: Age Group Node (child of Gender Node)
  let ageNode = await prisma.league_nodes.findFirst({
    where: { league_id: leagueId, node_type: "age_group", name: ageName, parent_id: genderNode.id },
  });
  if (!ageNode) {
    ageNode = await prisma.league_nodes.create({
      data: { league_id: leagueId, name: ageName, node_type: "age_group", level: 1, parent_id: genderNode.id },
    });
  }

  // Level 2: Division Node (child of Age Group Node)
  let divisionNode = await prisma.league_nodes.findFirst({
    where: { league_id: leagueId, node_type: "division", name: divisionName, parent_id: ageNode.id },
  });
  if (!divisionNode) {
    divisionNode = await prisma.league_nodes.create({
      data: { league_id: leagueId, name: divisionName, node_type: "division", level: 2, parent_id: ageNode.id },
    });
  }

  // Level 3: Group Node (child of Division Node, if present)
  let targetNode = divisionNode;
  if (groupName) {
    let groupNode = await prisma.league_nodes.findFirst({
      where: { league_id: leagueId, node_type: "group", name: groupName, parent_id: divisionNode.id },
    });
    if (!groupNode) {
      groupNode = await prisma.league_nodes.create({
        data: { league_id: leagueId, name: groupName, node_type: "group", level: 3, parent_id: divisionNode.id },
      });
    }
    targetNode = groupNode;
  }

  // Ensure League Node Season Record
  let nodeSeason = await prisma.league_node_seasons.findFirst({
    where: { league_node_id: targetNode.id, season_id: seasonId },
  });
  if (!nodeSeason) {
    nodeSeason = await prisma.league_node_seasons.create({
      data: { league_node_id: targetNode.id, season_id: seasonId, is_active: true },
    });
  }

  return {
    leagueNodeId: targetNode.id,
    nodeSeasonId: nodeSeason.id,
  };
}

/**
 * Server Action: Get all schedule games associated with a league or tournament
 */
export async function getLeagueGames(leagueId: number, seasonId?: number) {
  const games = await prisma.games.findMany({
    where: {
      ...(seasonId ? { season_id: seasonId } : {}),
      OR: [
        {
          game_league_nodes: {
            some: {
              league_node_seasons: {
                league_nodes: { league_id: leagueId },
              },
            },
          },
        },
        {
          game_standings_inclusions: {
            some: {
              league_nodes: { league_id: leagueId },
            },
          },
        },
      ],
    },
    include: {
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: {
          teams: { include: { clubs: true } },
        },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: {
          teams: { include: { clubs: true } },
        },
      },
      locations: true,
      locations_sublocations: true,
      game_league_nodes: {
        include: {
          league_node_seasons: {
            include: { league_nodes: true },
          },
        },
      },
    },
    orderBy: [{ start_date: "asc" }, { start_time: "asc" }],
  });

  return games.map((g) => {
    const homeTeam = g.team_seasons_games_home_team_season_idToteam_seasons;
    const awayTeam = g.team_seasons_games_away_team_season_idToteam_seasons;
    const nodeName = g.game_league_nodes[0]?.league_node_seasons?.league_nodes?.name || "General";

    return {
      id: g.id,
      startDate: g.start_date ? `${g.start_date.getUTCFullYear()}-${(g.start_date.getUTCMonth() + 1).toString().padStart(2, "0")}-${g.start_date.getUTCDate().toString().padStart(2, "0")}` : "",
      startTime: g.start_time ? `${g.start_time.getUTCHours().toString().padStart(2, "0")}:${g.start_time.getUTCMinutes().toString().padStart(2, "0")}` : null,
      homeClubName: homeTeam?.teams?.clubs?.name || "",
      homeTeamName: homeTeam?.teams?.team_name || "TBD",
      awayClubName: awayTeam?.teams?.clubs?.name || "",
      awayTeamName: awayTeam?.teams?.team_name || "TBD",
      homeTeamSeasonId: g.home_team_season_id,
      awayTeamSeasonId: g.away_team_season_id,
      locationId: g.location_id,
      locationName: g.locations?.name || "",
      sublocationName: g.locations_sublocations?.name || "",
      gameType: g.game_type,
      status: g.status,
      divisionNodeName: nodeName,
    };
  });
}

/**
 * Server Action: Resolve knockout / playoff placeholder team matches based on group standings
 */
/**
 * Server Action: Preview playoff qualification and knockout seedings without committing writes
 */
export async function previewKnockoutPlaceholders(leagueId: number, seasonId?: number) {
  // 1. Find all group nodes for this league
  const groupNodes = await prisma.league_nodes.findMany({
    where: {
      league_id: leagueId,
      OR: [
        { node_type: "group" },
        { name: { contains: "Group" } },
        { name: { contains: "Pool" } },
      ],
    },
    include: {
      league_node_seasons: {
        include: {
          team_league_enrollments: {
            include: {
              team_seasons: {
                include: { teams: true },
              },
            },
          },
        },
      },
    },
  });

  if (groupNodes.length === 0) {
    return { success: false, message: "No group or pool nodes found for this league." };
  }

  const groupInputs: GroupStandingsInput[] = [];

  for (const node of groupNodes) {
    const lns = seasonId 
      ? node.league_node_seasons.find((s) => s.season_id === seasonId)
      : node.league_node_seasons[0];

    if (!lns) continue;

    const standings = await getTeamSeasonRecords(lns.id);
    const games = await prisma.games.findMany({
      where: {
        game_league_nodes: { some: { league_node_id: node.id } },
        status: "completed",
      },
      include: {
        game_events_major: {
          include: {
            game_events_goals: true,
          },
        },
      },
    });

    const parsedGames = games.map((g) => {
      let homeScore = 0;
      let awayScore = 0;
      g.game_events_major?.forEach((major: any) => {
        major.game_events_goals?.forEach((goal: any) => {
          if (goal.team_season_id === g.home_team_season_id) {
            homeScore++;
          } else {
            awayScore++;
          }
        });
      });
      return {
        id: g.id,
        homeTeamId: g.home_team_season_id,
        awayTeamId: g.away_team_season_id,
        homeScore,
        awayScore,
        status: g.status || "completed",
      };
    });

    groupInputs.push({
      groupId: node.id,
      groupName: node.name,
      standings: standings.map((s, idx) => ({
        rank: idx + 1,
        teamId: s.teamSeasonId,
        teamName: s.teamName,
        clubName: s.clubName,
        gamesPlayed: s.gamesPlayed,
        wins: s.wins,
        losses: s.losses,
        draws: s.draws,
        regWins: 0,
        regLosses: 0,
        otWins: 0,
        otLosses: 0,
        pkWins: 0,
        pkLosses: 0,
        goalsFor: s.goalsFor,
        goalsAgainst: s.goalsAgainst,
        goalDifference: s.goalsFor - s.goalsAgainst,
        points: s.points,
        pointsPerGame: s.gamesPlayed > 0 ? s.points / s.gamesPlayed : 0,
        bonusPoints: s.bonusPoints || 0,
        shutouts: s.shutouts || 0,
        yellowCards: 0,
        redCards: 0,
        disciplinaryPoints: s.disciplinaryPoints || 0,
      })),
      games: parsedGames,
    });
  }

  const allLeagueGames = await prisma.games.findMany({
    where: {
      OR: [
        { season_id: seasonId },
        { game_league_nodes: { some: { league_node_seasons: { league_nodes: { league_id: leagueId } } } } },
      ],
    },
    include: {
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: { teams: true },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: { teams: true },
      },
    },
  });

  const placeholderGames = allLeagueGames
    .filter((g) => {
      const homeName = g.team_seasons_games_home_team_season_idToteam_seasons?.teams?.team_name || "";
      const awayName = g.team_seasons_games_away_team_season_idToteam_seasons?.teams?.team_name || "";
      return isTbdOrSeedTeam(homeName) || isTbdOrSeedTeam(awayName);
    })
    .map((g) => ({
      id: g.id,
      homePlaceholder: g.team_seasons_games_home_team_season_idToteam_seasons?.teams?.team_name || "",
      awayPlaceholder: g.team_seasons_games_away_team_season_idToteam_seasons?.teams?.team_name || "",
    }));

  const qualification = evaluateMultiGroupQualification(
    groupInputs,
    DEFAULT_PLAYOFF_PRESETS.TOP_2_ADVANCE_CROSSOVER,
    placeholderGames,
  );

  return { success: true, qualification };
}

/**
 * Server Action: Resolve knockout / playoff placeholder team matches based on group standings
 */
export async function resolveKnockoutPlaceholders(leagueId: number, seasonId?: number) {
  await verifyAdmin();

  // Run structured multi-group qualification engine first
  const preview = await previewKnockoutPlaceholders(leagueId, seasonId);
  if (!preview.success || !preview.qualification) {
    return { success: false, message: preview.message || "No group nodes found." };
  }

  let resolvedCount = 0;

  // 1. Apply resolutions from the qualification engine
  if (preview.qualification.bracketResolutions && preview.qualification.bracketResolutions.length > 0) {
    for (const res of preview.qualification.bracketResolutions) {
      const updateData: any = {};
      if (res.resolvedHomeTeam) {
        updateData.home_team_season_id = res.resolvedHomeTeam.teamId;
      }
      if (res.resolvedAwayTeam) {
        updateData.away_team_season_id = res.resolvedAwayTeam.teamId;
      }

      if (Object.keys(updateData).length > 0) {
        await prisma.games.update({
          where: { id: res.gameId },
          data: updateData,
        });
        resolvedCount++;
      }
    }
  }

  revalidatePath(`/leagues/${leagueId}`);
  revalidatePath("/admin/leagues");
  return { success: true, resolvedCount, message: `Successfully resolved ${resolvedCount} knockout match slots!` };
}

export async function legacyResolveKnockoutPlaceholders(leagueId: number, seasonId?: number) {
  await verifyAdmin();

  // Find all group nodes for this league
  const groupNodes = await prisma.league_nodes.findMany({
    where: {
      league_id: leagueId,
      OR: [
        { node_type: "group" },
        { name: { contains: "Group" } },
      ],
    },
    include: {
      league_node_seasons: {
        include: {
          team_league_enrollments: {
            include: {
              team_seasons: {
                include: { teams: true },
              },
            },
          },
        },
      },
    },
  });

  if (groupNodes.length === 0) {
    return { success: false, message: "No group nodes found for this league." };
  }

  // Build ranking map for each group
  // e.g. "Group A" -> [1st_team_season_id, 2nd_team_season_id, ...]
  const groupRankings: Record<string, number[]> = {};

  for (const node of groupNodes) {
    const lns = seasonId 
      ? node.league_node_seasons.find((s) => s.season_id === seasonId)
      : node.league_node_seasons[0];

    if (!lns) continue;

    // Get standings for this group node season
    const standings = await getTeamSeasonRecords(lns.id);
    
    // Sort by points DESC, GD DESC, GF DESC
    const sorted = [...standings].sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const gdA = a.goalsFor - a.goalsAgainst;
      const gdB = b.goalsFor - b.goalsAgainst;
      if (gdB !== gdA) return gdB - gdA;
      return b.goalsFor - a.goalsFor;
    });

    groupRankings[node.name.trim().toUpperCase()] = sorted.map((s) => s.teamSeasonId);
  }

  // Find all games for this league that have placeholder teams
  const allLeagueGames = await prisma.games.findMany({
    where: {
      OR: [
        { season_id: seasonId },
        { game_league_nodes: { some: { league_node_seasons: { league_nodes: { league_id: leagueId } } } } },
      ],
    },
    include: {
      team_seasons_games_home_team_season_idToteam_seasons: {
        include: { teams: true },
      },
      team_seasons_games_away_team_season_idToteam_seasons: {
        include: { teams: true },
      },
    },
  });

  let resolvedCount = 0;

  for (const game of allLeagueGames) {
    const homeTeamName = game.team_seasons_games_home_team_season_idToteam_seasons?.teams?.team_name || "";
    const awayTeamName = game.team_seasons_games_away_team_season_idToteam_seasons?.teams?.team_name || "";

    let newHomeId = game.home_team_season_id;
    let newAwayId = game.away_team_season_id;

    // Helper to resolve placeholder string
    const findAdvancingTeam = (name: string): number | null => {
      const clean = name.trim().toUpperCase();
      // Match patterns like "GROUP A #1", "1ST GROUP A", "GROUP B #1", "GROUP A WINNER"
      for (const [groupKey, teamIds] of Object.entries(groupRankings)) {
        if (clean.includes(groupKey)) {
          if (clean.includes("#1") || clean.includes("1ST") || clean.includes("WINNER")) {
            return teamIds[0] || null;
          }
          if (clean.includes("#2") || clean.includes("2ND") || clean.includes("RUNNER")) {
            return teamIds[1] || null;
          }
          if (clean.includes("#3") || clean.includes("3RD")) {
            return teamIds[2] || null;
          }
        }
      }
      return null;
    };

    const resolvedHome = findAdvancingTeam(homeTeamName);
    if (resolvedHome && resolvedHome !== game.home_team_season_id) {
      newHomeId = resolvedHome;
    }

    const resolvedAway = findAdvancingTeam(awayTeamName);
    if (resolvedAway && resolvedAway !== game.away_team_season_id) {
      newAwayId = resolvedAway;
    }

    if (newHomeId !== game.home_team_season_id || newAwayId !== game.away_team_season_id) {
      await prisma.games.update({
        where: { id: game.id },
        data: {
          home_team_season_id: newHomeId,
          away_team_season_id: newAwayId,
        },
      });
      resolvedCount++;
    }
  }

  revalidatePath(`/leagues/${leagueId}`);
  revalidatePath("/admin/leagues");
  return { success: true, resolvedCount, message: `Successfully updated ${resolvedCount} knockout match slots!` };
}


export async function getLeagueStandingsRuleset(leagueId: number) {
  const lId = Number(leagueId);
  const { resolveStandingsRuleset } = await import("@/lib/standings/resolveStandingsRuleset");
  return resolveStandingsRuleset(null, lId);
}

export async function updateLeagueStandingsRuleset(
  leagueId: number,
  standingsRuleset: any | null,
) {
  const { verifyAdmin } = await import("@/lib/auth/auth-utils");
  await verifyAdmin();
  const lId = Number(leagueId);
  if (!lId) throw new Error("League ID required");

  const existing = await prisma.leagues.findUnique({
    where: { id: lId },
    select: { match_rules: true },
  });

  let currentRulesObj: any = {};
  if (existing?.match_rules) {
    try {
      currentRulesObj = JSON.parse(existing.match_rules);
    } catch {}
  }

  if (standingsRuleset) {
    currentRulesObj.standingsRuleset = standingsRuleset;
  } else {
    delete currentRulesObj.standingsRuleset;
  }

  await prisma.leagues.update({
    where: { id: lId },
    data: {
      match_rules: JSON.stringify(currentRulesObj),
    },
  });

  revalidatePath("/admin/leagues");
  revalidatePath("/leagues");
  return { success: true };
}
