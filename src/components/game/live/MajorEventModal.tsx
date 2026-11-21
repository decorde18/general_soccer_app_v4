"use client";

import React, { useState, useEffect, useTransition, useRef } from "react";
import Modal from "@/components/ui/Modal";
import Dialog from "@/components/ui/Dialog";
import Select from "@/components/ui/Select";
import Input from "@/components/ui/Input";
import Checkbox from "@/components/ui/Checkbox";
import Button from "@/components/ui/Button";
import useGameStore from "@/stores/gameStore";
import useGamePlayersStore from "@/stores/gamePlayersStore";
import useGameSubsStore from "@/stores/gameSubsStore";
import { checkPlayerSubEligibility } from "@/lib/utils/subRules";
import { shouldAutoStopClockOnMajorEvent } from "@/lib/utils/gameRules";
import { formatTeamName } from "@/lib/utils/teamName";
import { formatSecondsToMmss } from "@/lib/utils/dateTimeUtils";
import { GOAL_METHOD_OPTIONS } from "@/lib/utils/goalUtils";
import { toast } from "sonner";
import { enqueueOfflineAction, saveGameCache } from "@/lib/offline/offlineSync";
import {
  Trophy,
  ShieldAlert,
  Target,
  Activity,
  Zap,
  Tv,
  PauseCircle,
  PlayCircle,
  Check,
  CornerDownRight,
  ArrowRightLeft,
  Trash2,
  Droplets,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";

export type MajorEventType =
  | "goal"
  | "card"
  | "pk"
  | "injury"
  | "hydration"
  | "weather"
  | "var"
  | "stoppage";

interface MajorEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  opponentShortName?: string;
  onRecordGoal?: (data: any) => void;
  onRecordCard?: (data: any) => void;
  onRecordStoppage?: (data: any) => void;
  isPending?: boolean;
}

