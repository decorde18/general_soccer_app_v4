"use server";

import { revalidatePath } from "next/cache";
import { verifyAdmin } from "@/lib/auth/auth-utils";
import prisma from "@/lib/prisma";
import { leagueNodeSchema } from "@/lib/validations/schemas";
import { StandingsRuleset } from "@/lib/types/standings";
import { resolveStandingsRuleset } from "@/lib/standings/resolveStandingsRuleset";

export async function createLeagueNode(data: Record<string, string>) {
  await verifyAdmin();

  const parsed = leagueNodeSchema.parse(data);

  let leagueId = parsed.leagueId;
  let level = 0;

  if (parsed.parentId) {
    const parentNode = await prisma.league_nodes.findUnique({
      where: { id: parsed.parentId },
    });
    if (parentNode) {
      leagueId = parentNode.league_id;
      level = (parentNode.level || 0) + 1;
    }
  }

  if (!leagueId) {
    const firstLeague = await prisma.leagues.findFirst();
    if (!firstLeague) throw new Error("No league exists to attach node to.");
    leagueId = firstLeague.id;
  }

  let displayOrder = parsed.displayOrder || 0;
  if (!displayOrder) {
    const siblingsCount = await prisma.league_nodes.count({
      where: {
        league_id: leagueId,
        parent_id: parsed.parentId || null,
      },
    });
    displayOrder = (siblingsCount + 1) * 10;
  }

  const node = await prisma.league_nodes.create({
    data: {
      league_id: leagueId,
      parent_id: parsed.parentId,
      name: parsed.name,
      node_type: parsed.nodeType,
      level: level,
      display_order: displayOrder,
      match_rules: parsed.matchRules || null,
    },
  });

  revalidatePath("/admin/leagues");
  return node;
}

export async function updateLeagueNode(id: unknown, data: Record<string, string>) {
  await verifyAdmin();
  const numId = Number(id);
  if (!numId) throw new Error("ID required");

  const parsed = leagueNodeSchema.partial().parse(data);

  let level: number | undefined = undefined;
  let targetLeagueId: number | null | undefined = parsed.leagueId;

  if (parsed.parentId !== undefined) {
    if (parsed.parentId) {
      const parentNode = await prisma.league_nodes.findUnique({
        where: { id: parsed.parentId },
      });
      if (parentNode) {
        level = (parentNode.level || 0) + 1;
        targetLeagueId = parentNode.league_id;
      }
    } else {
      level = 0;
    }
  }

  await prisma.league_nodes.update({
    where: { id: numId },
    data: {
      ...(targetLeagueId ? { league_id: targetLeagueId } : {}),
      parent_id: parsed.parentId !== undefined ? parsed.parentId : undefined,
      name: parsed.name,
      node_type: parsed.nodeType,
      ...(level !== undefined ? { level } : {}),
      ...(parsed.displayOrder !== undefined ? { display_order: parsed.displayOrder } : {}),
      ...(parsed.matchRules !== undefined ? { match_rules: parsed.matchRules } : {}),
    },
  });

  revalidatePath("/admin/leagues");
}

export async function updateLeagueNodeMatchRules(nodeId: number, rules: any | null) {
  await verifyAdmin();
  const numId = Number(nodeId);
  if (!numId) throw new Error("Node ID required");

  const serialized = rules && Object.keys(rules).length > 0 ? JSON.stringify(rules) : null;

  await prisma.league_nodes.update({
    where: { id: numId },
    data: {
      match_rules: serialized,
    },
  });

  revalidatePath("/admin/leagues");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function deleteLeagueNode(id: unknown) {
  await verifyAdmin();
  const numId = Number(id);
  if (!numId) throw new Error("ID required");

  await prisma.league_nodes.delete({
    where: { id: numId },
  });

  revalidatePath("/admin/leagues");
}


export async function getLeagueNodeStandingsRuleset(nodeId: number): Promise<StandingsRuleset> {
  const numId = Number(nodeId);
  return resolveStandingsRuleset(numId);
}

export async function updateLeagueNodeStandingsRuleset(
  nodeId: number,
  standingsRuleset: StandingsRuleset | null,
) {
  await verifyAdmin();
  const numId = Number(nodeId);
  if (!numId) throw new Error("Node ID required");

  const existingNode = await prisma.league_nodes.findUnique({
    where: { id: numId },
    select: { match_rules: true },
  });

  let currentRulesObj: any = {};
  if (existingNode?.match_rules) {
    try {
      currentRulesObj = JSON.parse(existingNode.match_rules);
    } catch {}
  }

  if (standingsRuleset) {
    currentRulesObj.standingsRuleset = standingsRuleset;
  } else {
    delete currentRulesObj.standingsRuleset;
  }

  const serialized = Object.keys(currentRulesObj).length > 0 ? JSON.stringify(currentRulesObj) : null;

  await prisma.league_nodes.update({
    where: { id: numId },
    data: {
      match_rules: serialized,
    },
  });

  revalidatePath("/admin/leagues");
  revalidatePath("/leagues");
  return { success: true };
}

export async function applyStandingsRulesetToAllSubnodes(
  leagueId: number,
  standingsRuleset: StandingsRuleset,
) {
  await verifyAdmin();
  const lId = Number(leagueId);
  if (!lId) throw new Error("League ID required");

  // Also update parent league
  const existingLeague = await prisma.leagues.findUnique({
    where: { id: lId },
    select: { match_rules: true },
  });
  let leagueRulesObj: any = {};
  if (existingLeague?.match_rules) {
    try {
      leagueRulesObj = JSON.parse(existingLeague.match_rules);
    } catch {}
  }
  leagueRulesObj.standingsRuleset = standingsRuleset;

  await prisma.leagues.update({
    where: { id: lId },
    data: {
      match_rules: JSON.stringify(leagueRulesObj),
    },
  });

  // Fetch all nodes belonging to this league
  const nodes = await prisma.league_nodes.findMany({
    where: { league_id: lId },
    select: { id: true, match_rules: true },
  });

  for (const node of nodes) {
    let nodeRulesObj: any = {};
    if (node.match_rules) {
      try {
        nodeRulesObj = JSON.parse(node.match_rules);
      } catch {}
    }
    nodeRulesObj.standingsRuleset = standingsRuleset;
    await prisma.league_nodes.update({
      where: { id: node.id },
      data: {
        match_rules: JSON.stringify(nodeRulesObj),
      },
    });
  }

  revalidatePath("/admin/leagues");
  revalidatePath("/leagues");
  return { success: true, count: nodes.length };
}
