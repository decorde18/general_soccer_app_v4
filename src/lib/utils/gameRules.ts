import type { GameSettings, TiebreakerMode } from "@/types/game";

/**
 * Universal System Default Match Settings.
 * Notice: Regulation matches end in a tie by default ("none").
 * Matches DO NOT go to PK shootouts unless explicitly configured by a tournament, league, or node.
 */
export const SYSTEM_DEFAULT_GAME_SETTINGS: GameSettings = {
  playersOnField: 11,
  periodCount: 2,
  periodDuration: 2400, // 40 minutes per half
  hasOvertime: false,
  overtimePeriods: 2,
  overtimeDuration: 600, // 10 minutes per OT period
  goldenGoal: false,
  tiebreakerMode: "none", // Tie by default
  hasShootout: false, // No shootout by default
  clockDirection: "up",
  reentryRule: "unlimited",
  autoStopClockOnMajorEvent: false,
  clockRuleProfile: "USSF",
  mercyRuleGoalDiff: 5,
  mercyRuleRunningClock: false,
};

/**
 * Normalize either canonical snake_case match_rules JSON keys or legacy camelCase keys
 * into Partial<GameSettings>.
 */
export function normalizeMatchRulesObject(obj: Record<string, any>): Partial<GameSettings> {
  const out: Partial<GameSettings> = {};

  const playersOnField = obj.players_on_field ?? obj.playersOnField;
  if (typeof playersOnField === "number") out.playersOnField = playersOnField;

  const periodCount = obj.default_reg_periods ?? obj.periodCount;
  if (typeof periodCount === "number") out.periodCount = periodCount;

  const periodDuration = obj.period_duration ?? obj.periodDuration;
  if (typeof periodDuration === "number") out.periodDuration = periodDuration;

  const clockDirection = obj.clock_direction ?? obj.clockDirection;
  if (clockDirection === "up" || clockDirection === "down") out.clockDirection = clockDirection;

  const autoPause = obj.auto_pause_on_major_event ?? obj.autoStopClockOnMajorEvent;
  if (typeof autoPause === "boolean") out.autoStopClockOnMajorEvent = autoPause;

  const hasOvertime = obj.ot_if_tied ?? obj.hasOvertime;
  if (typeof hasOvertime === "boolean") out.hasOvertime = hasOvertime;

  const hasShootout = obj.so_if_tied ?? obj.hasShootout;
  if (typeof hasShootout === "boolean") out.hasShootout = hasShootout;

  const overtimeDuration = obj.ot_duration ?? obj.overtimeDuration;
  if (typeof overtimeDuration === "number") out.overtimeDuration = overtimeDuration;

  const overtimePeriods = obj.max_ot_periods ?? obj.min_ot_periods ?? obj.overtimePeriods;
  if (typeof overtimePeriods === "number") out.overtimePeriods = overtimePeriods;

  const goldenGoal = obj.golden_goal ?? obj.goldenGoal;
  if (typeof goldenGoal === "boolean") out.goldenGoal = goldenGoal;

  const reentryRule = obj.reentry_rule ?? obj.reentryRule;
  if (typeof reentryRule === "string" && reentryRule.length > 0) {
    out.reentryRule = reentryRule as GameSettings["reentryRule"];
  }

  const maxTotalSubs = obj.max_subs_per_game ?? obj.maxTotalSubsPerTeam;
  if (typeof maxTotalSubs === "number") out.maxTotalSubsPerTeam = maxTotalSubs;

  const maxWinGame = obj.max_sub_windows_per_game ?? obj.maxSubWindowsPerGame;
  if (typeof maxWinGame === "number") out.maxSubWindowsPerGame = maxWinGame;

  const maxWinHalf = obj.max_sub_windows_per_half ?? obj.maxSubWindowsPerHalf;
  if (typeof maxWinHalf === "number") out.maxSubWindowsPerHalf = maxWinHalf;

  if (typeof obj.tiebreakerMode === "string") {
    out.tiebreakerMode = obj.tiebreakerMode as TiebreakerMode;
  }
  if (typeof obj.mercyRuleGoalDiff === "number") out.mercyRuleGoalDiff = obj.mercyRuleGoalDiff;
  if (typeof obj.mercyRuleRunningClock === "boolean") out.mercyRuleRunningClock = obj.mercyRuleRunningClock;
  if (typeof obj.clockRuleProfile === "string") {
    out.clockRuleProfile = obj.clockRuleProfile as GameSettings["clockRuleProfile"];
  }

  return out;
}

/**
 * Serialize Partial<GameSettings> into canonical snake_case match_rules JSON string.
 */