export default function MajorEventModal(props: MajorEventModalProps) {
  const { isOpen, onClose } = props;

  const game = useGameStore((s) => s.game);
  const addGoalEvent = useGameStore((s) => s.addGoalEvent);
  const addDisciplineEvent = useGameStore((s) => s.addDisciplineEvent);
  const addMajorEvent = useGameStore((s) => s.addMajorEvent);
  const endStoppage = useGameStore((s) => s.endStoppage);
  const deleteEvent = useGameStore((s) => s.deleteEvent);
  const players = useGamePlayersStore((s) => s.players);

  const createPendingSub = useGameSubsStore((s) => s.createPendingSub);
  const confirmSub = useGameSubsStore((s) => s.confirmSub);
  const cancelSub = useGameSubsStore((s) => s.cancelSub);
  const confirmAllPendingSubs = useGameSubsStore((s) => s.confirmAllPendingSubs);
  const getPendingSubsSync = useGameSubsStore((s) => s.getPendingSubsSync);

  const [localIsPending, startTransition] = useTransition();
  const isPending = props.isPending ?? localIsPending;

  const [eventType, setEventType] = useState<MajorEventType>("goal");
  const [teamTarget, setTeamTarget] = useState<"us" | "opp">("us");

  // Live match clock state for modal header
  const [liveSeconds, setLiveSeconds] = useState<number>(0);
  const [eventStaticGameTime, setEventStaticGameTime] = useState<number>(0);
  const [eventDurationSeconds, setEventDurationSeconds] = useState<number>(0);
  const [isPausedLocally, setIsPausedLocally] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // In-Stoppage Substitutions State
  const [stoppageSubOutId, setStoppageSubOutId] = useState("");
  const [stoppageSubInId, setStoppageSubInId] = useState("");
  const [allowExhaustedOverride, setAllowExhaustedOverride] = useState(false);
  const [showPendingSubPrompt, setShowPendingSubPrompt] = useState(false);
  const [isSubWidgetExpanded, setIsSubWidgetExpanded] = useState(false);
  const [showSplitConfirmDialog, setShowSplitConfirmDialog] = useState(false);

  // Stop Clock toggle state (default: determined by game settings autoStopClockOnMajorEvent and NFHS mercy rule)
  const [stopClock, setStopClock] = useState<boolean>(() => shouldAutoStopClockOnMajorEvent(game));

  // Active unended stoppage (strictly of type "stoppage")
  const activeStoppage = game?.gameEventsMajor?.find(
    (s) => s.event_type === "stoppage" && s.end_time === null && s.period === (game?.currentPeriodIndex || 0) + 1 && s.clock_should_run === 0
  );

  const eventOpenMsRef = useRef<number>(Date.now());

  // Event Duration Live Timer:
  // Strictly evaluates current time - event start time as expected
  useEffect(() => {
    if (!isOpen) {
      setEventDurationSeconds(0);
      setIsSubmitting(false);
      return;
    }

    const updateDuration = () => {
      const currentMatchSecs = useGameStore.getState().getGameTime();
      const currentLiveSecs = liveSeconds || currentMatchSecs;

      if (!stopClock) {
        // Clock running: current match time minus event start game time
        const diff = Math.max(0, currentLiveSecs - eventStaticGameTime);
        setEventDurationSeconds(diff);
      } else {
        // Clock stopped: if running seconds elapsed before stopping, use that difference
        if (currentLiveSecs > eventStaticGameTime) {
          setEventDurationSeconds(currentLiveSecs - eventStaticGameTime);
        } else {
          // Stopped at start: track wall-clock stoppage duration since event started
          const rawStart = activeStoppage?.start_time || activeStoppage?.created_at;
          const startMs = rawStart
            ? (typeof rawStart === "number" ? rawStart : new Date(rawStart as any).getTime())
            : eventOpenMsRef.current;
          const elapsedSecs = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
          setEventDurationSeconds(elapsedSecs);
        }
      }
    };

    updateDuration();
    const interval = setInterval(updateDuration, 1000);
    return () => clearInterval(interval);
  }, [isOpen, liveSeconds, eventStaticGameTime, stopClock, activeStoppage?.start_time, activeStoppage?.created_at]);

  useEffect(() => {
    if (!isOpen) return;
    setIsSubmitting(false);
    setEventType("goal");
    const currentMatchTime = useGameStore.getState().getGameTime();
    // Static game time of the event (e.g. 23:45, not a ticking clock)
    const eventTime = (activeStoppage?.game_time !== null && activeStoppage?.game_time !== undefined)
      ? Number(activeStoppage.game_time)
      : currentMatchTime;
    setEventStaticGameTime(eventTime);
    eventOpenMsRef.current = Date.now();
    setStopClock(shouldAutoStopClockOnMajorEvent(game));
    setTeamTarget("us");

    // Reset Goal Form
    setGoalScorerId("");
    setGoalAssistId("");
    setOppScorerJersey("");
    setOppAssistJersey("");
    setIsOwnGoal(false);
    setSelectedMethods(new Set(["open_play"]));
    setGoalNotes("");

    // Reset Card Form
    setCardPlayerId("");
    setOppCardJersey("");
    setCardType("yellow");
    setCardReason("");

    // Reset PK Form
    setPkTakerId("");
    setOppPkTakerJersey("");
    setPkOutcome("goal");
    setIsReboundGoal(false);
    setPkNotes("");

    // Reset Subs & Stoppage Form
    setStoppageSubOutId("");
    setStoppageSubInId("");
    setShowPendingSubPrompt(false);
    setStoppageCategory("injury");
    setStoppageDetails("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    if (stopClock) {
      // Clock Paused: Freeze at the moment the event button was clicked
      const snapSeconds = useGameStore.getState().getGameTime();
      setLiveSeconds(snapSeconds);
    } else {
      // Clock Running: Display current cumulative game time and tick live every second
      setLiveSeconds(useGameStore.getState().getGameTime());
      // Clock Running: Display current cumulative game time and tick live every second
      setLiveSeconds(useGameStore.getState().getGameTime());
      const interval = setInterval(() => {
        setLiveSeconds(useGameStore.getState().getGameTime());
        setLiveSeconds(useGameStore.getState().getGameTime());
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [isOpen, stopClock]);

  // Goal Form State
  const [goalScorerId, setGoalScorerId] = useState("");
  const [goalAssistId, setGoalAssistId] = useState("");
  const [oppScorerJersey, setOppScorerJersey] = useState("");
  const [oppAssistJersey, setOppAssistJersey] = useState("");
  const [isOwnGoal, setIsOwnGoal] = useState(false);
  const [selectedMethods, setSelectedMethods] = useState<Set<string>>(new Set(["open_play"]));
  const [goalNotes, setGoalNotes] = useState("");

  // Discipline / Card Form State
  const [cardPlayerId, setCardPlayerId] = useState("");
  const [oppCardJersey, setOppCardJersey] = useState("");
  const [cardType, setCardType] = useState<"yellow" | "red" | "yellow_red">("yellow");
  const [cardReason, setCardReason] = useState("");

  // Penalty Kick Form State
  const [pkTakerId, setPkTakerId] = useState("");
  const [oppPkTakerJersey, setOppPkTakerJersey] = useState("");
  const [pkOutcome, setPkOutcome] = useState<"goal" | "saved" | "missed" | "hit_post">("goal");
  const [isReboundGoal, setIsReboundGoal] = useState(false);
  const [pkNotes, setPkNotes] = useState("");

  // Stoppage Form State
  const [stoppageCategory, setStoppageCategory] = useState<"injury" | "weather" | "var" | "stoppage">("injury");
  const [stoppageDetails, setStoppageDetails] = useState("");

  if (!isOpen) return null;

  const opponentShortName = props.opponentShortName ?? (game ? formatTeamName({
    team_name: (game.isHome ? game.awayTeamName : game.homeTeamName) as string | null,
    club: {
      name: (game.isHome ? game.awayClubName : game.homeClubName) as string | null,
      abbreviation: (game.isHome ? game.awayClubAbbreviation : game.homeClubAbbreviation) as string | null,
    }
  }, "short") : "Opponent");

  // FILTERED PLAYERS FOR DROPDOWNS:
  const allEligiblePlayers = players.filter(
    (p) => p.gameStatus === "starter" || p.gameStatus === "goalkeeper" || p.gameStatus === "dressed"
  );
  const onFieldPlayers = allEligiblePlayers.filter(
    (p) => p.fieldStatus === "onField" || p.fieldStatus === "onFieldGk"
  );
  const benchPlayers = allEligiblePlayers.filter(
    (p) => p.fieldStatus === "onBench"
  );

  const gameStage = useGameStore.getState().getGameStage();
  const isPeriodBreak =
    gameStage === useGameStore.getState().GAME_STAGES.BETWEEN_PERIODS ||
    gameStage === useGameStore.getState().GAME_STAGES.BEFORE_START;
  const currentPeriodNum = isPeriodBreak && gameStage === useGameStore.getState().GAME_STAGES.BETWEEN_PERIODS
    ? (game?.currentPeriodIndex || 0) + 2
    : (game?.currentPeriodIndex || 0) + 1;

  const scorerOptions = onFieldPlayers
    .filter((p) => String(p.id) !== goalAssistId)
    .map((p) => ({
      value: String(p.id),
      label: `#${p.jerseyNumber || "?"} ${p.fullName}`,
    }));

  const assistOptions = onFieldPlayers
    .filter((p) => String(p.id) !== goalScorerId)
    .map((p) => ({
      value: String(p.id),
      label: `#${p.jerseyNumber || "?"} ${p.fullName}`,
    }));

  const pkTakerOptions = onFieldPlayers.map((p) => ({
    value: String(p.id),
    label: `#${p.jerseyNumber || "?"} ${p.fullName}`,
  }));

  const cardPlayerOptions = allEligiblePlayers.map((p) => ({
    value: String(p.id),
    label: `#${p.jerseyNumber || "?"} ${p.fullName}`,
  }));

  const subOutOptions = onFieldPlayers.map((p) => ({
    value: String(p.playerGameId || p.id),
    label: `#${p.jerseyNumber || "?"} ${p.fullName}`,
  }));

  // Player IN Options with Exhausted Filtering & Rule Override
  const subInOptions = benchPlayers
    .map((p) => {
      const eligibility = checkPlayerSubEligibility(
        p,
        game?.settings,
        currentPeriodNum,
        new Set(),
        game?.gameSubs || [],
        isPeriodBreak
      );
      return { player: p, eligibility };
    })
    .filter(({ eligibility }) => allowExhaustedOverride || eligibility.isEligible)
    .map(({ player, eligibility }) => ({
      value: String(player.playerGameId || player.id),
      label: `#${player.jerseyNumber || "?"} ${player.fullName}${!eligibility.isEligible ? ` ⛔ (${eligibility.reason || "Exhausted"})` : ""}`,
    }));

  const pendingSubs = getPendingSubsSync();

  const toggleMethod = (methodId: string) => {
    setSelectedMethods((prev) => {
      const next = new Set(prev);
      if (next.has(methodId)) {
        next.delete(methodId);
      } else {
        next.add(methodId);
        // If clicking a set-piece/specific goal method (like corner kick, free kick, etc.), unclick open_play (Run of Play)
        if (methodId !== "open_play") {
          next.delete("open_play");
        } else {
          // If clicking open_play, unclick set-piece descriptors
          next.delete("corner");
          next.delete("direct_free_kick");
          next.delete("indirect_free_kick");
          next.delete("throw_in");
        }
      }
      return next;
    });
  };

  const handleClockToggleClick = () => {
    if (!game) return;

    if (!stopClock) {
      // Clock is running; user clicked to pause it. Prompt with the 3 scenarios:
      setShowSplitConfirmDialog(true);
    } else {
      // Clock is paused; user clicked to resume/run the clock.
      if (activeStoppage) {
        endStoppage(activeStoppage.id);
      }
      setStopClock(false);
      setIsPausedLocally(false);
      toast.info("Clock set to continuous running mode ⏱️");
    }
  };

  // Scenario 2: User confirms the whole event should be a stopped clock from event start
  const handlePauseFromEventStart = () => {
    if (!game) return;

    // Start open paused stoppage from eventStaticGameTime with clock_should_run: 0
    const pausedDesc =
      stoppageDetails ||
      `${(eventType === "stoppage" ? stoppageCategory : eventType).toUpperCase()} (Clock Paused from Start)`;
    const tempPausedMajorId = `temp_major_pause_${Date.now()}`;

    addMajorEvent({
      id: tempPausedMajorId,
      game_id: Number(game.game_id || game.id),
      period: game.currentPeriodIndex + 1,
      event_type: "stoppage",
      game_time: eventStaticGameTime,
      end_time: null,
      clock_should_run: 0,
      details: pausedDesc,
      start_time: Date.now(),
    } as any);

    // Update Modal State
    setStopClock(true);
    setIsPausedLocally(true);
    setLiveSeconds(eventStaticGameTime);
    setEventDurationSeconds(0);
    eventOpenMsRef.current = Date.now();
    saveGameCache(
      game.game_id || game.id || "",
      useGameStore.getState().game,
      useGamePlayersStore.getState().players
    );

    toast.success(
      `Clock paused from event start (${formatSecondsToMmss(eventStaticGameTime)}).`
    );

    // Async Server Persistence
    startTransition(async () => {
      try {
        await fetch(`/api/game_events_major`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            game_id: Number(game.game_id || game.id),
            period: game.currentPeriodIndex + 1,
            event_type: "stoppage",
            game_time: eventStaticGameTime,
            end_time: null,
            clock_should_run: 0,
            details: pausedDesc,
          }),
        });
      } catch (err: any) {
        console.error("Failed to persist paused stoppage to server:", err);
      }
    });
  };

  // Scenario 3: User chooses to pause clock at current time (split running play into closed interval)
  const handleConfirmSplitToPause = () => {
    if (!game) return;
    const currentMatchTime = useGameStore.getState().getGameTime();
    const currentLiveSecs = Math.max(liveSeconds, currentMatchTime);
    const elapsedSecs = Math.max(0, currentLiveSecs - eventStaticGameTime);

    // 1. Record running interval (T1 -> T2) with clock_should_run: 1
    const runningDesc =
      stoppageDetails ||
      `${(eventType === "stoppage" ? stoppageCategory : eventType).toUpperCase()} (Running Play Interval)`;
    const tempRunningMajorId = `temp_major_run_${Date.now()}`;

    addMajorEvent({
      id: tempRunningMajorId,
      game_id: Number(game.game_id || game.id),
      period: game.currentPeriodIndex + 1,
      event_type: "stoppage",
      game_time: eventStaticGameTime,
      end_time: currentLiveSecs,
      clock_should_run: 1,
      details: runningDesc,
      start_time: Date.now() - elapsedSecs * 1000,
    } as any);

    // 2. Start open paused stoppage at T2 with clock_should_run: 0
    const pausedDesc =
      stoppageDetails ||
      `${(eventType === "stoppage" ? stoppageCategory : eventType).toUpperCase()} (Clock Paused)`;
    const tempPausedMajorId = `temp_major_pause_${Date.now()}`;

    addMajorEvent({
      id: tempPausedMajorId,
      game_id: Number(game.game_id || game.id),
      period: game.currentPeriodIndex + 1,
      event_type: "stoppage",
      game_time: currentLiveSecs,
      end_time: null,
      clock_should_run: 0,
      details: pausedDesc,
      start_time: Date.now(),
    } as any);

    // 3. Update Modal State
    setStopClock(true);
    setIsPausedLocally(true);
    setEventStaticGameTime(currentLiveSecs);
    setEventDurationSeconds(0);
    eventOpenMsRef.current = Date.now();
    saveGameCache(
      game.game_id || game.id || "",
      useGameStore.getState().game,
      useGamePlayersStore.getState().players
    );

    toast.success(
      `Running play recorded (${formatSecondsToMmss(eventStaticGameTime)} – ${formatSecondsToMmss(currentLiveSecs)}). Clock paused!`
    );

    // 4. Async Server Persistence
    startTransition(async () => {
      try {
        await fetch(`/api/game_events_major`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            game_id: Number(game.game_id || game.id),
            period: game.currentPeriodIndex + 1,
            event_type: "stoppage",
            game_time: eventStaticGameTime,
            end_time: currentLiveSecs,
            clock_should_run: 1,
            details: runningDesc,
          }),
        });

        await fetch(`/api/game_events_major`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            game_id: Number(game.game_id || game.id),
            period: game.currentPeriodIndex + 1,
            event_type: "stoppage",
            game_time: currentLiveSecs,
            end_time: null,
            clock_should_run: 0,
            details: pausedDesc,
          }),
        });
      } catch (err: any) {
        console.error("Failed to persist split event to server:", err);
      }
    });
  };

  // Queue sub for restart
  const handleQueueStoppageSub = async () => {
    if (!stoppageSubOutId || !stoppageSubInId) {
      return;
    }
    try {
      await createPendingSub(stoppageSubInId, stoppageSubOutId);
      setStoppageSubOutId("");
      setStoppageSubInId("");
    } catch (err: any) {
      console.error("Failed to queue sub:", err);
    }
  };

  // Execute sub immediately during stoppage
  const handleExecuteSubImmediately = async () => {
    if (!stoppageSubOutId || !stoppageSubInId) {
      return;
    }
    try {
      const newSub = await createPendingSub(stoppageSubInId, stoppageSubOutId);
      if (newSub?.id) {
        await confirmSub(newSub.id);
      }
      setStoppageSubOutId("");
      setStoppageSubInId("");
    } catch (err: any) {
      console.error("Failed to execute sub:", err);
    }
  };

  // Execute specific queued pending sub
  const handleExecuteSingleQueuedSub = async (subId: string | number) => {
    try {
      await confirmSub(subId);
    } catch (err: any) {
      console.error("Failed to execute sub:", err);
    }
  };

  // Delete specific queued pending sub
  const handleDeleteSingleQueuedSub = async (subId: string | number) => {
    try {
      await cancelSub(subId);
    } catch (err: any) {
      console.error("Failed to cancel sub:", err);
    }
  };

  // Cancel active stoppage (only if actually a stoppage event)
  const handleCancelStoppage = () => {
    if (!activeStoppage || activeStoppage.event_type !== "stoppage") {
      onClose();
      return;
    }
    try {
      deleteEvent(activeStoppage.id, "major");
      setIsPausedLocally(false);
      setStopClock(false);
      if (game) {
        saveGameCache(
          game.game_id || game.id || "",
          useGameStore.getState().game,
          useGamePlayersStore.getState().players
        );
      }
      toast.success("Stoppage Canceled!");
      onClose();
    } catch (err: any) {
      toast.error("Failed to cancel stoppage: " + err.message);
    }
  };

  // End stoppage & resume clock
  const handleEndStoppageAndResume = async (confirmPendingSubs = false) => {
    try {
      if (confirmPendingSubs && pendingSubs.length > 0) {
        await confirmAllPendingSubs();
      }
      if (activeStoppage) {
        await endStoppage(activeStoppage.id);
      }
      setIsPausedLocally(false);
      setStopClock(false);
      setShowPendingSubPrompt(false);
      if (game) {
        saveGameCache(
          game.game_id || game.id || "",
          useGameStore.getState().game,
          useGamePlayersStore.getState().players
        );
      }
      toast.success(
        confirmPendingSubs
          ? "Subs Executed & Play Resumed!"
          : "Stoppage Ended — Clock Resumed!"
      );
      onClose();
    } catch (err: any) {
      toast.error("Failed to end stoppage: " + err.message);
    }
  };

  const handleEndStoppageClick = () => {
    if (pendingSubs.length > 0 && !showPendingSubPrompt) {
      setShowPendingSubPrompt(true);
    } else {
      handleEndStoppageAndResume(false);
    }
  };

  // SUBMIT GOAL
  const handleGoalSubmit = () => {
    if (!game) return;
    if (isSubmitting) return;

    if (teamTarget === "us" && !isOwnGoal && !goalScorerId) {
      toast.error("Please select the goal scorer from currently on-field players.");
      return;
    }

    setIsSubmitting(true);

    try {
      const isOpp = teamTarget === "opp";
      const scorer = players.find((p) => String(p.id) === goalScorerId || String(p.playerGameId) === goalScorerId);
      const assist = players.find((p) => String(p.id) === goalAssistId || String(p.playerGameId) === goalAssistId);
      const ourTeamSeasonId = game.teamSeasonId || (game.isHome ? game.home_team_season_id : game.away_team_season_id);
      const oppTeamSeasonId = game.opponentId || (game.isHome ? game.away_team_season_id : game.home_team_season_id);
      
      // Goal point belongs to the team selected in teamTarget ("us" -> ourTeamSeasonId, "opp" -> oppTeamSeasonId)
      const teamSeasonVal = isOpp ? oppTeamSeasonId : ourTeamSeasonId;

      const gameTimeSeconds = liveSeconds || useGameStore.getState().getGameTime();
      const goalMethodsArr = Array.from(selectedMethods);
      const goalTypesJson = JSON.stringify(goalMethodsArr.length > 0 ? goalMethodsArr : ["open_play"]);

      const activeGk = players.find((p) => p.fieldStatus === "onFieldGk");
      const defendingGkPlayerGameId = isOpp ? (activeGk?.playerGameId ? Number(activeGk.playerGameId) : (activeGk?.id ? Number(activeGk.id) : null)) : null;

      const tempGoalId = `temp_goal_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const tempMajorId = `temp_major_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      // Own goals do NOT credit individual player goals or assists to avoid skewing stats
      const scorerPgId = !isOwnGoal && !isOpp && scorer ? Number(scorer.playerGameId || scorer.id) : null;
      const assistPgId = !isOwnGoal && !isOpp && assist ? Number(assist.playerGameId || assist.id) : null;

      const payload = {
        game_id: Number(game.game_id || game.id),
        team_season_id: Number(teamSeasonVal),
        scorer_player_game_id: scorerPgId,
        assist_player_game_id: assistPgId,
        defending_gk_player_game_id: defendingGkPlayerGameId,
        opponent_jersey_number: isOpp && oppScorerJersey ? Number(oppScorerJersey) : null,
        is_own_goal: isOwnGoal,
        goal_types: goalTypesJson,
        game_time: gameTimeSeconds,
        period: game.currentPeriodIndex + 1,
      };

      // 1. Synchronous Optimistic Update (0ms delay)
      addGoalEvent(
        {
          id: tempGoalId,
          major_event_id: tempMajorId,
          team_season_id: Number(teamSeasonVal),
          is_own_goal: isOwnGoal,
          goal_types: goalTypesJson,
          scorer_player_game_id: scorerPgId,
          assist_player_game_id: assistPgId,
          defending_gk_player_game_id: defendingGkPlayerGameId,
          game_time: gameTimeSeconds,
          period: game.currentPeriodIndex + 1,
        } as any,
        {
          id: tempMajorId,
          game_id: Number(game.game_id || game.id),
          period: game.currentPeriodIndex + 1,
          event_type: "goal",
          game_time: gameTimeSeconds,
          clock_should_run: stopClock ? 0 : 1,
          details: goalNotes || (isOwnGoal ? "Own Goal Stoppage" : "Goal Kickoff Stoppage"),
          start_time: Date.now(),
          end_time: stopClock ? null : gameTimeSeconds,
        } as any
      );

      if (!isOwnGoal && !isOpp && scorer?.playerGameId) {
        fetch("/api/game_events_player_actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            game_id: Number(game.game_id || game.id),
            player_game_id: Number(scorer.playerGameId),
            event_type: "shot",
            game_time: gameTimeSeconds,
            period: game.currentPeriodIndex + 1,
          }),
        }).then((r) => r.json()).then((newAction) => {
          if (newAction?.id) {
            useGameStore.getState().addPlayerAction({
              id: newAction.id,
              game_id: Number(game.game_id || game.id),
              team_season_id: Number(game.teamSeasonId),
              player_game_id: Number(scorer.playerGameId),
              event_type: "shot",
              game_time: gameTimeSeconds,
              period: game.currentPeriodIndex + 1,
            } as any);
          }
        }).catch((err) => console.error("Error logging auto shot on goal:", err));
      }

      if (stopClock) {
        setIsPausedLocally(true);
      }

      // Save device cache snapshot synchronously
      saveGameCache(
        game.game_id || game.id || "",
        useGameStore.getState().game,
        useGamePlayersStore.getState().players
      );

      // Always close modal immediately upon recording goal to prevent duplicate clicks
      onClose();
      toast.success(isOwnGoal ? "Own Goal recorded!" : "Goal recorded! ⚽");

      const queuedSubs = getPendingSubsSync();
      if (queuedSubs.length > 0) {
        toast.info(`${queuedSubs.length} pending sub(s) ready in the Upcoming Subs panel.`);
      }

      // 2. Background Persistence (Non-blocking)
      (async () => {
        try {
          const majorRes = await fetch(`/api/game_events_major`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              game_id: Number(game.game_id || game.id),
              period: game.currentPeriodIndex + 1,
              event_type: "goal",
              game_time: gameTimeSeconds,
              clock_should_run: stopClock ? 0 : 1,
              details: goalNotes || (isOwnGoal ? "Own Goal Stoppage" : "Goal Kickoff Stoppage"),
              end_time: stopClock ? null : gameTimeSeconds,
            }),
          }).then((r) => r.json());

          if (!majorRes?.id) throw new Error("Failed to create major event record.");

          const goalPayload = {
            major_event_id: Number(majorRes.id),
            team_season_id: Number(teamSeasonVal),
            scorer_player_game_id: scorerPgId,
            assist_player_game_id: assistPgId,
            defending_gk_player_game_id: defendingGkPlayerGameId,
            opponent_jersey_number: isOpp && oppScorerJersey ? Number(oppScorerJersey) : null,
            is_own_goal: isOwnGoal,
            goal_types: goalTypesJson,
          };

          const newGoal = await fetch(`/api/game_events_goals`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(goalPayload),
          }).then((r) => r.json());

          if (newGoal?.id) {
            useGameStore.getState().replaceGoalEvent(
              tempGoalId,
              {
                ...goalPayload,
                id: Number(newGoal.id),
                goal_id: Number(newGoal.id),
                game_time: gameTimeSeconds,
                period: game.currentPeriodIndex + 1,
              } as any,
              tempMajorId,
              {
                id: Number(majorRes.id),
                game_id: Number(game.game_id || game.id),
                period: game.currentPeriodIndex + 1,
                event_type: "goal",
                game_time: gameTimeSeconds,
                clock_should_run: stopClock ? 0 : 1,
                details: goalNotes || (isOwnGoal ? "Own Goal Stoppage" : "Goal Kickoff Stoppage"),
                start_time: Date.now(),
                end_time: stopClock ? null : gameTimeSeconds,
              } as any
            );
            saveGameCache(
              game.game_id || game.id || "",
              useGameStore.getState().game,
              useGamePlayersStore.getState().players
            );
          }
        } catch (err: any) {
          console.warn("Error persisting goal to server, queueing offline fallback:", err);
          enqueueOfflineAction("goal", "game_events_goals", "POST", {
            majorPayload: {
              game_id: Number(game.game_id || game.id),
              period: game.currentPeriodIndex + 1,
              event_type: "goal",
              game_time: gameTimeSeconds,
              clock_should_run: stopClock ? 0 : 1,
              details: goalNotes || (isOwnGoal ? "Own Goal Stoppage" : "Goal Kickoff Stoppage"),
            },
            goalPayload: {
              team_season_id: Number(teamSeasonVal),
              scorer_player_game_id: scorerPgId,
              assist_player_game_id: assistPgId,
              defending_gk_player_game_id: defendingGkPlayerGameId,
              opponent_jersey_number: isOpp && oppScorerJersey ? Number(oppScorerJersey) : null,
              is_own_goal: isOwnGoal,
              goal_types: goalTypesJson,
            },
          });
        }
      })();
    } catch (err: any) {
      toast.error("Failed to record goal: " + err.message);
    }
  };

  // SUBMIT CARD / DISCIPLINE
  const handleCardSubmit = () => {
    if (!game) return;
    if (isSubmitting) return;

    if (teamTarget === "us" && !cardPlayerId) {
      toast.error("Please select a player for the card.");
      return;
    }

    setIsSubmitting(true);

    try {
      const isOpp = teamTarget === "opp";
      const player = players.find((p) => String(p.id) === cardPlayerId || String(p.playerGameId) === cardPlayerId);
      const ourTeamSeasonId = game.teamSeasonId || (game.isHome ? game.home_team_season_id : game.away_team_season_id);
      const oppTeamSeasonId = game.opponentId || (game.isHome ? game.away_team_season_id : game.home_team_season_id);
      const teamSeasonVal = isOpp ? oppTeamSeasonId : ourTeamSeasonId;
      const gameTimeSeconds = liveSeconds || useGameStore.getState().getGameTime();

      const tempCardId = `temp_card_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const tempMajorId = `temp_major_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      const playerPgId = !isOpp && player ? Number(player.playerGameId || player.id) : null;

      const payload = {
        game_id: Number(game.game_id || game.id),
        team_season_id: Number(teamSeasonVal),
        player_game_id: playerPgId,
        opponent_jersey_number: isOpp && oppCardJersey ? Number(oppCardJersey) : null,
        card_type: cardType,
        card_reason: cardReason || null,
        game_time: gameTimeSeconds,
        period: game.currentPeriodIndex + 1,
      };

      // 1. Synchronous Optimistic Update
      addDisciplineEvent(
        {
          id: tempCardId,
          major_event_id: tempMajorId,
          team_season_id: Number(teamSeasonVal),
          card_type: cardType,
          card_reason: cardReason,
          player_game_id: !isOpp && player?.playerGameId ? Number(player.playerGameId) : null,
        } as any,
        {
          id: tempMajorId,
          game_id: Number(game.game_id || game.id),
          period: game.currentPeriodIndex + 1,
          event_type: "card",
          game_time: gameTimeSeconds,
          clock_should_run: stopClock ? 0 : 1,
          details: cardReason || `${cardType.toUpperCase()} Card Stoppage`,
          start_time: Date.now(),
          end_time: stopClock ? null : gameTimeSeconds,
        } as any
      );

      if (stopClock) {
        setIsPausedLocally(true);
      }

      saveGameCache(
        game.game_id || game.id || "",
        useGameStore.getState().game,
        useGamePlayersStore.getState().players
      );

      // Always close modal immediately upon recording card to prevent duplicate clicks
      onClose();
      toast.success(`${cardType.toUpperCase()} Card recorded! 🟨🟥`);

      const queuedSubs = getPendingSubsSync();
      if (queuedSubs.length > 0) {
        toast.info(`${queuedSubs.length} pending sub(s) ready in the Upcoming Subs panel.`);
      }

      // 2. Background Persistence
      (async () => {
        try {
          const majorRes = await fetch(`/api/game_events_major`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              game_id: Number(game.game_id || game.id),
              period: game.currentPeriodIndex + 1,
              event_type: "card",
              game_time: gameTimeSeconds,
              clock_should_run: stopClock ? 0 : 1,
              details: cardReason || `${cardType.toUpperCase()} Card Stoppage`,
              end_time: stopClock ? null : gameTimeSeconds,
            }),
          }).then((r) => r.json());

          if (!majorRes?.id) throw new Error("Failed to create major event record.");

          const cardPayload = {
            major_event_id: Number(majorRes.id),
            team_season_id: Number(teamSeasonVal),
            player_game_id: !isOpp && player?.playerGameId ? Number(player.playerGameId) : null,
            opponent_jersey_number: isOpp && oppCardJersey ? Number(oppCardJersey) : null,
            card_type: cardType,
            card_reason: cardReason || null,
          };

          const newCard = await fetch(`/api/game_events_discipline`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(cardPayload),
          }).then((r) => r.json());

          if (newCard?.id) {
            useGameStore.getState().replaceDisciplineEvent(
              tempCardId,
              {
                ...cardPayload,
                id: Number(newCard.id),
                discipline_id: Number(newCard.id),
              } as any,
              tempMajorId,
              {
                id: Number(majorRes.id),
                game_id: Number(game.game_id || game.id),
                event_type: "card",
                period: game.currentPeriodIndex + 1,
                game_time: gameTimeSeconds,
                clock_should_run: stopClock ? 0 : 1,
                details: cardReason || `${cardType.toUpperCase()} Card Stoppage`,
                start_time: Date.now(),
                end_time: stopClock ? null : gameTimeSeconds,
              } as any
            );
            saveGameCache(
              game.game_id || game.id || "",
              useGameStore.getState().game,
              useGamePlayersStore.getState().players
            );
          }
        } catch (err: any) {
          console.warn("Error persisting card to server, queueing offline fallback:", err);
          enqueueOfflineAction("discipline", "game_events_discipline", "POST", {
            majorPayload: {
              game_id: Number(game.game_id || game.id),
              period: game.currentPeriodIndex + 1,
              event_type: "card",
              game_time: gameTimeSeconds,
              clock_should_run: stopClock ? 0 : 1,
              details: cardReason || `${cardType.toUpperCase()} Card Stoppage`,
            },
            cardPayload: {
              team_season_id: Number(teamSeasonVal),
              player_game_id: !isOpp && player?.playerGameId ? Number(player.playerGameId) : null,
              opponent_jersey_number: isOpp && oppCardJersey ? Number(oppCardJersey) : null,
              card_type: cardType,
              card_reason: cardReason || null,
            },
          });
        }
      })();
    } catch (err: any) {
      toast.error("Failed to record card: " + err.message);
    }
  };

  // SUBMIT PENALTY KICK (PK)
  const handlePkSubmit = () => {
    if (!game) return;
    if (isSubmitting) return;

    if (teamTarget === "us" && !pkTakerId) {
      toast.error("Please select an on-field player for the Penalty Kick.");
      return;
    }

    setIsSubmitting(true);

    const isOpp = teamTarget === "opp";
    const taker = players.find((p) => String(p.id) === pkTakerId || String(p.playerGameId) === pkTakerId);

    try {
      const gameTimeSeconds = liveSeconds || useGameStore.getState().getGameTime();
      const ourTeamSeasonId = game.teamSeasonId || (game.isHome ? game.home_team_season_id : game.away_team_season_id);
      const oppTeamSeasonId = game.opponentId || (game.isHome ? game.away_team_season_id : game.home_team_season_id);
      const teamSeasonVal = isOpp ? oppTeamSeasonId : ourTeamSeasonId;
      
      const activeGk = players.find((p) => p.fieldStatus === "onFieldGk");
      const defendingGkPlayerGameId = isOpp ? (activeGk?.playerGameId ? Number(activeGk.playerGameId) : (activeGk?.id ? Number(activeGk.id) : null)) : null;

      const takerPgId = !isOpp && taker ? Number(taker.playerGameId || taker.id) : null;
      const tempMajorId = `temp_major_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const tempPkId = `temp_pk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      let saveActionObj = null;
      if (pkOutcome === "saved" && isOpp && defendingGkPlayerGameId) {
        const tempSaveId = `temp_save_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        saveActionObj = {
          id: tempSaveId,
          game_id: Number(game.game_id || game.id),
          team_season_id: Number(ourTeamSeasonId),
          player_game_id: defendingGkPlayerGameId,
          event_type: "save",
          game_time: gameTimeSeconds,
          period: game.currentPeriodIndex + 1,
        };
      }

      // Goal event object when PK outcome is 'goal'
      const tempGoalId = pkOutcome === "goal" ? `temp_goal_${Date.now()}_${Math.random().toString(36).substring(2, 6)}` : null;
      let goalEventObj: any = null;
      if (pkOutcome === "goal" && tempGoalId) {
        goalEventObj = {
          id: tempGoalId,
          major_event_id: tempMajorId,
          team_season_id: Number(teamSeasonVal),
          scorer_player_game_id: takerPgId,
          assist_player_game_id: null,
          defending_gk_player_game_id: defendingGkPlayerGameId,
          opponent_jersey_number: isOpp && oppPkTakerJersey ? Number(oppPkTakerJersey) : null,
          is_own_goal: false,
          goal_types: JSON.stringify(["penalty_kick"]),
          game_time: gameTimeSeconds,
          period: game.currentPeriodIndex + 1,
        };
      }

      // 1. Synchronously log penalty, major event, and goal event to store (0ms UI latency)
      useGameStore.getState().addPenaltyEvent(
        {
          id: tempPkId,
          major_event_id: tempMajorId,
          team_season_id: Number(teamSeasonVal),
          shooter_player_game_id: takerPgId,
          opponent_jersey_number: isOpp && oppPkTakerJersey ? Number(oppPkTakerJersey) : null,
          outcome: pkOutcome,
        } as any,
        {
          id: tempMajorId,
          game_id: Number(game.game_id || game.id),
          period: game.currentPeriodIndex + 1,
          event_type: "penalty",
          game_time: gameTimeSeconds,
          clock_should_run: stopClock ? 0 : 1,
          details: pkNotes || `Penalty Kick (${pkOutcome.toUpperCase()})`,
          start_time: Date.now(),
          end_time: stopClock ? null : gameTimeSeconds,
        } as any,
        goalEventObj,
        saveActionObj as any
      );

      // Also synchronously log shooter action if our player
      if (!isOpp && takerPgId) {
        const actionType = pkOutcome === "saved" ? "shot" : (pkOutcome === "missed" ? "shot_off_target" : "shot");
        const tempActionId = `temp_act_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        useGameStore.getState().addPlayerAction({
          id: tempActionId,
          game_id: Number(game.game_id || game.id),
          team_season_id: Number(ourTeamSeasonId),
          player_game_id: takerPgId,
          event_type: actionType,
          game_time: gameTimeSeconds,
          period: game.currentPeriodIndex + 1,
        } as any);
      }

      if (stopClock) {
        setIsPausedLocally(true);
      }

      saveGameCache(
        game.game_id || game.id || "",
        useGameStore.getState().game,
        useGamePlayersStore.getState().players
      );

      toast.success(
        pkOutcome === "goal"
          ? "Penalty Kick Goal recorded! ⚽"
          : `Penalty Kick (${pkOutcome.toUpperCase()}) recorded!`
      );

      // Immediately return to match console without delay
      onClose();

      // 2. Background Persistence (Non-blocking)
      (async () => {
        try {
          if (!isOpp && takerPgId) {
            const actionType = pkOutcome === "saved" ? "shot" : (pkOutcome === "missed" ? "shot_off_target" : "shot");
            fetch("/api/game_events_player_actions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                game_id: Number(game.game_id || game.id),
                player_game_id: takerPgId,
                event_type: actionType,
                game_time: gameTimeSeconds,
                period: game.currentPeriodIndex + 1,
              }),
            }).catch((err) => console.error("Error persisting PK shot action:", err));
          }

          if (pkOutcome === "saved" && isOpp && defendingGkPlayerGameId) {
            fetch("/api/game_events_player_actions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                game_id: Number(game.game_id || game.id),
                player_game_id: defendingGkPlayerGameId,
                event_type: "save",
                game_time: gameTimeSeconds,
                period: game.currentPeriodIndex + 1,
              }),
            }).catch((err) => console.error("Error persisting PK GK save action:", err));
          }

          // 1. Create Major Event first so foreign keys succeed
          const majorPayload = {
            game_id: Number(game.game_id || game.id),
            period: game.currentPeriodIndex + 1,
            event_type: "penalty",
            game_time: gameTimeSeconds,
            clock_should_run: stopClock ? 0 : 1,
            details: pkNotes || `Penalty Kick (${pkOutcome.toUpperCase()})`,
            end_time: stopClock ? null : gameTimeSeconds,
          };

          const majorRes = await fetch(`/api/game_events_major`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(majorPayload),
          }).then((r) => r.json());

          if (!majorRes?.id) throw new Error("Failed to create major event record for penalty kick.");

          // 2. If goal, persist goal record linked to major_event_id
          let createdGoalId: number | null = null;
          let newGoalObj: any = null;
          let goalPayload: any = null;
          if (pkOutcome === "goal") {
            goalPayload = {
              major_event_id: Number(majorRes.id),
              team_season_id: Number(teamSeasonVal),
              scorer_player_game_id: takerPgId,
              assist_player_game_id: null,
              defending_gk_player_game_id: defendingGkPlayerGameId,
              opponent_jersey_number: isOpp && oppPkTakerJersey ? Number(oppPkTakerJersey) : null,
              is_own_goal: false,
              goal_types: JSON.stringify(["penalty_kick"]),
            };

            const goalRes = await fetch(`/api/game_events_goals`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(goalPayload),
            }).then((r) => r.json());

            if (goalRes?.id) {
              createdGoalId = Number(goalRes.id);
              newGoalObj = {
                ...goalPayload,
                id: Number(goalRes.id),
                goal_id: Number(goalRes.id),
                game_time: gameTimeSeconds,
                period: game.currentPeriodIndex + 1,
              };
            }
          }

          // 3. Persist penalty record linked to major_event_id and created goal_id
          const penaltyPayload = {
            major_event_id: Number(majorRes.id),
            team_season_id: Number(teamSeasonVal),
            shooter_player_game_id: takerPgId,
            opponent_jersey_number: isOpp && oppPkTakerJersey ? Number(oppPkTakerJersey) : null,
            outcome: pkOutcome,
            goal_id: createdGoalId,
          };

          const pkRes = await fetch(`/api/game_events_penalties`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(penaltyPayload),
          }).then((r) => r.json());

          if (pkRes?.id) {
            useGameStore.getState().replacePenaltyEvent(
              tempPkId,
              {
                ...penaltyPayload,
                id: Number(pkRes.id),
                penalty_id: Number(pkRes.id),
              } as any,
              tempMajorId,
              {
                id: Number(majorRes.id),
                game_id: Number(game.game_id || game.id),
                period: game.currentPeriodIndex + 1,
                event_type: "penalty",
                game_time: gameTimeSeconds,
                clock_should_run: stopClock ? 0 : 1,
                details: pkNotes || `Penalty Kick (${pkOutcome.toUpperCase()})`,
                start_time: Date.now(),
                end_time: stopClock ? null : gameTimeSeconds,
              } as any,
              tempGoalId,
              newGoalObj
            );

            saveGameCache(
              game.game_id || game.id || "",
              useGameStore.getState().game,
              useGamePlayersStore.getState().players
            );
          }
        } catch (err: any) {
          console.warn("Error persisting penalty kick to server, queueing offline fallback:", err);
          enqueueOfflineAction("penalty", "game_events_penalties", "POST", {
            majorPayload: {
              game_id: Number(game.game_id || game.id),
              period: game.currentPeriodIndex + 1,
              event_type: "penalty",
              game_time: gameTimeSeconds,
              clock_should_run: stopClock ? 0 : 1,
              details: pkNotes || `Penalty Kick (${pkOutcome.toUpperCase()})`,
            },
            penaltyPayload: {
              team_season_id: Number(teamSeasonVal),
              shooter_player_game_id: takerPgId,
              opponent_jersey_number: isOpp && oppPkTakerJersey ? Number(oppPkTakerJersey) : null,
              outcome: pkOutcome,
            },
            goalPayload: pkOutcome === "goal" ? {
              team_season_id: Number(teamSeasonVal),
              scorer_player_game_id: takerPgId,
              assist_player_game_id: null,
              defending_gk_player_game_id: defendingGkPlayerGameId,
              opponent_jersey_number: isOpp && oppPkTakerJersey ? Number(oppPkTakerJersey) : null,
              is_own_goal: false,
              goal_types: JSON.stringify(["penalty_kick"]),
            } : null,
          });
        }
      })();
    } catch (err: any) {
      toast.error("Failed to record penalty kick: " + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // SUBMIT STOPPAGE / INJURY / VAR
  const handleStoppageSubmit = () => {
    if (!game) return;
    if (isSubmitting) return;

    setIsSubmitting(true);

    const gameTimeSeconds = liveSeconds || useGameStore.getState().getGameTime();
    const reasonStr =
      stoppageDetails ||
      (eventType === "hydration" ? "Hydration / Water Break" : stoppageCategory.toUpperCase() + " Stoppage");
    const tempMajorId = `temp_stoppage_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    // 1. Synchronous Optimistic Update
    addMajorEvent({
      id: tempMajorId,
      game_id: Number(game.game_id || game.id),
      period: game.currentPeriodIndex + 1,
      event_type: "stoppage",
      game_time: eventStaticGameTime || gameTimeSeconds,
      clock_should_run: stopClock ? 0 : 1,
      details: reasonStr,
      start_time: Date.now(),
      end_time: stopClock ? null : gameTimeSeconds,
    });

    if (stopClock) {
      setIsPausedLocally(true);
    }

    // Save device cache snapshot synchronously
    saveGameCache(
      game.game_id || game.id || "",
      useGameStore.getState().game,
      useGamePlayersStore.getState().players
    );

    // Always close modal immediately upon recording stoppage to prevent duplicate clicks
    setIsSubmitting(false);
    onClose();

    const queuedSubs = getPendingSubsSync();
    if (queuedSubs.length > 0) {
      toast.info(`${queuedSubs.length} pending sub(s) ready in the Upcoming Subs panel.`);
    }

    // 2. Background Persistence
    startTransition(async () => {
      try {
        const newMajor = await fetch(`/api/game_events_major`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            game_id: Number(game.game_id || game.id),
            event_type: "stoppage",
            period: game.currentPeriodIndex + 1,
            game_time: eventStaticGameTime || gameTimeSeconds,
            clock_should_run: stopClock ? 0 : 1,
            details: reasonStr,
            end_time: stopClock ? null : gameTimeSeconds,
          }),
        }).then((r) => r.json());

        if (newMajor?.id) {
          // Replace temp ID with server ID if needed
        }
      } catch (err: any) {
        console.error("Failed to log stoppage to server:", err);
      }
    });
  };

  // SHARED IN-EVENT SUBSTITUTIONS WIDGET (RENDERED ON ALL EVENT TABS)
  const renderSubstitutionsWidget = () => (
    <div className="p-2 bg-background/50 border border-border/60 rounded-xl mt-2 text-xs">
      <div
        className="flex items-center justify-between cursor-pointer select-none py-0.5"
        onClick={() => setIsSubWidgetExpanded(!isSubWidgetExpanded)}
      >
        <div className="flex items-center gap-1.5 font-bold text-text">
          <ArrowRightLeft size={13} className="text-primary" />
          <span>Substitutions During Event / Stoppage {pendingSubs.length > 0 ? `(${pendingSubs.length} queued)` : ""}</span>
        </div>
        <span className="text-[10px] font-extrabold text-primary hover:underline">
          {isSubWidgetExpanded ? "Collapse ▲" : "+ Add Subs ▼"}
        </span>
      </div>

      {isSubWidgetExpanded && (
        <div className="pt-2 border-t border-border/40 space-y-2.5 mt-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-muted">Select players to substitute:</span>
            <Checkbox
              label="Include Exhausted Players (Override)"
              checked={allowExhaustedOverride}
              onChange={(val: any) => setAllowExhaustedOverride(typeof val === "boolean" ? val : Boolean(val?.target?.checked))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select
              label="Player OUT (On-Field)"
              value={stoppageSubOutId}
              onChange={(e: any) => setStoppageSubOutId(e.target.value)}
              options={[{ value: "", label: "-- Select Player OUT --" }, ...subOutOptions]}
            />
            <Select
              label="Player IN (Bench Reserve)"
              value={stoppageSubInId}
              onChange={(e: any) => setStoppageSubInId(e.target.value)}
              options={[{ value: "", label: "-- Select Player IN --" }, ...subInOptions]}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="xs"
              onClick={handleQueueStoppageSub}
              disabled={!stoppageSubOutId || !stoppageSubInId}
              className="font-bold text-[10px]"
            >
              <span>Queue for Restart</span>
            </Button>
            <Button
              variant="primary"
              size="xs"
              onClick={handleExecuteSubImmediately}
              disabled={!stoppageSubOutId || !stoppageSubInId}
              className="font-bold text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <span>Enter Sub Now ⚡</span>
            </Button>
          </div>
        </div>
      )}

      {pendingSubs.length > 0 && (
        <div className="pt-1.5 border-t border-border/40 space-y-1 mt-1.5">
          <span className="text-[10px] font-bold text-muted block">Queued Pending Subs ({pendingSubs.length}):</span>
          <div className="space-y-1">
            {pendingSubs.map((sub) => {
              const inP = players.find((p) => String(p.playerGameId || p.id) === String(sub.inPlayerId));
              const outP = players.find((p) => String(p.playerGameId || p.id) === String(sub.outPlayerId));
              return (
                <div key={sub.subId} className="text-[10px] font-semibold bg-surface p-1.5 rounded-lg border flex justify-between items-center gap-2">
                  <span className="truncate">Out: #{outP?.jerseyNumber || "?"} {outP?.fullName || "Player"} 🔄 In: #{inP?.jerseyNumber || "?"} {inP?.fullName || "Player"}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => handleExecuteSingleQueuedSub(sub.subId)}
                      className="px-1.5 py-0.5 text-[9px] font-bold border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                    >
                      Execute Now ⚡
                    </Button>
                    <button
                      onClick={() => handleDeleteSingleQueuedSub(sub.subId)}
                      className="p-1 text-rose-500 hover:bg-rose-500/10 rounded transition-colors"
                      title="Cancel sub"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      closeOnOverlayClick={false}
      title="Record Major Match Event"
      subtitle="Immediate event logging with clock controls"
      size="lg"
    >
      <div className="flex flex-col max-h-[75vh] sm:max-h-[80vh] text-xs">
        {/* Scrollable Modal Content Body */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-3 pb-2 min-h-0">
          {/* Header Bar: Active Game Clock, Static Event Game Time, and Event Duration Timer */}
          <div className="flex flex-wrap items-center justify-between p-3 bg-surface border border-border/80 rounded-xl shadow-2xs gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* 1. Active Game Clock (responsive to pause/run toggle) */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Active Game Clock:</span>
                <span className={`font-mono font-black text-xs px-2 py-0.5 rounded-md border ${
                  stopClock
                    ? "bg-amber-500/10 text-amber-500 border-amber-500/30 font-bold"
                    : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                }`}>
                  {formatSecondsToMmss(liveSeconds)}
                </span>
              </div>

              {/* 2. Game Time of the Event (Static timestamp, not a ticking clock) */}
              <div className="flex items-center gap-1.5 bg-slate-500/10 border border-slate-500/30 px-2 py-0.5 rounded-md text-slate-300 font-mono font-bold text-xs">
                <span className="text-[9px] uppercase font-black tracking-wider text-slate-400">Event Game Time:</span>
                <span className="text-xs font-black text-white">{formatSecondsToMmss(eventStaticGameTime)}</span>
              </div>

              {/* 3. Elapsed Time of the Event (Live timer: how long has this event/stoppage been active) */}
              <div className="flex items-center gap-1.5 bg-indigo-500/10 border border-indigo-500/30 px-2 py-0.5 rounded-md text-indigo-400 font-mono font-bold text-xs">
                <span className="text-[9px] uppercase font-black tracking-wider text-indigo-400/80">Event Elapsed:</span>
                <span className="text-xs font-black text-indigo-300 animate-pulse">{formatSecondsToMmss(eventDurationSeconds)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {Boolean(game?.settings?.autoStopClockOnMajorEvent) && (
                <span className="text-[9px] font-bold text-muted hidden sm:inline-block">
                  {shouldAutoStopClockOnMajorEvent(game)
                    ? "NFHS: Clock stops on major events"
                    : `NFHS (+${game?.settings?.mercyRuleGoalDiff ?? 5} lead): Continuous clock`}
                </span>
              )}
              <button
                type="button"
                onClick={handleClockToggleClick}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-black transition-all cursor-pointer shadow-2xs ${
                  stopClock
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-500 hover:bg-amber-500/25"
                    : "bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25"
                }`}
              >
                {stopClock ? (
                  <>
                    <PauseCircle size={15} className="text-amber-500 animate-pulse" />
                    <span>Clock Paused ⏸️</span>
                  </>
                ) : (
                  <>
                    <PlayCircle size={15} className="text-emerald-400" />
                    <span>Clock Running ⏱️</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Quick Action Event Type Button Bar */}
          <div className="space-y-1">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-muted">
              Select Event Type
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {[
                { type: "goal", label: "Goal", icon: Trophy, color: "text-emerald-500" },
                { type: "card", label: "Card", icon: ShieldAlert, color: "text-amber-500" },
                { type: "pk", label: "PK", icon: Target, color: "text-blue-500" },
                { type: "injury", label: "Injury", icon: Activity, color: "text-rose-500" },
                { type: "hydration", label: "Water", icon: Droplets, color: "text-cyan-400" },
                { type: "weather", label: "Delay", icon: Zap, color: "text-yellow-500" },
                { type: "var", label: "VAR", icon: Tv, color: "text-indigo-500" },
                { type: "stoppage", label: "Pause", icon: PauseCircle, color: "text-slate-500" },
              ].map(({ type, label, icon: Icon, color }) => (
                <button
                  key={type}
                  onClick={() => {
                    setEventType(type as MajorEventType);
                    if (type === "injury" || type === "hydration" || type === "weather" || type === "var" || type === "stoppage") {
                      setStoppageCategory(type === "hydration" ? "stoppage" : type as any);
                      if (type === "hydration") {
                        setStoppageDetails("Hydration / Water Break");
                      }
                    }
                  }}
                  className={`flex flex-col items-center justify-center p-2 rounded-xl border transition-all text-center cursor-pointer ${
                    eventType === type || (eventType === "stoppage" && stoppageCategory === type)
                      ? "bg-primary text-white border-primary shadow-sm font-extrabold"
                      : "bg-surface border-border text-muted hover:border-primary/50 hover:text-text font-bold"
                  }`}
                >
                  <Icon size={16} className={eventType === type ? "text-white" : color} />
                  <span className="text-[10px] mt-1 tracking-tight">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* TEAM TARGET TOGGLE (Us vs Opponent) */}
          {(eventType === "goal" || eventType === "card" || eventType === "pk") && (
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Team:</span>
              <div className="flex gap-1.5 flex-1">
                <button
                  onClick={() => setTeamTarget("us")}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                    teamTarget === "us"
                      ? "bg-primary text-white border-primary shadow-xs"
                      : "bg-surface border-border text-muted hover:border-primary/50"
                  }`}
                >
                  Our Team
                </button>
                <button
                  onClick={() => setTeamTarget("opp")}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                    teamTarget === "opp"
                      ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                      : "bg-surface border-border text-muted hover:border-amber-600/50"
                  }`}
                >
                  {opponentShortName}
                </button>
              </div>
            </div>
          )}

          {/* ⚽ GOAL FORM */}
          {eventType === "goal" && (
            <div className="space-y-3.5 pt-2 border-t border-border/40">
              {/* Goal Type Selector: Standard Goal vs Own Goal */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
                  Goal Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsOwnGoal(false)}
                    className={`py-2 px-3 rounded-xl border text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      !isOwnGoal
                        ? "bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-400 shadow-2xs"
                        : "bg-surface border-border text-muted hover:border-emerald-500/40"
                    }`}
                  >
                    <Trophy size={14} className={!isOwnGoal ? "text-emerald-500" : "text-muted"} />
                    <span>Standard Goal ⚽</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOwnGoal(true)}
                    className={`py-2 px-3 rounded-xl border text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      isOwnGoal
                        ? "bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-400 shadow-2xs"
                        : "bg-surface border-border text-muted hover:border-rose-500/40"
                    }`}
                  >
                    <AlertTriangle size={14} className={isOwnGoal ? "text-rose-500" : "text-muted"} />
                    <span>Own Goal ⚠️</span>
                  </button>
                </div>
              </div>

              {/* OWN GOAL SCORE EXPLANATION BANNER */}
              {isOwnGoal && (
                teamTarget === "us" ? (
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/40 rounded-xl space-y-1 text-emerald-600 dark:text-emerald-400">
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                      <span>⚽ OPPONENT OWN GOAL (+1 to Our Team)</span>
                    </div>
                    <p className="text-[11px] font-medium text-text/80">
                      An opponent player accidentally put the ball into <strong>THEIR OWN NET</strong>.
                    </p>
                    <div className="pt-0.5 text-xs font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <span>➡️ Score Effect:</span>
                      <span className="bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded">
                        +1 Goal to OUR TEAM
                      </span>
                    </div>
                    <p className="text-[10px] text-muted pt-1 border-t border-emerald-500/20">
                      No individual player goal credit will be recorded.
                    </p>
                  </div>
                ) : (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-xl space-y-1 text-amber-600 dark:text-amber-400">
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <AlertTriangle size={16} className="text-amber-500 shrink-0" />
                      <span>⚠️ OUR TEAM OWN GOAL (+1 to {opponentShortName})</span>
                    </div>
                    <p className="text-[11px] font-medium text-text/80">
                      A player on our team accidentally put the ball into <strong>OUR OWN NET</strong>.
                    </p>
                    <div className="pt-0.5 text-xs font-black text-rose-500 flex items-center gap-1">
                      <span>➡️ Score Effect:</span>
                      <span className="bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded text-rose-600 dark:text-rose-400">
                        +1 Goal to {opponentShortName}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted pt-1 border-t border-amber-500/20">
                      No individual player goal credit will be recorded.
                    </p>
                  </div>
                )
              )}

              {/* PLAYER SELECTION DROPDOWNS: Rendered ONLY for Standard Goals (isOwnGoal === false) */}
              {!isOwnGoal && (
                teamTarget === "us" ? (
                  <>
                    <Select
                      label="Goal Scorer (On-Field Players Only)"
                      value={goalScorerId}
                      onChange={(e: any) => setGoalScorerId(e.target.value)}
                      options={[{ value: "", label: "-- Select Scorer --" }, ...scorerOptions]}
                    />
                    <Select
                      label="Assist By (Optional)"
                      value={goalAssistId}
                      onChange={(e: any) => setGoalAssistId(e.target.value)}
                      options={[{ value: "", label: "-- None (Optional) --" }, ...assistOptions]}
                    />
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Opponent Scorer # (Optional)"
                      placeholder="e.g. 9"
                      value={oppScorerJersey}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOppScorerJersey(e.target.value)}
                    />
                    <Input
                      label="Opponent Assist # (Optional)"
                      placeholder="e.g. 10"
                      value={oppAssistJersey}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOppAssistJersey(e.target.value)}
                    />
                  </div>
                )
              )}

              {/* Goal Method Checkboxes */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
                  Goal Method / Type
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {GOAL_METHOD_OPTIONS.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleMethod(id)}
                      className={`py-1 px-2 rounded-lg text-[10px] font-bold border transition-all text-left flex items-center justify-between ${
                        selectedMethods.has(id)
                          ? "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                          : "bg-surface border-border text-muted hover:border-emerald-500/40"
                      }`}
                    >
                      <span>{label}</span>
                      {selectedMethods.has(id) && <Check size={12} className="text-emerald-500" />}
                    </button>
                  ))}
                </div>
              </div>

              <Input
                label="Stoppage Details / Goal Notes (Optional)"
                placeholder="e.g. Deflected off defender, Kickoff restart notes"
                value={goalNotes}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setGoalNotes(e.target.value)}
              />

              {renderSubstitutionsWidget()}
            </div>
          )}

          {/* 🟨 DISCIPLINE / CARD FORM */}
          {eventType === "card" && (
            <div className="space-y-3.5 pt-2 border-t border-border/40">
              {teamTarget === "us" ? (
                <Select
                  label="Select Player"
                  value={cardPlayerId}
                  onChange={(e: any) => setCardPlayerId(e.target.value)}
                  options={[{ value: "", label: "-- Player --" }, ...cardPlayerOptions]}
                />
              ) : (
                <Input
                  label="Opponent Jersey # (Optional)"
                  placeholder="e.g. 4"
                  value={oppCardJersey}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOppCardJersey(e.target.value)}
                />
              )}

              <Select
                label="Card Type"
                value={cardType}
                onChange={(e: any) => setCardType(e.target.value as any)}
                options={[
                  { value: "yellow", label: "Yellow Card" },
                  { value: "red", label: "Red Card (Ejection)" },
                  { value: "yellow_red", label: "Second Yellow (Red)" },
                ]}
              />

              <Input
                label="Reason for Card (Optional)"
                placeholder="e.g. Unsporting Behavior / Tactical Foul"
                value={cardReason}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCardReason(e.target.value)}
              />

              {renderSubstitutionsWidget()}
            </div>
          )}

          {/* 🎯 PENALTY KICK (PK) FORM */}
          {eventType === "pk" && (
            <div className="space-y-3.5 pt-2 border-t border-border/40">
              {teamTarget === "us" ? (
                <Select
                  label="PK Taker (On-Field Players Only)"
                  value={pkTakerId}
                  onChange={(e: any) => setPkTakerId(e.target.value)}
                  options={[{ value: "", label: "-- Select Taker --" }, ...pkTakerOptions]}
                />
              ) : (
                <Input
                  label="Opponent Taker Jersey # (Optional)"
                  placeholder="e.g. 10"
                  value={oppPkTakerJersey}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOppPkTakerJersey(e.target.value)}
                />
              )}

              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
                  Penalty Kick Result
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: "goal", label: "Goal ⚽", class: "hover:border-emerald-500" },
                    { id: "saved", label: "Saved 🧤", class: "hover:border-blue-500" },
                    { id: "missed", label: "Missed ❌", class: "hover:border-rose-500" },
                    { id: "hit_post", label: "Hit Post 🥅", class: "hover:border-amber-500" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPkOutcome(item.id as any);
                        if (item.id === "goal") setIsReboundGoal(false);
                      }}
                      className={`py-2 px-1 rounded-xl text-xs font-black border transition-all text-center cursor-pointer ${
                        pkOutcome === item.id
                          ? "bg-primary text-white border-primary shadow-xs"
                          : `bg-surface border-border text-muted ${item.class}`
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {pkOutcome !== "goal" && (
                <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl space-y-2">
                  <Checkbox
                    label="Rebound / Follow-up Goal Scored?"
                    checked={isReboundGoal}
                    onChange={(val: any) => {
                      const isChecked = typeof val === "boolean" ? val : Boolean(val?.target?.checked);
                      setIsReboundGoal(isChecked);
                    }}
                  />
                  {isReboundGoal && (
                    <p className="text-[10px] text-muted flex items-center gap-1">
                      <CornerDownRight size={12} className="text-primary" />
                      <span>Saves initial PK result and logs follow-up goal event + kickoff stoppage.</span>
                    </p>
                  )}
                </div>
              )}

              <Input
                label="Stoppage Details / PK Notes (Optional)"
                placeholder="e.g. Hand ball in penalty box, Ref stoppage notes"
                value={pkNotes}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPkNotes(e.target.value)}
              />

              {renderSubstitutionsWidget()}
            </div>
          )}

          {/* ⏸️ STOPPAGE FORM (Injury, Water/Hydration, Weather, VAR, Other) */}
          {(eventType === "injury" || eventType === "hydration" || eventType === "weather" || eventType === "var" || eventType === "stoppage") && (
            <div className="space-y-4 pt-2 border-t border-border/40">
              <Input
                label="Stoppage Reason / Details (Optional)"
                placeholder="e.g. Head Injury Evaluation, Ref Timeout, Water Break"
                value={stoppageDetails}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setStoppageDetails(e.target.value)}
              />

              {renderSubstitutionsWidget()}
            </div>
          )}

          {/* PENDING SUB CONFIRMATION PROMPT */}
          {showPendingSubPrompt && pendingSubs.length > 0 && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold">
                <ArrowRightLeft size={16} />
                <span>Execute {pendingSubs.length} Queued Substitutions?</span>
              </div>
              <p className="text-[11px] text-muted">
                You have {pendingSubs.length} substitution(s) queued for this restart. Would you like to confirm and execute them before resuming match time?
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => handleEndStoppageAndResume(false)}
                  disabled={isPending}
                  className="text-[10px]"
                >
                  Resume Without Executing
                </Button>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => handleEndStoppageAndResume(true)}
                  disabled={isPending}
                  className="text-[10px] font-bold"
                >
                  Confirm Subs & Resume Play
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* UNIFIED STICKY BOTTOM FOOTER ACTION BAR */}
        <div className="shrink-0 flex items-center justify-between gap-2 pt-2.5 mt-1 border-t border-border/60 bg-surface/95 backdrop-blur-xs">
          {activeStoppage ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleCancelStoppage}
              className="text-rose-500 hover:text-rose-600 border-rose-500/30 text-xs flex items-center gap-1 font-bold"
            >
              <Trash2 size={14} />
              <span>Cancel Stoppage</span>
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
          )}

          {eventType === "goal" ? (
            <Button
              variant="primary"
              size="sm"
              onClick={handleGoalSubmit}
              disabled={isPending || isSubmitting}
              isLoading={isSubmitting}
            >
              {isSubmitting ? "Recording Goal..." : "Record Goal ⚽"}
            </Button>
          ) : eventType === "card" ? (
            <Button
              variant="primary"
              size="sm"
              onClick={handleCardSubmit}
              disabled={isPending || isSubmitting}
              isLoading={isSubmitting}
            >
              {isSubmitting ? "Recording Card..." : "Record Card 🟨🟥"}
            </Button>
          ) : eventType === "pk" ? (
            <Button
              variant="primary"
              size="sm"
              onClick={handlePkSubmit}
              disabled={isPending || isSubmitting}
              isLoading={isSubmitting}
            >
              {isSubmitting ? "Logging PK..." : "Log Penalty Kick 🎯"}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={handleStoppageSubmit}
              disabled={isPending || isSubmitting}
              isLoading={isSubmitting}
            >
              {isSubmitting ? "Logging Stoppage..." : "Log Stoppage ⏸️"}
            </Button>
          )}
        </div>
      </div>
    </Modal>

    {/* Confirmation Dialog: 3 Scenarios for Clock Pause */}
    <Dialog
      isOpen={showSplitConfirmDialog}
      onClose={() => setShowSplitConfirmDialog(false)}
      title="Pause Match Clock?"
      type="confirm"
      size="md"
      confirmText={`Yes, Pause Clock at Current Time (${formatSecondsToMmss(Math.max(liveSeconds, useGameStore.getState().getGameTime()))})`}
      extraButtonText={`Pause from Event Start (${formatSecondsToMmss(eventStaticGameTime)})`}
      onExtraButton={handlePauseFromEventStart}
      cancelText="Keep Clock Running"
      onConfirm={handleConfirmSplitToPause}
      message={`This event started at ${formatSecondsToMmss(eventStaticGameTime)} with a running match clock.\n\nThe match clock has reached ${formatSecondsToMmss(Math.max(liveSeconds, useGameStore.getState().getGameTime()))} (${formatSecondsToMmss(Math.max(0, Math.max(liveSeconds, useGameStore.getState().getGameTime()) - eventStaticGameTime))} elapsed).\n\nWould you like to pause the clock at the current time, or treat the entire event as a stopped clock from the start?`}
    />
    </>
  );
}
