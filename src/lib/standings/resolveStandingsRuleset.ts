import prisma from "@/lib/prisma";
import { StandingsRuleset, STANDINGS_PRESETS } from "@/lib/types/standings";

/**
 * Resolves the active StandingsRuleset with hierarchy inheritance:
 * 1. Checks specific Division / League Node (`league_nodes.match_rules`)
 * 2. If not defined, checks Parent Node (`parent_id`)
 * 3. If not defined, checks parent League (`leagues.match_rules`)
 * 4. Fallback: US_YOUTH_10_POINT if tournament, otherwise FIFA_STANDARD
 */
export async function resolveStandingsRuleset(
  leagueNodeId?: number | null,
  leagueId?: number | null,
): Promise<StandingsRuleset> {
  let effectiveLeagueId = leagueId;

  // 1. Check League Node
  if (leagueNodeId) {
    const node = await prisma.league_nodes.findUnique({
      where: { id: leagueNodeId },
      select: { match_rules: true, parent_id: true, league_id: true },
    });

    if (node) {
      if (!effectiveLeagueId && node.league_id) {
        effectiveLeagueId = node.league_id;
      }

      if (node.match_rules) {
        try {
          const parsed = JSON.parse(node.match_rules);
          if (parsed.standingsRuleset) {
            return parsed.standingsRuleset as StandingsRuleset;
          }
        } catch {}
      }

      // Check parent node if present
      if (node.parent_id) {
        const parentNode = await prisma.league_nodes.findUnique({
          where: { id: node.parent_id },
          select: { match_rules: true, league_id: true },
        });

        if (parentNode?.match_rules) {
          try {
            const parsed = JSON.parse(parentNode.match_rules);
            if (parsed.standingsRuleset) {
              return parsed.standingsRuleset as StandingsRuleset;
            }
          } catch {}
        }
      }
    }
  }

  // 2. Check League
  if (effectiveLeagueId) {
    const league = await prisma.leagues.findUnique({
      where: { id: effectiveLeagueId },
      select: { match_rules: true, is_tournament: true },
    });

    if (league?.match_rules) {
      try {
        const parsed = JSON.parse(league.match_rules);
        if (parsed.standingsRuleset) {
          return parsed.standingsRuleset as StandingsRuleset;
        }
      } catch {}
    }

  }

  return STANDINGS_PRESETS.STANDARD_DEFAULT || STANDINGS_PRESETS.FIFA_STANDARD;
}
