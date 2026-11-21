// stores/gameSubsStore.ts
// Substitution management - creating, confirming, updating, canceling subs
// ACTUAL FIX: Don't call updateAllSubStatuses after creating subs - it overwrites our changes!

import { create } from "zustand";
import useGamePlayersStore, {
  type Player,
  type SubStatus,
} from "./gamePlayersStore";
import { apiFetch } from "@/app/api/fetcher";
import useGameStore from "./gameStore";
import { saveGameCache, enqueueOfflineAction } from "@/lib/offline/offlineSync";
import { toast } from "sonner";
import { calculateSubWindowsUsed } from "@/lib/utils/subRules";

// ==================== TYPES ====================

/**
 * Row shape for the `game_subs` table, as returned by the API.
 */
export interface GameSub {
  id: string | number;
  game_id: string | number;
  in_player_id: string | number | null;
  out_player_id: string | number | null;
  /** Game time (seconds) the sub was confirmed at, or null if still pending */
  sub_time: number | null;
  period: number;
  gk_sub: 0 | 1;
  is_swap: 0 | 1;
  is_halftime?: boolean;
  is_break?: boolean;
}

/** Partial update payload for updatePendingSub */
export type GameSubUpdate = Partial<
  Pick<
    GameSub,
    "in_player_id" | "out_player_id" | "sub_time" | "gk_sub" | "is_swap" | "period"
  >
>;

/**
 * Normalized pending-sub shape used by the UI (as opposed to the raw
 * snake_case GameSub row).
 */
export interface PendingSub {
  subId: string | number;
  inPlayerId: string | number | null;
  outPlayerId: string | number | null;
  gkSub: boolean;
  isSwap?: boolean;
  period?: number;
  isComplete: boolean;
}

export interface ConfirmAllResult {
  confirmed: number;
  errors?: string[];
  pending?: number;
}

export interface ConfirmSubOptions {
  overrideTime?: number;
  overridePeriod?: number;
  isBreak?: boolean;
}

export interface GameSubsState {
  // ---- helpers ----
  getCurrentGoalkeeper: () => Promise<Player | null | undefined>;
  isCurrentGoalkeeper: (playerId: string | number) => Promise<boolean>;
  isGkSubstitution: (
    inPlayerId: string | number | null,
    outPlayerId: string | number | null,
  ) => Promise<boolean>;
  isBothOnField: (
    inPlayerId: string | number | null,
    outPlayerId: string | number | null,
  ) => boolean;

  // ---- pending sub queries ----
  getPendingSubs: () => Promise<PendingSub[]>;
  getPendingSubsSync: () => PendingSub[];

  // ---- mutations ----
  createPendingSub: (
    inPlayerId?: string | number | null,
    outPlayerId?: string | number | null,
    isGkSub?: boolean,
    isSwap?: boolean,
  ) => Promise<GameSub | null>;
  updatePendingSub: (
    subId: string | number,
    updates: GameSubUpdate,
  ) => Promise<GameSub | null>;
  confirmSub: (
    subId: string | number,
    options?: ConfirmSubOptions,
  ) => Promise<void>;
  confirmAllPendingSubs: (
    options?: ConfirmSubOptions,
  ) => Promise<ConfirmAllResult>;
  cancelSub: (subId: string | number) => Promise<void>;
  clearAllPendingSubs: (gameId?: string | number) => Promise<void>;
}

/**
 * Derives the pending subStatus for a player from their pending ins/outs.
 */
function computeSubStatus(
  pendingInsCount: number,
  pendingOutsCount: number,
): SubStatus | null {
  if (pendingInsCount > 0 && pendingOutsCount > 0) return "pendingBoth";
  if (pendingInsCount > 0) return "pendingIn";
  if (pendingOutsCount > 0) return "pendingOut";
  return null;
}

