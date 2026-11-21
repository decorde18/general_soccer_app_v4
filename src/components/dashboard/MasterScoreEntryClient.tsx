"use client";

import React, { useState, useMemo, useTransition, useEffect } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  Trophy,
  Calendar,
  Search,
  Filter,
  CheckCircle,
  Clock,
  MapPin,
  Edit3,
  Plus,
  SquareChevronRight,
  ShieldCheck,
  Check,
  X,
  Zap,
  Save,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Select from "@/components/ui/Select";
import LocationLink from "@/components/shared/LocationLink";
import Link from "next/link";
import QuickScoreModal from "@/components/dashboard/QuickScoreModal";
import GameSchedulerModal from "@/components/dashboard/GameSchedulerModal";
import { formatDateStandard, formatTimeStandard } from "@/components/ui/DateSelect";
import { recordQuickScore } from "@/lib/actions/quickScore-actions";
import { apiFetch } from "@/app/api/fetcher";
import { toast } from "sonner";

export interface MasterGameRow {
  id: number;
  seasonId: number;
  seasonName: string;
  homeTeamSeasonId: number;
  homeTeamName: string;
  homeClubName: string;
  awayTeamSeasonId: number;
  awayTeamName: string;
  awayClubName: string;
  status: string;
  gameType: string;
  startDate: string;
  startTime: string | null;
  locationId?: number | null;
  locationName: string | null;
  sublocationName?: string | null;
  homeScore: number | null;
  awayScore: number | null;
  finalStatus: string | null;
  leagueName?: string | null;
  countsForStandings?: boolean;
}

interface MasterScoreEntryClientProps {
  initialGames: MasterGameRow[];
  canManage: boolean;
}

function formatDate(dateStr: string) {
  return formatDateStandard(dateStr);
}

function formatTime(timeStr: string | null) {
  return formatTimeStandard(timeStr);
}

function extractAgeGroup(game: MasterGameRow): string | null {
  const combined = `${game.leagueName || ""} ${game.homeTeamName || ""} ${game.awayTeamName || ""}`;
  const uMatch = combined.match(/\bU-?(\d{1,2})\b/i);
  if (uMatch) return `U${uMatch[1]}`;
  const gMatch = combined.match(/\b[BG](20\d{2})(?:\/\d{2})?\b/i);
  if (gMatch) {
    const birthYear = Number(gMatch[1]);
    if (birthYear >= 2006 && birthYear <= 2020) {
      return `U${2026 - birthYear}`;
    }
  }
  if (/\bVarsity\b/i.test(combined)) return "Varsity";
  if (/\bJV\b|\bJunior Varsity\b/i.test(combined)) return "JV";
  return null;
}