export function serializeCanonicalMatchRules(
  settings?: Record<string, any> | null,
): string | null {
  if (!settings) return null;
  const canonical: Record<string, any> = {};

  const playersOnField = settings.players_on_field ?? settings.playersOnField;
  if (typeof playersOnField === "number") canonical.players_on_field = playersOnField;

  const periodCount = settings.default_reg_periods ?? settings.periodCount;
  if (typeof periodCount === "number") canonical.default_reg_periods = periodCount;

  const periodDuration = settings.period_duration ?? settings.periodDuration;
  if (typeof periodDuration === "number") canonical.period_duration = periodDuration;

  const clockDirection = settings.clock_direction ?? settings.clockDirection;
  if (clockDirection === "up" || clockDirection === "down") canonical.clock_direction = clockDirection;

  const autoPause = settings.auto_pause_on_major_event ?? settings.autoStopClockOnMajorEvent;
  if (typeof autoPause === "boolean") canonical.auto_pause_on_major_event = autoPause;

  const hasOvertime = settings.ot_if_tied ?? settings.hasOvertime;
  if (typeof hasOvertime === "boolean") canonical.ot_if_tied = hasOvertime;

  const hasShootout = settings.so_if_tied ?? settings.hasShootout;
  if (typeof hasShootout === "boolean") canonical.so_if_tied = hasShootout;

  const overtimeDuration = settings.ot_duration ?? settings.overtimeDuration;
  if (typeof overtimeDuration === "number") canonical.ot_duration = overtimeDuration;

  const minOt = settings.min_ot_periods ?? settings.overtimePeriods;
  const maxOt = settings.max_ot_periods ?? settings.overtimePeriods;
  if (typeof minOt === "number") canonical.min_ot_periods = minOt;
  if (typeof maxOt === "number") canonical.max_ot_periods = maxOt;

  const goldenGoal = settings.golden_goal ?? settings.goldenGoal;
  if (typeof goldenGoal === "boolean") canonical.golden_goal = goldenGoal;

  const reentryRule = settings.reentry_rule ?? settings.reentryRule;
  if (typeof reentryRule === "string" && reentryRule.length > 0) canonical.reentry_rule = reentryRule;

  const maxSubsGame = settings.max_subs_per_game ?? settings.maxTotalSubsPerTeam;
  if (maxSubsGame !== undefined) canonical.max_subs_per_game = maxSubsGame ?? null;

  if (settings.max_subs_per_half !== undefined) canonical.max_subs_per_half = settings.max_subs_per_half ?? null;

  const maxWinGame = settings.max_sub_windows_per_game ?? settings.maxSubWindowsPerGame;
  if (maxWinGame !== undefined) canonical.max_sub_windows_per_game = maxWinGame ?? null;

  const maxWinHalf = settings.max_sub_windows_per_half ?? settings.maxSubWindowsPerHalf;
  if (maxWinHalf !== undefined) canonical.max_sub_windows_per_half = maxWinHalf ?? null;

  const presetKey = settings.preset_key ?? (settings.clockRuleProfile ? String(settings.clockRuleProfile).toLowerCase() : undefined);
  if (presetKey !== undefined) canonical.preset_key = presetKey ?? null;

  return Object.keys(canonical).length > 0 ? JSON.stringify(canonical) : null;
}

/**
 * Safely parse match rules JSON string or object into Partial<GameSettings>.
 */
export function safeParseMatchRules(raw: unknown): Partial<GameSettings> | null {
  if (!raw) return null;
  let obj: any = null;
  if (typeof raw === "object") {
    obj = raw;
  } else if (typeof raw === "string") {
    try {
      let parsed = JSON.parse(raw);
      if (typeof parsed === "string") {
        parsed = JSON.parse(parsed);
      }
      if (parsed && typeof parsed === "object") {
        obj = parsed;
      }
    } catch {
      return null;
    }
  }
  if (!obj) return null;
  return normalizeMatchRulesObject(obj);
}

/**
 * Merge an override onto a base set of settings, preserving tiebreaker coherence.
 */
