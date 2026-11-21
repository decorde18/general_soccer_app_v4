"use client";

import React, { useState } from "react";
import { Users, Check, Trash2, Pencil } from "lucide-react";
import { Card } from "@/components/ui/Card";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import useGamePlayersStore, { Player } from "@/stores/gamePlayersStore";
import useGameSubsStore, { PendingSub } from "@/stores/gameSubsStore";
import useGameStore from "@/stores/gameStore";
import { calculateSubWindowsUsed } from "@/lib/utils/subRules";
import { toast } from "sonner";

interface UpcomingSubsPanelProps {
  pendingSubsList?: PendingSub[];
  players?: Player[];
  onConfirmSingleSub?: (subId: string | number) => void;
  onCancelSub?: (subId: string | number) => void;
  onConfirmAllSubs?: () => void;
  onEditSub?: (subId: string | number, inPlayerId: string | number, outPlayerId: string | number) => void;
}

export default function UpcomingSubsPanel(props: UpcomingSubsPanelProps) {
  const storePlayers = useGamePlayersStore((s) => s.players);
  const {
    confirmSub,
    cancelSub,
    confirmAllPendingSubs,
    updatePendingSub,
    getPendingSubsSync,
  } = useGameSubsStore();

  // Edit Pending Sub Modal state
  const [editingSub, setEditingSub] = useState<PendingSub | null>(null);
  const [editInId, setEditInId] = useState<string>("");
  const [editOutId, setEditOutId] = useState<string>("");

  const pendingSubsList = props.pendingSubsList ?? (getPendingSubsSync() || []);
  const players = props.players ?? storePlayers;

  const defaultConfirmSingleSub = async (subId: string | number) => {
    try {
      await confirmSub(subId);
    } catch (err: any) {
      console.error("Failed to enter sub: ", err);
    }
  };

  const defaultCancelSub = async (subId: string | number) => {
    try {
      await cancelSub(subId);
    } catch (err: any) {
      console.error("Failed to cancel sub: ", err);
    }
  };

  const defaultConfirmAllSubs = async () => {
    try {
      await confirmAllPendingSubs();
    } catch (err: any) {
      console.error("Failed to enter subs: ", err);
    }
  };

  const defaultEditSub = async (subId: string | number, inPlayerId: string | number, outPlayerId: string | number) => {
    try {
      await updatePendingSub(subId, {
        in_player_id: inPlayerId ? Number(inPlayerId) : null,
        out_player_id: outPlayerId ? Number(outPlayerId) : null,
      });
    } catch (err: any) {
      console.error("Failed to update sub: ", err);
    }
  };

  const onConfirmSingleSub = props.onConfirmSingleSub ?? defaultConfirmSingleSub;
  const onCancelSub = props.onCancelSub ?? defaultCancelSub;
  const onConfirmAllSubs = props.onConfirmAllSubs ?? defaultConfirmAllSubs;
  const onEditSub = props.onEditSub ?? defaultEditSub;

  const handleOpenEdit = (sub: PendingSub) => {
    setEditingSub(sub);
    setEditInId(sub.inPlayerId ? String(sub.inPlayerId) : "");
    setEditOutId(sub.outPlayerId ? String(sub.outPlayerId) : "");
  };

  const otherPendingSubs = editingSub
    ? pendingSubsList.filter((s) => String(s.subId) !== String(editingSub.subId))
    : pendingSubsList;
  const queuedOutIds = new Set(otherPendingSubs.map((s) => String(s.outPlayerId)));
  const queuedInIds = new Set(otherPendingSubs.map((s) => String(s.inPlayerId)));

  const handleSaveEdit = () => {
    if (editingSub && onEditSub && (editInId || editOutId)) {
      if (editOutId && queuedOutIds.has(String(editOutId))) {
        toast.error("That player is already scheduled to sub out in another pending substitution.");
        return;
      }
      if (editInId && queuedInIds.has(String(editInId))) {
        toast.error("That player is already scheduled to sub in in another pending substitution.");
        return;
      }
      onEditSub(editingSub.subId, editInId, editOutId);
    }
    setEditingSub(null);
  };

  const eligiblePlayers = players.filter(
    (p) => p.gameStatus === "starter" || p.gameStatus === "goalkeeper" || p.gameStatus === "dressed"
  );

  const onFieldOptions = eligiblePlayers
    .filter(
      (p) =>
        (p.fieldStatus === "onField" || p.fieldStatus === "onFieldGk") &&
        !queuedOutIds.has(String(p.playerGameId))
    )
    .map((p) => ({ value: String(p.playerGameId), label: `#${p.jerseyNumber || "?"} ${p.fullName} (On Field)` }));

  const benchOptions = eligiblePlayers
    .filter((p) => p.fieldStatus === "onBench" && !queuedInIds.has(String(p.playerGameId)))
    .map((p) => ({ value: String(p.playerGameId), label: `#${p.jerseyNumber || "?"} ${p.fullName} (Bench)` }));

  const getValue = (val: any) => (typeof val === "string" ? val : val?.target?.value ?? "");

  const gameStore = useGameStore();
  const gameStage = gameStore.getGameStage();
  const isPeriodBreak =
    gameStage === gameStore.GAME_STAGES.BETWEEN_PERIODS ||
    gameStage === gameStore.GAME_STAGES.BEFORE_START;

  const storeGame = gameStore.game;
  const settings = storeGame?.settings;
  const gameSubs = storeGame?.gameSubs || [];
  const currentPeriod = (storeGame?.currentPeriodIndex ?? 0) + 1;
  const windowsGameUsed = calculateSubWindowsUsed(gameSubs);
  const windowsHalfUsed = calculateSubWindowsUsed(gameSubs, currentPeriod);
  const maxGame = settings?.maxSubWindowsPerGame;
  const maxHalf = settings?.maxSubWindowsPerHalf;
  const isMaxedOut = Boolean(
    !isPeriodBreak && (
      (maxGame && windowsGameUsed >= maxGame) ||
      (maxHalf && windowsHalfUsed >= maxHalf)
    )
  );

  return (
    <Card variant="outlined" padding="sm" className="flex-1 min-h-0 flex flex-col bg-surface shadow-xs rounded-xl overflow-hidden p-2.5">
      <div className="flex items-center justify-between border-b border-border/40 pb-1 px-1 shrink-0">
        <div className="flex items-center gap-1">
          <Users size={11} className="text-primary" />
          <span className="font-extrabold uppercase tracking-wider text-[10px] text-text">Upcoming Subs ({pendingSubsList.length})</span>
        </div>
        {pendingSubsList.length > 0 && (
          isPeriodBreak ? (
            <span className="text-[8px] font-extrabold uppercase text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
              Auto-enters at Start
            </span>
          ) : isMaxedOut ? (
            <span
              className="text-[8px] font-extrabold uppercase text-rose-500 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20 animate-pulse"
              title="Maximum substitution windows reached for this half/game"
            >
              Max Windows Reached
            </span>
          ) : (
            <button
              onClick={onConfirmAllSubs}
              className="px-2 py-0.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[9px] rounded-md transition-colors cursor-pointer"
            >
              Enter All
            </button>
          )
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-1 mt-1.5 space-y-1.5 text-[9px] min-h-0">
        {pendingSubsList.length === 0 ? (
          <p className="text-muted text-center py-6">No pending subs in queue.</p>
        ) : (
          pendingSubsList.map((sub) => {
            const inPl = players.find((p) => Number(p.playerGameId) === Number(sub.inPlayerId));
            const outPl = players.find((p) => Number(p.playerGameId) === Number(sub.outPlayerId));

            return (
              <div key={sub.subId} className="flex flex-col gap-1 p-2 border border-border/40 bg-background/60 rounded-lg shadow-2xs animate-in slide-in-from-right duration-200">
                <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-text">
                  <span className="truncate text-right">In: <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">{inPl?.fullName || "Unknown"}</span></span>
                  <span className="text-muted font-mono shrink-0">🔄</span>
                  <span className="truncate">Out: <span className="text-rose-600 dark:text-rose-400 font-extrabold">{outPl?.fullName || "Unknown"}</span></span>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/20">
                  <button
                    aria-label="Edit Pending Sub"
                    onClick={() => handleOpenEdit(sub)}
                    className="flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary hover:bg-primary/20 rounded text-[9px] font-bold cursor-pointer transition-colors"
                    title="Edit Sub"
                  >
                    <Pencil size={10} /> Edit
                  </button>
                  {!isPeriodBreak && (
                    <button
                      aria-label="Confirm Sub"
                      disabled={isMaxedOut}
                      onClick={() => !isMaxedOut && onConfirmSingleSub(sub.subId)}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-bold transition-colors ${
                        isMaxedOut
                          ? "bg-slate-300 dark:bg-slate-800 text-muted opacity-50 cursor-not-allowed border border-border"
                          : "bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer"
                      }`}
                      title={isMaxedOut ? "Cannot enter: Maximum substitution windows reached for this half/game." : "Confirm Sub"}
                    >
                      <Check size={10} /> Enter
                    </button>
                  )}
                  <button
                    aria-label="Cancel Sub"
                    onClick={() => onCancelSub(sub.subId)}
                    className="p-1 text-muted hover:text-danger hover:bg-background rounded transition-colors cursor-pointer"
                    title="Cancel Sub"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* EDIT SUB MODAL */}
      <Modal
        isOpen={Boolean(editingSub)}
        onClose={() => setEditingSub(null)}
        title="Edit Pending Substitution"
        subtitle="Adjust player entering or exiting"
      >
        <div className="space-y-4 text-xs">
          <Select
            label="Player Entering IN (Bench)"
            value={editInId}
            onChange={(e: any) => setEditInId(getValue(e))}
            options={[{ value: "", label: "-- Keep Current --" }, ...benchOptions]}
            width="full"
          />

          <Select
            label="Player Exiting OUT (Field)"
            value={editOutId}
            onChange={(e: any) => setEditOutId(getValue(e))}
            options={[{ value: "", label: "-- Keep Current --" }, ...onFieldOptions]}
            width="full"
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button variant="outline" size="sm" onClick={() => setEditingSub(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSaveEdit}>
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
