"use server";

import prisma from "@/lib/prisma";
import { requireSession, verifyGameAccess } from "../auth/auth-utils";
import { revalidatePath } from "next/cache";
import { safeParseMatchRules, serializeCanonicalMatchRules } from "@/lib/utils/gameRules";

interface GameSettingsInput {
  playersOnField?: number;
  periodCount: number;
  periodDuration: number;
  hasOvertime: boolean;
  overtimePeriods?: number;
  overtimeDuration: number;
  goldenGoal?: boolean;
  tiebreakerMode?: string;
  hasShootout: boolean;
  clockDirection?: string;
  reentryRule?: string;
  maxTotalSubsPerTeam?: number;
  maxSubWindowsPerGame?: number;
  maxSubWindowsPerHalf?: number;
  autoStopClockOnMajorEvent?: boolean;
  mercyRuleGoalDiff?: number;
  mercyRuleRunningClock?: boolean;
}

export async function updateGameSettings(
  gameId: number,
  teamSeasonId: number,
  settings: GameSettingsInput
) {
  // 1. Ensure user is logged in
  await requireSession();

  // 2. Verify user has game access to update match settings
  await verifyGameAccess(gameId, teamSeasonId);

  // Read existing game.match_rules (dedicated JSON column; games.notes is reserved for plain-text notes)
  const existingGame = await prisma.games.findUnique({
    where: { id: gameId },
    select: { match_rules: true },
  });

  const existingRules = safeParseMatchRules(existingGame?.match_rules) || {};
  const mergedRules = {
    ...existingRules,
    ...(typeof settings.playersOnField === "number" ? { playersOnField: settings.playersOnField } : {}),
    ...(settings.reentryRule ? { reentryRule: settings.reentryRule } : {}),
    ...(settings.maxTotalSubsPerTeam !== undefined ? { maxTotalSubsPerTeam: settings.maxTotalSubsPerTeam } : {}),
    ...(settings.maxSubWindowsPerGame !== undefined ? { maxSubWindowsPerGame: settings.maxSubWindowsPerGame } : {}),
    ...(settings.maxSubWindowsPerHalf !== undefined ? { maxSubWindowsPerHalf: settings.maxSubWindowsPerHalf } : {}),
    ...(typeof settings.autoStopClockOnMajorEvent === "boolean"
      ? { autoStopClockOnMajorEvent: settings.autoStopClockOnMajorEvent }
      : {}),
    ...(typeof settings.mercyRuleGoalDiff === "number" ? { mercyRuleGoalDiff: settings.mercyRuleGoalDiff } : {}),
    ...(typeof settings.mercyRuleRunningClock === "boolean"
      ? { mercyRuleRunningClock: settings.mercyRuleRunningClock }
      : {}),
    ...(typeof settings.goldenGoal === "boolean" ? { goldenGoal: settings.goldenGoal } : {}),
    ...(settings.tiebreakerMode ? { tiebreakerMode: settings.tiebreakerMode } : {}),
    ...(typeof settings.overtimePeriods === "number" ? { overtimePeriods: settings.overtimePeriods } : {}),
    ...(settings.clockDirection ? { clockDirection: settings.clockDirection } : {}),
    periodCount: Number(settings.periodCount),
    periodDuration: Number(settings.periodDuration),
    hasOvertime: Boolean(settings.hasOvertime),
    overtimeDuration: Number(settings.overtimeDuration),
    hasShootout: Boolean(settings.hasShootout),
  };

  const matchRulesStr = serializeCanonicalMatchRules(mergedRules);

  // 3. Update the game columns
  await prisma.games.update({
    where: { id: gameId },
    data: {
      default_reg_periods: Number(settings.periodCount),
      period_duration: Number(settings.periodDuration),
      ot_if_tied: Boolean(settings.hasOvertime),
      ot_duration: Number(settings.overtimeDuration),
      so_if_tied: Boolean(settings.hasShootout),
      match_rules: matchRulesStr,
    },
  });

  revalidatePath(`/gamestats/${teamSeasonId}/${gameId}`);
  revalidatePath(`/gamestats/${teamSeasonId}/${gameId}/settings`);

  return { success: true };
}