export function mergeGameSettings(
  base: GameSettings,
  overrides?: Partial<GameSettings> | null
): GameSettings {
  if (!overrides) return { ...base };

  const merged: GameSettings = {
    ...base,
    ...overrides,
  };

  // Coherence normalization for tiebreakers:
  if (overrides.tiebreakerMode !== undefined) {
    if (overrides.tiebreakerMode === "none") {
      merged.hasOvertime = false;
      merged.hasShootout = false;
    } else if (overrides.tiebreakerMode === "pk_only") {
      merged.hasOvertime = false;
      merged.hasShootout = true;
    } else if (overrides.tiebreakerMode === "overtime_then_pk") {
      merged.hasOvertime = true;
      merged.hasShootout = overrides.hasShootout !== undefined ? overrides.hasShootout : true;
    }
  } else if (overrides.hasShootout !== undefined || overrides.hasOvertime !== undefined) {
    const hasOt = merged.hasOvertime;
    const hasSo = merged.hasShootout;
    merged.tiebreakerMode = hasOt
      ? "overtime_then_pk"
      : hasSo
      ? "pk_only"
      : "none";
  }

  return merged;
}

/**
 * Infer age-group / format specific sensible defaults from node/division name.
 * e.g. U11 / U12 defaults to 9v9, 30 min halves; U9/U10 to 7v7, 25 min halves.
 */
export function inferRulesFromNodeName(name?: string): Partial<GameSettings> {
  if (!name) return {};
  const lower = name.toLowerCase();

  const inferred: Partial<GameSettings> = {};

  if (
    lower.includes("u9") ||
    lower.includes("u10") ||
    lower.includes("7v7") ||
    lower.includes("7 v 7")
  ) {
    inferred.playersOnField = 7;
    inferred.periodDuration = 1500; // 25 mins
  } else if (
    lower.includes("u11") ||
    lower.includes("u12") ||
    lower.includes("9v9") ||
    lower.includes("9 v 9")
  ) {
    inferred.playersOnField = 9;
    inferred.periodDuration = 1800; // 30 mins
  } else if (lower.includes("u13") || lower.includes("u14")) {
    inferred.playersOnField = 11;
    inferred.periodDuration = 2100; // 35 mins
  } else if (lower.includes("u15") || lower.includes("u16")) {
    inferred.playersOnField = 11;
    inferred.periodDuration = 2400; // 40 mins
  } else if (lower.includes("u17") || lower.includes("u18") || lower.includes("u19")) {
    inferred.playersOnField = 11;
    inferred.periodDuration = 2700; // 45 mins
  }

  // Knockout/tournament node naming hints (e.g. "Shootout", "Playoff", "Finals")
  if (lower.includes("shootout") || lower.includes("pk")) {
    inferred.hasShootout = true;
    inferred.tiebreakerMode = "pk_only";
  }

  // High school / NFHS rules infer automatic clock stoppage, NFHS profile, and duration defaults (40m Varsity vs 30m JV)
  if (
    lower.includes("nfhs") ||
    lower.includes("high school") ||
    lower.includes("highschool") ||
    lower.includes("varsity") ||
    lower.includes("tssaa") ||
    lower.includes(" jv") ||
    lower.startsWith("jv")
  ) {
    inferred.clockRuleProfile = "NFHS";
    inferred.autoStopClockOnMajorEvent = true;
    inferred.mercyRuleGoalDiff = 5;
    inferred.mercyRuleRunningClock = false;

    if (lower.includes("jv") || lower.includes("junior varsity")) {
      inferred.periodDuration = 1800; // 30 mins for JV
    } else {
      inferred.periodDuration = 2400; // 40 mins for Varsity
    }
  }

  return inferred;
}

/**
 * Evaluates whether a game should automatically pause the clock on a major event.
 * Takes into account:
 * 1. base autoStopClockOnMajorEvent setting
 * 2. referee agreement running clock override (mercyRuleRunningClock)
 * 3. NFHS mercy rule goal differential (+5 lead keeps clock running)
 */
export function shouldAutoStopClockOnMajorEvent(game: any): boolean {
  if (!game) return false;
  const baseAutoStop = Boolean(game.settings?.autoStopClockOnMajorEvent);
  if (!baseAutoStop) return false;

  // If manual ref agreement override to keep clock running is active
  if (game.settings?.mercyRuleRunningClock === true) {
    return false;
  }

  // Under NFHS rules, check goal differential (default threshold is 5 goals)
  const threshold = typeof game.settings?.mercyRuleGoalDiff === "number" ? game.settings.mercyRuleGoalDiff : 5;
  if (threshold > 0) {
    const goalDiff = Math.abs((Number(game.goalsFor) || 0) - (Number(game.goalsAgainst) || 0));
    if (goalDiff >= threshold) {
      // Score lead meets or exceeds mercy rule (e.g. +5 goals) -> Clock keeps running!
      return false;
    }
  }

  return true;
}

export interface HierarchyNodeLike {
  id: number;
  name?: string;
  parentId?: number | null;
  leagueId?: number;
  matchRules?: string | null;
}