export default function MasterScoreEntryClient({
  initialGames,
  canManage,
}: MasterScoreEntryClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [games, setGames] = useState<MasterGameRow[]>(initialGames);
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "completed">(() => {
    const s = searchParams.get("status");
    return s === "pending" || s === "completed" ? s : "all";
  });
  const [gameTypeFilter, setGameTypeFilter] = useState<string>(() => searchParams.get("type") || "all");
  const [standingsFilter, setStandingsFilter] = useState<"all" | "yes" | "no">(() => {
    const st = searchParams.get("standings");
    return st === "yes" || st === "no" ? st : "all";
  });

  // Season & Specific Tournament Filters
  const seasonOptions = useMemo(() => {
    const map = new Map<number, string>();
    games.forEach((g) => {
      if (g.seasonId && g.seasonName) map.set(g.seasonId, g.seasonName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [games]);

  const [seasonFilter, setSeasonFilter] = useState<string>(() => searchParams.get("season") || "all");

  const leagueOptions = useMemo(() => {
    const set = new Set<string>();
    games.forEach((g) => {
      if (g.leagueName) set.add(g.leagueName);
    });
    return Array.from(set).sort();
  }, [games]);

  const [leagueFilter, setLeagueFilter] = useState<string>(() => searchParams.get("league") || "all");

  const ageOptions = useMemo(() => {
    const set = new Set<string>();
    games.forEach((g) => {
      const age = extractAgeGroup(g);
      if (age) set.add(age);
    });
    return Array.from(set).sort((a, b) => {
      const numA = Number(a.replace(/\D/g, "")) || 999;
      const numB = Number(b.replace(/\D/g, "")) || 999;
      if (numA !== numB) return numA - numB;
      return a.localeCompare(b);
    });
  }, [games]);

  const [ageFilter, setAgeFilter] = useState<string>(() => searchParams.get("age") || "all");

  // Sync filters to URL query params
  useEffect(() => {
    const params = new URLSearchParams();
    if (seasonFilter !== "all") params.set("season", seasonFilter);
    if (leagueFilter !== "all") params.set("league", leagueFilter);
    if (ageFilter !== "all") params.set("age", ageFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (gameTypeFilter !== "all") params.set("type", gameTypeFilter);
    if (standingsFilter !== "all") params.set("standings", standingsFilter);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());

    const qs = params.toString();
    const targetUrl = qs ? `${pathname}?${qs}` : pathname;
    router.replace(targetUrl, { scroll: false });
  }, [seasonFilter, leagueFilter, ageFilter, statusFilter, gameTypeFilter, standingsFilter, searchQuery, pathname, router]);

  // Inline Batch Edit State
  const [isBatchEditMode, setIsBatchEditMode] = useState(false);
  const [batchScores, setBatchScores] = useState<Record<number, { home: string | number; away: string | number }>>({});
  const [isSavingBatch, startBatchTransition] = useTransition();

  const [quickScoreGame, setQuickScoreGame] = useState<MasterGameRow | null>(null);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // Filtered games
  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      // 1. Season Filter (Default to current season)
      if (seasonFilter !== "all" && String(g.seasonId) !== seasonFilter) return false;

      // 2. Tournament / League Filter
      if (leagueFilter !== "all" && g.leagueName !== leagueFilter) return false;

      // 2b. Age Filter
      if (ageFilter !== "all" && extractAgeGroup(g) !== ageFilter) return false;

      // 3. Status Filter
      if (statusFilter === "pending" && g.status === "completed") return false;
      if (statusFilter === "completed" && g.status !== "completed") return false;

      // 4. Game Type Filter
      if (gameTypeFilter !== "all" && g.gameType !== gameTypeFilter) return false;

      // 5. Standings Filter
      if (standingsFilter === "yes" && g.countsForStandings === false) return false;
      if (standingsFilter === "no" && g.countsForStandings !== false) return false;

      // 6. Search Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const home = `${g.homeClubName} ${g.homeTeamName}`.toLowerCase();
        const away = `${g.awayClubName} ${g.awayTeamName}`.toLowerCase();
        const location = (g.locationName || "").toLowerCase();
        const season = (g.seasonName || "").toLowerCase();
        const league = (g.leagueName || "").toLowerCase();

        return (
          home.includes(q) ||
          away.includes(q) ||
          location.includes(q) ||
          season.includes(q) ||
          league.includes(q)
        );
      }

      return true;
    });
  }, [games, seasonFilter, leagueFilter, ageFilter, statusFilter, gameTypeFilter, standingsFilter, searchQuery]);

  // Update batch score input values
  const handleBatchInputChange = (gameId: number, field: "home" | "away", val: string) => {
    setBatchScores((prev) => {
      const current = prev[gameId] || {
        home: games.find((g) => g.id === gameId)?.homeScore ?? "",
        away: games.find((g) => g.id === gameId)?.awayScore ?? "",
      };
      return {
        ...prev,
        [gameId]: {
          ...current,
          [field]: val,
        },
      };
    });
  };

  // Save all batch scores (optimistic UI update + background persistence with rollback)
  const handleSaveAllBatchScores = async () => {
    const updatesToProcess = Object.entries(batchScores).filter(([_, s]) => s.home !== "" && s.away !== "");
    if (updatesToProcess.length === 0) {
      toast.error("No valid scores entered to save.");
      return;
    }

    const previousGames = games;
    const previousBatchScores = batchScores;
    const optimisticPatch = new Map<number, { homeScore: number; awayScore: number }>();
    for (const [gameIdStr, scoreObj] of updatesToProcess) {
      optimisticPatch.set(Number(gameIdStr), {
        homeScore: Number(scoreObj.home),
        awayScore: Number(scoreObj.away),
      });
    }

    // 1. Apply optimistic update immediately
    setGames((prev) =>
      prev.map((g) => {
        const patch = optimisticPatch.get(g.id);
        return patch
          ? { ...g, homeScore: patch.homeScore, awayScore: patch.awayScore, status: "completed" }
          : g;
      })
    );
    setBatchScores({});
    setIsBatchEditMode(false);

    // 2. Persist to server in parallel and roll back on failure
    startBatchTransition(async () => {
      try {
        const results = await Promise.allSettled(
          updatesToProcess.map(async ([gameIdStr, scoreObj]) => {
            const gameId = Number(gameIdStr);
            const homeScoreNum = Number(scoreObj.home);
            const awayScoreNum = Number(scoreObj.away);
            const targetGame = previousGames.find((g) => g.id === gameId);
            const countsForStandings = targetGame?.countsForStandings ?? true;

            let res: any;
            try {
              res = await recordQuickScore({
                gameId,
                homeScore: homeScoreNum,
                awayScore: awayScoreNum,
                countsForStandings,
              });
            } catch (actionErr: any) {
              if (actionErr.message?.includes("was not found on the server") || actionErr.message?.includes("Server Action")) {
                res = await apiFetch("games/quick-score", "POST", {
                  gameId,
                  homeScore: homeScoreNum,
                  awayScore: awayScoreNum,
                  countsForStandings,
                });
              } else {
                throw actionErr;
              }
            }
            if (!res?.success) {
              throw new Error(res?.error || `Failed to save game #${gameId}`);
            }
            return gameId;
          })
        );

        const failedGameIds = new Set<number>();
        let savedCount = 0;
        results.forEach((result, idx) => {
          const gameId = Number(updatesToProcess[idx][0]);
          if (result.status === "fulfilled") {
            savedCount++;
          } else {
            failedGameIds.add(gameId);
          }
        });

        if (failedGameIds.size > 0) {
          setGames((prev) =>
            prev.map((g) =>
              failedGameIds.has(g.id)
                ? (previousGames.find((orig) => orig.id === g.id) ?? g)
                : g
            )
          );
          toast.error(`Saved ${savedCount} match(es), but ${failedGameIds.size} failed and were reverted.`);
        } else {
          toast.success(`Successfully recorded scores for ${savedCount} matches!`);
        }
      } catch (err: any) {
        setGames(previousGames);
        setBatchScores(previousBatchScores);
        toast.error("Error saving batch scores: " + err.message);
      }
    });
  };

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-md">
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-primary/5 via-accent/5 to-primary/5" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-bold uppercase tracking-wider">
              <Trophy size={14} />
              <span>Score Reporting Center</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-text tracking-tight">
              Master Score Reporting & Match Entry
            </h1>
            <p className="text-xs text-muted max-w-2xl">
              Report and update scores for any match across all leagues, tournaments, friendlies, and playoff fixtures. Toggle whether games count for league standings points.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
            {canManage && (
              <>
                <button
                  onClick={() => setIsBatchEditMode(!isBatchEditMode)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-extrabold rounded-xl border transition-all cursor-pointer ${
                    isBatchEditMode
                      ? "bg-amber-500 text-white border-amber-500 shadow-md"
                      : "bg-surface border-border text-text hover:border-primary/50"
                  }`}
                  title="Toggle clean batch score entry mode for all filtered games"
                >
                  <Zap size={15} />
                  <span>{isBatchEditMode ? "Exit Batch Mode" : "⚡ Batch Quick Edit Scores"}</span>
                </button>

                {isBatchEditMode && (
                  <button
                    onClick={handleSaveAllBatchScores}
                    disabled={isSavingBatch}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md transition-all cursor-pointer"
                  >
                    <Save size={15} />
                    <span>{isSavingBatch ? "Saving..." : "Save All Scores"}</span>
                  </button>
                )}

                <button
                  onClick={() => setIsScheduleModalOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold text-white bg-primary hover:bg-primary/90 rounded-xl shadow-md transition-all cursor-pointer"
                >
                  <Plus size={16} />
                  <span>Schedule Match</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* FILTER CONTROLS */}
      <div className="bg-surface border border-border/80 p-5 rounded-2xl shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-border/50 pb-2.5">
          <div className="flex items-center gap-2">
            <Filter size={16} className="text-primary" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
              Filter Matches & Fixtures
            </h3>
          </div>
          <button
            onClick={() => setIsMobileFilterOpen(!isMobileFilterOpen)}
            className="sm:hidden text-xs font-bold text-primary flex items-center gap-1 cursor-pointer py-1 px-2.5 bg-primary/10 rounded-lg"
          >
            <Filter size={13} />
            <span>{isMobileFilterOpen ? "Hide Filters" : "Show Filters"}</span>
          </button>
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 items-center ${isMobileFilterOpen ? "grid" : "hidden sm:grid"}`}>
          {/* Season Filter */}
          <div>
            <Select
              width="full"
              showPlaceholder={false}
              value={seasonFilter}
              onChange={(e: any) => setSeasonFilter(e.target.value)}
              options={[
                { value: "all", label: "All Seasons" },
                ...seasonOptions.map((s) => ({ value: String(s.id), label: s.name })),
              ]}
            />
          </div>

          {/* Tournament / Specific League Filter */}
          <div>
            <Select
              width="full"
              showPlaceholder={false}
              value={leagueFilter}
              onChange={(e: any) => setLeagueFilter(e.target.value)}
              options={[
                { value: "all", label: "All Tournaments & Leagues" },
                ...leagueOptions.map((l) => ({ value: l, label: l })),
              ]}
            />
          </div>

          {/* Age Group Filter */}
          <div>
            <Select
              width="full"
              showPlaceholder={false}
              value={ageFilter}
              onChange={(e: any) => setAgeFilter(e.target.value)}
              options={[
                { value: "all", label: "All Ages" },
                ...ageOptions.map((a) => ({ value: a, label: a })),
              ]}
            />
          </div>

          {/* Status Filter */}
          <div>
            <Select
              width="full"
              showPlaceholder={false}
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value as any)}
              options={[
                { value: "all", label: "All Match Statuses" },
                { value: "pending", label: "Pending / Scheduled Only" },
                { value: "completed", label: "Completed Only" },
              ]}
            />
          </div>

          {/* Match Type Filter */}
          <div>
            <Select
              width="full"
              showPlaceholder={false}
              value={gameTypeFilter}
              onChange={(e: any) => setGameTypeFilter(e.target.value)}
              options={[
                { value: "all", label: "All Match Types" },
                { value: "league", label: "League Matches" },
                { value: "tournament", label: "Tournament Matches" },
                { value: "friendly", label: "Friendlies" },
                { value: "playoff", label: "Playoffs" },
              ]}
            />
          </div>

          {/* Standings Filter */}
          <div>
            <Select
              width="full"
              showPlaceholder={false}
              value={standingsFilter}
              onChange={(e: any) => setStandingsFilter(e.target.value as any)}
              options={[
                { value: "all", label: "All Standings Options" },
                { value: "yes", label: "Counts for Standings" },
                { value: "no", label: "Does Not Count" },
              ]}
            />
          </div>

          {/* Search Query */}
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search team or venue..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-background border border-border/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-text placeholder:text-muted/65 transition-all"
            />
          </div>
        </div>
      </div>

      {/* BATCH EDIT MODE BANNER */}
      {isBatchEditMode && (
        <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
            <Zap size={16} />
            <span>Batch Score Entry Mode Active: Enter scores directly below, then click "Save All Scores".</span>
          </div>
          <button
            onClick={handleSaveAllBatchScores}
            disabled={isSavingBatch}
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl shadow-xs transition-all cursor-pointer whitespace-nowrap"
          >
            {isSavingBatch ? "Saving Scores..." : "Save All Scores"}
          </button>
        </div>
      )}

      {/* MOBILE CARDS VIEW (block md:hidden) */}
      <div className="block md:hidden space-y-3">
        {filteredGames.length === 0 ? (
          <div className="py-12 text-center text-muted font-medium bg-surface border border-border/80 rounded-2xl p-6">
            No games found matching your filters.
          </div>
        ) : (
          filteredGames.map((game) => {
            const isCompleted = game.status === "completed";
            const batchVal = batchScores[game.id];

            return (
              <div
                key={game.id}
                className="bg-surface border border-border/80 rounded-2xl p-4 shadow-xs space-y-3"
              >
                {/* Top Bar: Date, Time & Badges */}
                <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="font-bold text-text flex items-center gap-1">
                      <Calendar size={13} className="text-primary shrink-0" />
                      <span>{formatDate(game.startDate)}</span>
                    </div>
                    <div className="text-muted flex items-center gap-1">
                      <Clock size={11} className="shrink-0" />
                      <span>{formatTime(game.startTime)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted bg-background border border-border px-1.5 py-0.5 rounded capitalize">
                      {game.gameType}
                    </span>
                    {game.countsForStandings !== false ? (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                        <Check size={10} />
                        <span>Counts</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase text-muted bg-background border border-border px-1.5 py-0.5 rounded">
                        <X size={10} />
                        <span>Excluded</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Teams & Score Row */}
                <div className="grid grid-cols-12 items-center gap-2 py-0.5">
                  {/* Teams */}
                  <div className="col-span-8 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded shrink-0">H</span>
                      <span className="font-bold text-text text-xs truncate" title={`${game.homeClubName || ""} ${game.homeTeamName}`}>
                        {game.homeClubName || ""} {game.homeTeamName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-accent bg-accent/10 px-1.5 py-0.5 rounded shrink-0">A</span>
                      <span className="font-bold text-text text-xs truncate" title={`${game.awayClubName || ""} ${game.awayTeamName}`}>
                        {game.awayClubName || ""} {game.awayTeamName}
                      </span>
                    </div>
                  </div>

                  {/* Score Display or Batch Input */}
                  <div className="col-span-4 flex justify-end">
                    {isBatchEditMode ? (
                      <div className="flex flex-col items-end gap-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            placeholder="H"
                            value={batchVal ? batchVal.home : (game.homeScore ?? "")}
                            onChange={(e) => handleBatchInputChange(game.id, "home", e.target.value)}
                            className="w-11 text-center font-bold text-xs py-1.5 bg-background border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                          <span className="text-muted font-bold">-</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="A"
                            value={batchVal ? batchVal.away : (game.awayScore ?? "")}
                            onChange={(e) => handleBatchInputChange(game.id, "away", e.target.value)}
                            className="w-11 text-center font-bold text-xs py-1.5 bg-background border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                        </div>
                        {game.homeScore !== null && game.awayScore !== null && (
                          <span className="text-[10px] font-semibold text-amber-500">
                            Prev: {game.homeScore} - {game.awayScore}
                          </span>
                        )}
                      </div>
                    ) : isCompleted && game.homeScore !== null && game.awayScore !== null ? (
                      <span className="inline-flex items-center gap-1 font-black text-sm text-text bg-background border border-border px-2.5 py-1 rounded-xl shadow-xs">
                        <span>{game.homeScore}</span>
                        <span className="text-muted text-xs">-</span>
                        <span>{game.awayScore}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                        Scheduled
                      </span>
                    )}
                  </div>
                </div>

                {/* Location & Action Buttons Bar */}
                <div className="pt-2.5 border-t border-border/50 flex items-center justify-between gap-2">
                  <LocationLink
                    locationId={game.locationId}
                    locationName={game.locationName}
                    sublocationName={game.sublocationName}
                    showIcon
                    className="text-xs max-w-[160px]"
                  />

                  <div className="flex items-center gap-2 shrink-0">
                    {canManage && (
                      <button
                        onClick={() => setQuickScoreGame(game)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-extrabold text-amber-600 dark:text-amber-400 hover:text-amber-700 bg-amber-500/10 border border-amber-500/20 rounded-xl transition-all cursor-pointer min-h-[36px]"
                        title="Quick Score Entry"
                      >
                        <Edit3 size={13} />
                        <span>{isCompleted ? "Edit" : "Score"}</span>
                      </button>
                    )}

                    <Link
                      href={`/gamestats/${game.homeTeamSeasonId}/${game.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-extrabold text-primary bg-primary/10 hover:bg-primary/20 rounded-xl transition-all min-h-[36px]"
                    >
                      <SquareChevronRight size={13} />
                      <span>Details</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* DESKTOP GAMES TABLE (hidden md:block) */}
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-border/80 bg-surface shadow-sm">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-background/50 text-[10px] font-bold uppercase tracking-wider text-muted">
              <th className="py-3 px-4">Date / Time</th>
              <th className="py-3 px-4">Matchup (Home vs Away)</th>
              <th className="py-3 px-3 text-center">Type</th>
              <th className="py-3 px-4">Location / Field</th>
              <th className="py-3 px-3 text-center">Score</th>
              <th className="py-3 px-3 text-center">Standings</th>
              <th className="py-3 px-4 text-center">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredGames.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-muted font-medium">
                  No games found matching your filters.
                </td>
              </tr>
            ) : (
              filteredGames.map((game) => {
                const isCompleted = game.status === "completed";
                const batchVal = batchScores[game.id];

                return (
                  <tr
                    key={game.id}
                    className="border-b border-border/60 hover:bg-background/25 last:border-none transition-colors"
                  >
                    {/* Date / Time */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-text flex items-center gap-1.5">
                        <Calendar size={13} className="text-primary" />
                        <span>{formatDate(game.startDate)}</span>
                      </div>
                      <div className="text-[10px] text-muted flex items-center gap-1 mt-0.5">
                        <Clock size={11} />
                        <span>{formatTime(game.startTime)}</span>
                      </div>
                    </td>

                    {/* Matchup */}
                    <td className="py-3 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-primary bg-primary/10 px-1.5 py-0.2 rounded">H</span>
                          <span className="font-bold text-text">{game.homeClubName || ""} {game.homeTeamName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-accent bg-accent/10 px-1.5 py-0.2 rounded">A</span>
                          <span className="font-bold text-text">{game.awayClubName || ""} {game.awayTeamName}</span>
                        </div>
                      </div>
                    </td>

                    {/* Game Type */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted bg-background border border-border px-2 py-0.5 rounded capitalize">
                        {game.gameType}
                      </span>
                    </td>

                    {/* Location */}
                    <td className="py-3 px-4 text-muted text-xs">
                      <LocationLink
                        locationId={game.locationId}
                        locationName={game.locationName}
                        sublocationName={game.sublocationName}
                        showIcon
                        className="text-xs max-w-[160px]"
                      />
                    </td>

                    {/* Score (Normal vs Batch Input) */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {isBatchEditMode ? (
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center justify-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              placeholder="H"
                              value={batchVal ? batchVal.home : (game.homeScore ?? "")}
                              onChange={(e) => handleBatchInputChange(game.id, "home", e.target.value)}
                              className="w-12 text-center font-bold text-xs py-1 bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <span className="text-muted">-</span>
                            <input
                              type="number"
                              min="0"
                              placeholder="A"
                              value={batchVal ? batchVal.away : (game.awayScore ?? "")}
                              onChange={(e) => handleBatchInputChange(game.id, "away", e.target.value)}
                              className="w-12 text-center font-bold text-xs py-1 bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>
                          {game.homeScore !== null && game.awayScore !== null && (
                            <span className="text-[10px] font-semibold text-amber-500">
                              Prev: {game.homeScore} - {game.awayScore}
                            </span>
                          )}
                        </div>
                      ) : isCompleted && game.homeScore !== null && game.awayScore !== null ? (
                        <span className="inline-flex items-center gap-1 font-black text-sm text-text bg-background border border-border px-2.5 py-1 rounded-lg">
                          <span>{game.homeScore}</span>
                          <span className="text-muted">-</span>
                          <span>{game.awayScore}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                          Scheduled
                        </span>
                      )}
                    </td>

                    {/* Standings Inclusion */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {game.countsForStandings !== false ? (
                        <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                          <Check size={10} />
                          <span>Counts</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-muted bg-background border border-border px-2 py-0.5 rounded">
                          <X size={10} />
                          <span>Excluded</span>
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2">
                        {canManage && (
                          <button
                            onClick={() => setQuickScoreGame(game)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:text-amber-700 bg-amber-500/10 border border-amber-500/20 rounded-lg transition-colors"
                            title="Quick Score Entry"
                          >
                            <Edit3 size={13} />
                            <span>{isCompleted ? "Edit Score" : "Add Score"}</span>
                          </button>
                        )}

                        <Link
                          href={`/gamestats/${game.homeTeamSeasonId}/${game.id}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-accent-hover transition-colors"
                        >
                          <SquareChevronRight size={13} />
                          <span>Details</span>
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* QUICK SCORE MODAL */}
      {quickScoreGame && (
        <QuickScoreModal
          gameId={quickScoreGame.id}
          homeTeamName={`${quickScoreGame.homeClubName || ""} ${quickScoreGame.homeTeamName}`}
          awayTeamName={`${quickScoreGame.awayClubName || ""} ${quickScoreGame.awayTeamName}`}
          currentHomeScore={quickScoreGame.homeScore}
          currentAwayScore={quickScoreGame.awayScore}
          onClose={() => setQuickScoreGame(null)}
          onOptimisticSubmit={(payload) => {
            const targetId = quickScoreGame.id;
            setGames((prev) =>
              prev.map((g) =>
                g.id === targetId
                  ? {
                      ...g,
                      homeScore: payload.homeScore,
                      awayScore: payload.awayScore,
                      countsForStandings: payload.countsForStandings,
                      status: "completed",
                    }
                  : g
              )
            );
            toast.success("Score updated!");
          }}
          onRollback={(errMsg) => {
            const snapshot = quickScoreGame;
            setGames((prev) =>
              prev.map((g) => (g.id === snapshot.id ? snapshot : g))
            );
            toast.error(errMsg || "Failed to save score; reverted changes.");
          }}
        />
      )}

      {/* GAME SCHEDULER MODAL */}
      {isScheduleModalOpen && (
        <GameSchedulerModal
          onClose={() => setIsScheduleModalOpen(false)}
        />
      )}
    </div>
  );
}