const useGameSubsStore = create<GameSubsState>()((set, get) => ({
  // ==================== HELPER FUNCTIONS ====================

  /**
   * Determines who the current goalkeeper is based on:
   * 1. Most recent CONFIRMED gk_sub (gk_sub=1 AND sub_time IS NOT NULL)
   * 2. OR player with gameStatus='goalkeeper' if no GK subs have been confirmed
   *
   * IMPORTANT: gameStatus never changes during the game - it reflects lineup only.
   * GK subs during the game override the starting GK.
   */
  getCurrentGoalkeeper: async () => {
    const gameId = useGameStore.getState().game?.game_id;
    if (!gameId) return null;

    try {
      // Fetch all CONFIRMED GK subs (sub_time IS NOT NULL)
      const confirmedGkSubs = await apiFetch<GameSub[]>(
        "game_subs",
        "GET",
        null,
        null,
        {
          filters: {
            game_id: gameId,
            gk_sub: 1,
            sub_time_is_not_null: true,
          },
        },
      );

      // If there are confirmed GK subs, find the most recent one
      if (confirmedGkSubs && confirmedGkSubs.length > 0) {
        // Sort by sub_time descending to get most recent
        const mostRecentGkSub = [...confirmedGkSubs].sort(
          (a, b) => (b.sub_time ?? 0) - (a.sub_time ?? 0),
        )[0];

        // The IN player from the most recent GK sub is the current GK
        const players = useGamePlayersStore.getState().players;
        const currentGk = players.find(
          (p) => p.playerGameId === mostRecentGkSub.in_player_id,
        );

        if (currentGk) {
          return currentGk;
        }
      }

      // If no confirmed GK subs, use the starting GK (gameStatus='goalkeeper')
      const players = useGamePlayersStore.getState().players;
      const startingGk = players.find((p) => p.gameStatus === "goalkeeper");

      return startingGk;
    } catch (error) {
      console.error("Error finding current goalkeeper:", error);

      // Fallback to gameStatus check
      const players = useGamePlayersStore.getState().players;
      return players.find((p) => p.gameStatus === "goalkeeper");
    }
  },

  /**
   * Checks if a player is currently the goalkeeper
   */
  isCurrentGoalkeeper: async (playerId) => {
    const currentGk = await get().getCurrentGoalkeeper();
    return currentGk?.id === playerId;
  },

  /**
   * Determines if this is a GK sub based on players involved
   */
  isGkSubstitution: async (inPlayerId, outPlayerId) => {
    if (!inPlayerId && !outPlayerId) return false;

    const players = useGamePlayersStore.getState().players;

    const inPlayer = inPlayerId
      ? players.find((p) => Number(p.playerGameId) === Number(inPlayerId))
      : null;
    const outPlayer = outPlayerId
      ? players.find((p) => Number(p.playerGameId) === Number(outPlayerId))
      : null;

    // Check if either player is the current GK
    const currentGk = await get().getCurrentGoalkeeper();
    const involvesCurrentGk = Boolean(
      currentGk &&
      (inPlayer?.id === currentGk.id || outPlayer?.id === currentGk.id),
    );

    return involvesCurrentGk;
  },

  /**
   * Checks if both players in a sub are currently on field
   */
  isBothOnField: (inPlayerId, outPlayerId) => {
    const players = useGamePlayersStore.getState().players;

    const inPlayer = inPlayerId
      ? players.find((p) => Number(p.playerGameId) === Number(inPlayerId))
      : null;
    const outPlayer = outPlayerId
      ? players.find((p) => Number(p.playerGameId) === Number(outPlayerId))
      : null;

    const inOnField =
      inPlayer?.fieldStatus === "onField" ||
      inPlayer?.fieldStatus === "onFieldGk";
    const outOnField =
      outPlayer?.fieldStatus === "onField" ||
      outPlayer?.fieldStatus === "onFieldGk";

    return Boolean(inOnField && outOnField);
  },

  // ==================== PENDING SUB QUERIES ====================

  getPendingSubs: async () => {
    const gameId = useGameStore.getState().game?.game_id;
    if (!gameId) return [];

    try {
      const pendingSubs = await apiFetch<GameSub[]>(
        "game_subs",
        "GET",
        null,
        null,
        {
          filters: { game_id: gameId, sub_time_is_null: true },
        },
      );
      return pendingSubs.map((sub) => ({
        subId: sub.id,
        inPlayerId: sub.in_player_id,
        outPlayerId: sub.out_player_id,
        gkSub: sub.gk_sub === 1,
        period: sub.period,
        isComplete: sub.in_player_id !== null && sub.out_player_id !== null,
      }));
    } catch (error) {
      console.error("Error fetching pending subs:", error);
      return [];
    }
  },

  getPendingSubsSync: () => {
    const allSubs: PendingSub[] = [];
    const seenSubIds = new Set<string | number>();
    const players = useGamePlayersStore.getState().players;

    players.forEach((player) => {
      (player.ins || []).forEach((sub) => {
        if (sub.gameTime === null) {
          const existing = allSubs.find((s) => String(s.subId) === String(sub.subId));
          if (existing) {
            existing.inPlayerId = player.playerGameId;
          } else if (!seenSubIds.has(String(sub.subId))) {
            seenSubIds.add(String(sub.subId));
            allSubs.push({
              subId: sub.subId,
              inPlayerId: player.playerGameId,
              outPlayerId: null,
              gkSub: sub.gkSub,
              isComplete: false,
            });
          }
        }
      });

      (player.outs || []).forEach((sub) => {
        if (sub.gameTime === null) {
          const existing = allSubs.find((s) => String(s.subId) === String(sub.subId));
          if (existing) {
            existing.outPlayerId = player.playerGameId;
          } else if (!seenSubIds.has(String(sub.subId))) {
            seenSubIds.add(String(sub.subId));
            allSubs.push({
              subId: sub.subId,
              inPlayerId: null,
              outPlayerId: player.playerGameId,
              gkSub: sub.gkSub,
              isComplete: false,
            });
          }
        }
      });
    });

    return allSubs.map((sub) => ({
      ...sub,
      isComplete: sub.inPlayerId !== null && sub.outPlayerId !== null,
    }));
  },

  // ==================== CREATE PENDING SUB (FIXED) ====================

  createPendingSub: async (
    inPlayerId = null,
    outPlayerId = null,
    isGkSub = false,
  ) => {
    const gameId = useGameStore.getState().game?.game_id;
    if (!gameId) {
      console.error("No active game");
      return null;
    }

    const tempSubId = `temp_sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const playersStore = useGamePlayersStore.getState();
    const calculateFieldStatus = playersStore.calculateFieldStatus;

    // 1. SYNCHRONOUS OPTIMISTIC UPDATE (0ms lag - changes UI to pending INSTANTLY)
    playersStore.setPlayers(
      playersStore.players.map((player) => {
        let updatedPlayer: Player = { ...player };

        // Add to ins
        if (inPlayerId && Number(player.playerGameId) === Number(inPlayerId)) {
          updatedPlayer = {
            ...updatedPlayer,
            ins: [
              ...(player.ins || []),
              { gameTime: null, subId: tempSubId, gkSub: isGkSub },
            ],
          };
        }

        // Add to outs
        if (outPlayerId && Number(player.playerGameId) === Number(outPlayerId)) {
          updatedPlayer = {
            ...updatedPlayer,
            outs: [
              ...(player.outs || []),
              { gameTime: null, subId: tempSubId, gkSub: isGkSub },
            ],
          };
        }

        // Calculate subStatus for this player
        const pendingIns = (updatedPlayer.ins || []).filter(
          (s) => s.gameTime === null,
        );
        const pendingOuts = (updatedPlayer.outs || []).filter(
          (s) => s.gameTime === null,
        );

        const subStatus = computeSubStatus(
          pendingIns.length,
          pendingOuts.length,
        );

        const hasChanged =
          updatedPlayer.ins !== player.ins ||
          updatedPlayer.outs !== player.outs;

        return {
          ...updatedPlayer,
          subStatus,
          fieldStatus: hasChanged
            ? calculateFieldStatus(updatedPlayer)
            : player.fieldStatus,
        };
      }),
    );

    // Also update gameStore.game.pendingSubs synchronously
    const tempSubObj: any = {
      id: tempSubId,
      game_id: gameId,
      in_player_id: inPlayerId,
      out_player_id: outPlayerId,
      sub_time: null,
      period: useGameStore.getState().getCurrentPeriodNumber(),
      gk_sub: isGkSub ? 1 : 0,
    };
    const currentPending = useGameStore.getState().game?.pendingSubs || [];
    useGameStore.getState().updateGame({
      pendingSubs: [...currentPending, tempSubObj] as any,
    });

    // 2. BACKGROUND SERVER PERSISTENCE (Non-blocking)
    try {
      // Auto-detect if this is a GK sub if not already specified
      if (!isGkSub && (inPlayerId || outPlayerId)) {
        isGkSub = await get().isGkSubstitution(inPlayerId, outPlayerId);
      }

      const sub = await apiFetch<GameSub>("game_subs", "POST", {
        game_id: gameId,
        in_player_id: inPlayerId,
        out_player_id: outPlayerId,
        sub_time: null,
        period: useGameStore.getState().getCurrentPeriodNumber(),
        gk_sub: isGkSub ? 1 : 0,
      });

      if (sub?.id) {
        // Replace tempSubId with real sub.id in playersStore and gameStore
        const latestPlayers = useGamePlayersStore.getState().players;
        useGamePlayersStore.getState().setPlayers(
          latestPlayers.map((player) => ({
            ...player,
            ins: (player.ins || []).map((i) => (i.subId === tempSubId ? { ...i, subId: sub.id, gkSub: isGkSub } : i)),
            outs: (player.outs || []).map((o) => (o.subId === tempSubId ? { ...o, subId: sub.id, gkSub: isGkSub } : o)),
          }))
        );

        const latestPending = useGameStore.getState().game?.pendingSubs || [];
        useGameStore.getState().updateGame({
          pendingSubs: latestPending.map((s) => (s.id === tempSubId ? sub : s)) as any,
        });

        return sub;
      }
    } catch (error) {
      console.error("Error creating pending sub on server:", error);
    }
    return tempSubObj;
  },

  // ==================== UPDATE PENDING SUB ====================

  updatePendingSub: async (subId, updates) => {
    try {
      const currentSubs = await apiFetch<GameSub[] | GameSub>(
        "game_subs",
        "GET",
        null,
        null,
        {
          filters: { id: subId },
        },
      );
      const currentSub = Array.isArray(currentSubs)
        ? currentSubs[0]
        : currentSubs;

      if (!currentSub) {
        console.error("Sub not found");
        return null;
      }

      const newInPlayerId = updates.in_player_id ?? currentSub.in_player_id;
      const newOutPlayerId = updates.out_player_id ?? currentSub.out_player_id;

      // Prevent queuing the same player twice across pending substitutions
      const otherPending = get()
        .getPendingSubsSync()
        .filter((s) => String(s.subId) !== String(subId));
      if (otherPending.some((s) => Number(s.outPlayerId) === Number(newOutPlayerId))) {
        throw new Error("Player is already scheduled to sub out in another pending substitution.");
      }
      if (otherPending.some((s) => Number(s.inPlayerId) === Number(newInPlayerId))) {
        throw new Error("Player is already scheduled to sub in in another pending substitution.");
      }

      // Auto-detect if this should be a GK sub
      const shouldBeGkSub = await get().isGkSubstitution(
        newInPlayerId,
        newOutPlayerId,
      );

      // Update gk_sub flag
      updates.gk_sub = shouldBeGkSub ? 1 : 0;

      // Update in database
      await apiFetch(`game_subs?id=${subId}`, "PUT", updates);

      // Fetch the updated sub
      const updatedSubs = await apiFetch<GameSub[] | GameSub>(
        "game_subs",
        "GET",
        null,
        null,
        {
          filters: { id: subId },
        },
      );
      const updatedSub = Array.isArray(updatedSubs)
        ? updatedSubs[0]
        : updatedSubs;

      if (!updatedSub) {
        console.error("No sub found after update");
        return null;
      }

      const playersStore = useGamePlayersStore.getState();
      const calculateFieldStatus = playersStore.calculateFieldStatus;

      // Update in ONE operation to avoid race conditions
      playersStore.setPlayers(
        playersStore.players.map((player) => {
          let updatedPlayer: Player = { ...player };

          // Remove old sub from all players
          updatedPlayer = {
            ...updatedPlayer,
            ins: (player.ins || []).filter((s) => s.subId !== subId),
            outs: (player.outs || []).filter((s) => s.subId !== subId),
          };

          // Add updated sub to appropriate players
          if (
            updatedSub.in_player_id &&
            Number(player.playerGameId) === Number(updatedSub.in_player_id)
          ) {
            updatedPlayer.ins = [
              ...updatedPlayer.ins,
              {
                gameTime: updatedSub.sub_time,
                subId: updatedSub.id,
                gkSub: updatedSub.gk_sub === 1,
              },
            ];
          }

          if (
            updatedSub.out_player_id &&
            Number(player.playerGameId) === Number(updatedSub.out_player_id)
          ) {
            updatedPlayer.outs = [
              ...updatedPlayer.outs,
              {
                gameTime: updatedSub.sub_time,
                subId: updatedSub.id,
                gkSub: updatedSub.gk_sub === 1,
              },
            ];
          }

          // Calculate subStatus
          const pendingIns = updatedPlayer.ins.filter(
            (s) => s.gameTime === null,
          );
          const pendingOuts = updatedPlayer.outs.filter(
            (s) => s.gameTime === null,
          );

          const subStatus = computeSubStatus(
            pendingIns.length,
            pendingOuts.length,
          );

          return {
            ...updatedPlayer,
            subStatus,
            fieldStatus: calculateFieldStatus(updatedPlayer),
          };
        }),
      );

      // ❌ DO NOT CALL updateAllSubStatuses
      // await playersStore.updateAllSubStatuses(gameStore.getState().game?.game_id);

      return updatedSub;
    } catch (error) {
      console.error("Error updating pending sub:", error);
      return null;
    }
  },

  // ==================== CONFIRM SUB ====================

  confirmSub: async (subId, options) => {
    const gameStore = useGameStore.getState();
    const gameStage = gameStore.getGameStage();
    const isBreakSub = options?.isBreak ?? (
      gameStage === gameStore.GAME_STAGES.BETWEEN_PERIODS ||
      gameStage === gameStore.GAME_STAGES.BEFORE_START
    );
    const gameTime = options?.overrideTime !== undefined ? options.overrideTime : gameStore.getGameTime();
    const subPeriod = options?.overridePeriod !== undefined ? options.overridePeriod : (gameStore.getCurrentPeriodNumber() || 1);

    // Guard sub window limits if not a break sub
    if (!isBreakSub) {
      const settings = gameStore.game?.settings;
      const maxGame = settings?.maxSubWindowsPerGame;
      const maxHalf = settings?.maxSubWindowsPerHalf;
      if (maxGame || maxHalf) {
        const currentSubs = gameStore.game?.gameSubs || [];
        const windowsGameUsed = calculateSubWindowsUsed(currentSubs);
        const windowsHalfUsed = calculateSubWindowsUsed(currentSubs, subPeriod);

        const wouldBeNewHalfWindow = calculateSubWindowsUsed([...currentSubs, { period: subPeriod, sub_time: gameTime }], subPeriod) > windowsHalfUsed;
        const wouldBeNewGameWindow = calculateSubWindowsUsed([...currentSubs, { period: subPeriod, sub_time: gameTime }]) > windowsGameUsed;

        if (maxHalf && windowsHalfUsed >= maxHalf && wouldBeNewHalfWindow) {
          toast.error(`Maximum substitution windows reached for this half (${windowsHalfUsed}/${maxHalf} used)`);
          return;
        }
        if (maxGame && windowsGameUsed >= maxGame && wouldBeNewGameWindow) {
          toast.error(`Maximum substitution windows reached for this game (${windowsGameUsed}/${maxGame} used)`);
          return;
        }
      }
    }

    const playersStore = useGamePlayersStore.getState();
    const calculateFieldStatus = playersStore.calculateFieldStatus;

    // 1. SYNCHRONOUS OPTIMISTIC UPDATE (0ms Delay)
    playersStore.setPlayers(
      playersStore.players.map((player) => {
        const updatedIns = (player.ins || []).map((s) =>
          String(s.subId) === String(subId) ? { ...s, gameTime, period: subPeriod } : s,
        );

        const updatedOuts = (player.outs || []).map((s) =>
          String(s.subId) === String(subId) ? { ...s, gameTime, period: subPeriod } : s,
        );

        const hasUpdatedIn = updatedIns.some(
          (s) => String(s.subId) === String(subId) && s.gameTime !== null,
        );
        const hasUpdatedOut = updatedOuts.some(
          (s) => String(s.subId) === String(subId) && s.gameTime !== null,
        );

        if (hasUpdatedIn || hasUpdatedOut) {
          const matchingInSub = updatedIns.find((s) => String(s.subId) === String(subId));
          const matchingOutSub = updatedOuts.find((s) => String(s.subId) === String(subId));
          const isGkSub = Boolean(matchingInSub?.gkSub || matchingOutSub?.gkSub);

          let newGameStatus = player.gameStatus;
          if (hasUpdatedIn && isGkSub) {
            newGameStatus = "goalkeeper";
          } else if (hasUpdatedOut && isGkSub && player.gameStatus === "goalkeeper") {
            newGameStatus = player.started ? "starter" : "dressed";
          }

          const updatedPlayer: Player = {
            ...player,
            gameStatus: newGameStatus,
            ins: updatedIns,
            outs: updatedOuts,
          };

          const pendingIns = updatedIns.filter((s) => s.gameTime === null);
          const pendingOuts = updatedOuts.filter((s) => s.gameTime === null);

          const subStatus = computeSubStatus(
            pendingIns.length,
            pendingOuts.length,
          );

          return {
            ...updatedPlayer,
            subStatus,
            fieldStatus: calculateFieldStatus(updatedPlayer),
          };
        }

        return player;
      }),
    );

    // Recalculate plus/minus immediately
    const targetGameId = gameStore.game?.game_id || gameStore.game?.id;
    if (targetGameId) {
      playersStore.calculateAndUpdatePlusMinus(targetGameId);
    }

    // Lookup sub details to update gameStore.gameSubs
    const currentPending = gameStore.game?.pendingSubs || [];
    const targetPendingSub = currentPending.find((s) => String(s.id) === String(subId));
    const inPlayer = playersStore.players.find((p) => (p.ins || []).some((s) => String(s.subId) === String(subId)));
    const outPlayer = playersStore.players.find((p) => (p.outs || []).some((s) => String(s.subId) === String(subId)));

    const inPlayerId = targetPendingSub?.in_player_id ?? (inPlayer?.playerGameId || null);
    const outPlayerId = targetPendingSub?.out_player_id ?? (outPlayer?.playerGameId || null);
    const isGk = Boolean(targetPendingSub?.gk_sub || inPlayer?.gameStatus === "goalkeeper" || outPlayer?.gameStatus === "goalkeeper");

    const confirmedSub: any = {
      id: subId,
      game_id: targetGameId || 0,
      in_player_id: inPlayerId,
      out_player_id: outPlayerId,
      sub_time: gameTime,
      period: subPeriod,
      gk_sub: isGk ? 1 : 0,
      is_swap: (targetPendingSub as any)?.is_swap ? 1 : 0,
      is_halftime: isBreakSub,
      is_break: isBreakSub,
    };

    // Update pendingSubs and gameSubs in gameStore
    const updatedPending = currentPending.filter((s) => String(s.id) !== String(subId));
    const currentConfirmed = gameStore.game?.gameSubs || [];
    const existingIndex = currentConfirmed.findIndex((s) => String(s.id) === String(subId));
    let updatedGameSubs: any[];
    if (existingIndex >= 0) {
      updatedGameSubs = currentConfirmed.map((s, idx) =>
        idx === existingIndex ? { ...s, ...confirmedSub } : s
      );
    } else {
      updatedGameSubs = [...currentConfirmed, confirmedSub];
    }

    gameStore.updateGame({
      pendingSubs: updatedPending as any,
      gameSubs: updatedGameSubs,
    });

    // Save instant cache snapshot to localStorage
    if (gameStore.game) {
      saveGameCache(
        gameStore.game.game_id || gameStore.game.id || "",
        useGameStore.getState().game,
        useGamePlayersStore.getState().players
      );
    }

    // 2. BACKGROUND SERVER PERSISTENCE (Non-blocking)
    if (!String(subId).startsWith("temp_")) {
      apiFetch(`game_subs?id=${subId}`, "PUT", {
        sub_time: gameTime,
        period: subPeriod,
      }).catch((error) => {
        console.warn("Background sub confirmation error, queued for sync:", error);
        enqueueOfflineAction("substitution", `game_subs?id=${subId}`, "PUT", {
          sub_time: gameTime,
          period: subPeriod,
        });
      });
    }
  },

  // ==================== CONFIRM ALL PENDING SUBS ====================

  confirmAllPendingSubs: async (options) => {
    const gameStore = useGameStore.getState();
    const pendingSubs = get().getPendingSubsSync();

    if (pendingSubs.length === 0) {
      return { confirmed: 0, errors: [] };
    }

    const gameStage = gameStore.getGameStage();
    const isBreakSub = options?.isBreak ?? (
      gameStage === gameStore.GAME_STAGES.BETWEEN_PERIODS ||
      gameStage === gameStore.GAME_STAGES.BEFORE_START
    );
    const batchTime = options?.overrideTime !== undefined ? options.overrideTime : gameStore.getGameTime();
    const batchPeriod = options?.overridePeriod !== undefined ? options.overridePeriod : (gameStore.getCurrentPeriodNumber() || 1);

    // Guard sub window limits if not a break sub
    if (!isBreakSub) {
      const settings = gameStore.game?.settings;
      const maxGame = settings?.maxSubWindowsPerGame;
      const maxHalf = settings?.maxSubWindowsPerHalf;
      if (maxGame || maxHalf) {
        const currentSubs = gameStore.game?.gameSubs || [];
        const windowsGameUsed = calculateSubWindowsUsed(currentSubs);
        const windowsHalfUsed = calculateSubWindowsUsed(currentSubs, batchPeriod);

        const wouldBeNewHalfWindow = calculateSubWindowsUsed([...currentSubs, { period: batchPeriod, sub_time: batchTime }], batchPeriod) > windowsHalfUsed;
        const wouldBeNewGameWindow = calculateSubWindowsUsed([...currentSubs, { period: batchPeriod, sub_time: batchTime }]) > windowsGameUsed;

        if (maxHalf && windowsHalfUsed >= maxHalf && wouldBeNewHalfWindow) {
          toast.error(`Maximum substitution windows reached for this half (${windowsHalfUsed}/${maxHalf} used)`);
          return { confirmed: 0, errors: ["Max windows reached for half"] };
        }
        if (maxGame && windowsGameUsed >= maxGame && wouldBeNewGameWindow) {
          toast.error(`Maximum substitution windows reached for this game (${windowsGameUsed}/${maxGame} used)`);
          return { confirmed: 0, errors: ["Max windows reached for game"] };
        }
      }
    }

    const subIds = pendingSubs.map((sub) => sub.subId);

    // Confirm all pending subs in this batch with shared timestamp and period
    for (const id of subIds) {
      await get().confirmSub(id, {
        overrideTime: batchTime,
        overridePeriod: batchPeriod,
        isBreak: isBreakSub,
      });
    }

    return { confirmed: subIds.length, errors: [] };
  },

  // ==================== CANCEL SUB ====================

  cancelSub: async (subId) => {
    try {
      // Get the sub first to check if it exists and get details
      const subs = await apiFetch<GameSub[] | GameSub>(
        "game_subs",
        "GET",
        null,
        null,
        {
          filters: { id: subId },
        },
      );
      const sub = Array.isArray(subs) ? subs[0] : subs;

      if (!sub) {
        console.error("Sub not found");
        return;
      }

      await apiFetch(`game_subs?id=${subId}`, "DELETE");

      const playersStore = useGamePlayersStore.getState();
      const calculateFieldStatus = playersStore.calculateFieldStatus;

      playersStore.setPlayers(
        playersStore.players.map((player) => {
          const updatedIns = (player.ins || []).filter(
            (s) => s.subId !== subId,
          );
          const updatedOuts = (player.outs || []).filter(
            (s) => s.subId !== subId,
          );

          if (
            updatedIns.length !== player.ins.length ||
            updatedOuts.length !== player.outs.length
          ) {
            const updatedPlayer: Player = {
              ...player,
              ins: updatedIns,
              outs: updatedOuts,
            };

            // Calculate subStatus
            const pendingIns = updatedIns.filter((s) => s.gameTime === null);
            const pendingOuts = updatedOuts.filter((s) => s.gameTime === null);

            const subStatus = computeSubStatus(
              pendingIns.length,
              pendingOuts.length,
            );

            return {
              ...updatedPlayer,
              subStatus,
              fieldStatus: calculateFieldStatus(updatedPlayer),
            };
          }

          return player;
        }),
      );

      // Clean up gameStore.pendingSubs and gameStore.gameSubs
      const gameStore = useGameStore.getState();
      const currentPending = gameStore.game?.pendingSubs || [];
      const currentConfirmed = gameStore.game?.gameSubs || [];
      gameStore.updateGame({
        pendingSubs: currentPending.filter((s: any) => String(s.id) !== String(subId)),
        gameSubs: currentConfirmed.filter((s: any) => String(s.id) !== String(subId)),
      });

      console.log(`Cancelled sub ${subId}`);
    } catch (error) {
      console.error("Error cancelling sub:", error);
    }
  },

  clearAllPendingSubs: async (gameId?: string | number) => {
    try {
      const targetGameId = gameId || useGameStore.getState().game?.game_id;

      // 1. Synchronously clear pending subs from gameStore
      const gameStore = useGameStore.getState();
      if (gameStore.game) {
        gameStore.updateGame({ pendingSubs: [] });
      }

      // 2. Synchronously clear pending sub references from all players in playersStore
      const playersStore = useGamePlayersStore.getState();
      const calculateFieldStatus = playersStore.calculateFieldStatus;

      playersStore.setPlayers(
        playersStore.players.map((player) => {
          const updatedIns = (player.ins || []).filter((s) => s.gameTime !== null);
          const updatedOuts = (player.outs || []).filter((s) => s.gameTime !== null);

          if (
            updatedIns.length !== (player.ins || []).length ||
            updatedOuts.length !== (player.outs || []).length ||
            player.subStatus !== null
          ) {
            const updatedPlayer: Player = {
              ...player,
              ins: updatedIns,
              outs: updatedOuts,
              subStatus: null,
            };
            return {
              ...updatedPlayer,
              fieldStatus: calculateFieldStatus(updatedPlayer),
            };
          }
          return player;
        }),
      );

      // 3. Delete from backend database
      if (targetGameId) {
        await apiFetch(`game_subs?game_id=${targetGameId}&pending=true`, "DELETE").catch(() => {});
      }
      // Also delete any pending subs from previously ended games
      await apiFetch("game_subs?clean_completed=true", "DELETE").catch(() => {});
    } catch (err) {
      console.error("Error clearing all pending subs:", err);
    }
  },
}));

export default useGameSubsStore;