export interface HierarchyLeagueLike {
  id: number;
  name?: string;
  matchRules?: string | null;
  reg_periods?: number | null;
  period_duration?: number | null;
  ot_if_tied?: boolean | null;
  ot_duration?: number | null;
  so_if_tied?: boolean | null;
}

/**
 * Resolves effective game settings by traversing:
 * System Defaults -> League -> Ancestor Nodes -> Target Node
 */
export function resolveHierarchyGameSettings({
  nodeId,
  allNodes = [],
  leagueId,
  allLeagues = [],
}: {
  nodeId?: number | null;
  allNodes?: HierarchyNodeLike[];
  leagueId?: number | null;
  allLeagues?: HierarchyLeagueLike[];
}): {
  resolvedRules: GameSettings;
  inheritedFrom: { id: number; name: string; type: "node" | "league" | "system" };
  hasCustomOverrides: boolean;
  customNodeOverrides: Partial<GameSettings> | null;
} {
  let resolved: GameSettings = { ...SYSTEM_DEFAULT_GAME_SETTINGS };
  let inheritedFrom: { id: number; name: string; type: "node" | "league" | "system" } = {
    id: 0,
    name: "System Standard",
    type: "system",
  };

  const targetNode = nodeId ? allNodes.find((n) => n.id === nodeId) : null;
  const targetLeagueId = leagueId || targetNode?.leagueId || null;
  const targetLeague = targetLeagueId ? allLeagues.find((l) => l.id === targetLeagueId) : null;

  // 1. League Level
  if (targetLeague) {
    const leagueRules = safeParseMatchRules(targetLeague.matchRules);
    if (leagueRules) {
      resolved = mergeGameSettings(resolved, leagueRules);
      inheritedFrom = {
        id: targetLeague.id,
        name: targetLeague.name || "League",
        type: "league",
      };
    } else {
      // Legacy column fallbacks
      const colOverrides: Partial<GameSettings> = {};
      if (targetLeague.reg_periods) colOverrides.periodCount = targetLeague.reg_periods;
      if (targetLeague.period_duration) colOverrides.periodDuration = targetLeague.period_duration * 60;
      if (targetLeague.ot_if_tied !== null && targetLeague.ot_if_tied !== undefined) {
        colOverrides.hasOvertime = Boolean(targetLeague.ot_if_tied);
      }
      if (targetLeague.ot_duration) colOverrides.overtimeDuration = targetLeague.ot_duration * 60;
      if (targetLeague.so_if_tied !== null && targetLeague.so_if_tied !== undefined) {
        colOverrides.hasShootout = Boolean(targetLeague.so_if_tied);
      }
      if (Object.keys(colOverrides).length > 0) {
        resolved = mergeGameSettings(resolved, colOverrides);
        inheritedFrom = {
          id: targetLeague.id,
          name: targetLeague.name || "League",
          type: "league",
        };
      }
    }
  }

  // 2. Ancestor Nodes Path (from root node down to parent of targetNode)
  if (targetNode) {
    const ancestors: HierarchyNodeLike[] = [];
    let currParentId = targetNode.parentId;
    while (currParentId) {
      const parentNode = allNodes.find((n) => n.id === currParentId);
      if (!parentNode || ancestors.some((a) => a.id === parentNode.id)) break; // cycle protection
      ancestors.unshift(parentNode);
      currParentId = parentNode.parentId;
    }

    for (const ancestor of ancestors) {
      const ancestorRules = safeParseMatchRules(ancestor.matchRules);
      if (ancestorRules && Object.keys(ancestorRules).length > 0) {
        resolved = mergeGameSettings(resolved, ancestorRules);
        inheritedFrom = {
          id: ancestor.id,
          name: ancestor.name || `Node #${ancestor.id}`,
          type: "node",
        };
      }
    }

    // 3. Target Node Overrides
    const nodeRules = safeParseMatchRules(targetNode.matchRules);
    const hasCustomOverrides = Boolean(nodeRules && Object.keys(nodeRules).length > 0);

    if (hasCustomOverrides && nodeRules) {
      resolved = mergeGameSettings(resolved, nodeRules);
      return {
        resolvedRules: resolved,
        inheritedFrom: {
          id: targetNode.id,
          name: targetNode.name || `Node #${targetNode.id}`,
          type: "node",
        },
        hasCustomOverrides: true,
        customNodeOverrides: nodeRules,
      };
    }

    return {
      resolvedRules: resolved,
      inheritedFrom,
      hasCustomOverrides: false,
      customNodeOverrides: null,
    };
  }

  return {
    resolvedRules: resolved,
    inheritedFrom,
    hasCustomOverrides: false,
    customNodeOverrides: null,
  };
}
