"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Sparkles,
  RotateCcw,
  Share2,
  Printer,
  TrendingUp,
  Trophy,
  Calendar,
  Check,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import { StandingsRuleset, StandingsGameInput, StandingsTeamInput, STANDINGS_PRESETS } from "@/lib/types/standings";
import { calculateStandings } from "@/lib/standings/standingsEngine";
import { calculateStandingsProjections } from "@/lib/standings/standingsProjector";
import { formatDateStandard, formatTimeStandard } from "@/lib/utils/dateTimeUtils";
import { toast } from "sonner";

export interface ScenarioFixture {
  id: number;
  startDate: string;
  startTime: string | null;
  status: string;
  homeTeamId: number;
  homeTeamName: string;
  homeClubName: string;
  awayTeamId: number;
  awayTeamName: string;
  awayClubName: string;
  homeScore: number | null;
  awayScore: number | null;
}

export interface ScenarioDivisionData {
  id: number;
  leagueNodeId: number;
  leagueNodeName: string;
  fullPath?: string;
  seasonName: string;
  teams: StandingsTeamInput[];
  completedGames: StandingsGameInput[];
  unplayedFixtures: ScenarioFixture[];
}

interface SimOutcome {
  homeScore: number;
  awayScore: number;
  mode: "H" | "D" | "A" | "CUSTOM";
}

interface ScenarioSimulatorClientProps {
  league: {
    id: number;
    name: string;
  };
  divisions: ScenarioDivisionData[];
  ruleset: StandingsRuleset;
}

function encodeSimState(simMap: Record<number, SimOutcome>): string {
  const parts: string[] = [];
  for (const [id, val] of Object.entries(simMap)) {
    parts.push(`${id}:${val.homeScore}-${val.awayScore}:${val.mode}`);
  }
  return parts.join(",");
}

function decodeSimState(raw: string | null): Record<number, SimOutcome> {
  if (!raw) return {};
  const map: Record<number, SimOutcome> = {};
  for (const part of raw.split(",")) {
    const [idStr, scoreStr, modeStr] = part.split(":");
    const id = Number(idStr);
    if (!id || !scoreStr) continue;
    const [hStr, aStr] = scoreStr.split("-");
    const h = Number(hStr);
    const a = Number(aStr);
    if (isNaN(h) || isNaN(a)) continue;
    const mode = modeStr === "H" || modeStr === "D" || modeStr === "A" ? modeStr : "CUSTOM";
    map[id] = { homeScore: h, awayScore: a, mode };
  }
  return map;
}

export default function ScenarioSimulatorClient({
  league,
  divisions,
  ruleset,
}: ScenarioSimulatorClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialDivId = Number(searchParams.get("div")) || divisions[0]?.id || 0;
  const [selectedDivId, setSelectedDivId] = useState<number>(initialDivId);
  const [simOutcomes, setSimOutcomes] = useState<Record<number, SimOutcome>>(() =>
    decodeSimState(searchParams.get("sim")),
  );
  const [presetTeamId, setPresetTeamId] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState(false);

  const activeDivision = useMemo(
    () => divisions.find((d) => d.id === selectedDivId) || divisions[0] || null,
    [divisions, selectedDivId],
  );

  // Keep presetTeamId defaulted to first team in active division
  useEffect(() => {
    if (activeDivision && activeDivision.teams.length > 0) {
      if (!activeDivision.teams.some((t) => String(t.teamId) === presetTeamId)) {
        setPresetTeamId(String(activeDivision.teams[0].teamId));
      }
    }
  }, [activeDivision, presetTeamId]);

  // Sync URL ?div=...&sim=...
  useEffect(() => {
    const params = new URLSearchParams();
    if (activeDivision) params.set("div", String(activeDivision.id));
    const encoded = encodeSimState(simOutcomes);
    if (encoded) params.set("sim", encoded);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [activeDivision, simOutcomes, pathname, router]);

  // Baseline live standings (without simulated outcomes)
  const baselineStandings = useMemo(() => {
    if (!activeDivision) return null;
    return calculateStandings(activeDivision.teams, activeDivision.completedGames, ruleset);
  }, [activeDivision, ruleset]);

  const baselineRankMap = useMemo(() => {
    const map = new Map<number, number>();
    baselineStandings?.rows.forEach((r) => map.set(r.teamId, r.rank));
    return map;
  }, [baselineStandings]);

  // Simulated standings (completed + simulated unplayed fixtures)
  const simulatedResult = useMemo(() => {
    if (!activeDivision) return null;
    const simulatedGames: StandingsGameInput[] = [...activeDivision.completedGames];
    const remainingUnplayed: Array<{ id: number; homeTeamSeasonId: number; awayTeamSeasonId: number; status: string }> = [];

    for (const fix of activeDivision.unplayedFixtures) {
      const sim = simOutcomes[fix.id];
      if (sim) {
        simulatedGames.push({
          id: fix.id,
          homeTeamId: fix.homeTeamId,
          awayTeamId: fix.awayTeamId,
          homeScore: sim.homeScore,
          awayScore: sim.awayScore,
          status: "completed",
          countsForStandings: true,
        });
      } else {
        remainingUnplayed.push({
          id: fix.id,
          homeTeamSeasonId: fix.homeTeamId,
          awayTeamSeasonId: fix.awayTeamId,
          status: fix.status,
        });
      }
    }

    const standingsRes = calculateStandings(activeDivision.teams, simulatedGames, ruleset);
    const playoffSpots = ruleset?.advancementZones?.[0]?.endRank ?? ruleset?.directQualifiersPerGroup ?? 1;
    const projections = calculateStandingsProjections(
      standingsRes.rows.map((r) => ({
        teamSeasonId: r.teamId,
        teamName: r.teamName,
        clubName: r.clubName,
        points: r.points,
        gamesPlayed: r.gamesPlayed,
        rank: r.rank,
      })),
      remainingUnplayed,
      ruleset,
      { playoffSpots },
    );

    return { standingsRes, projections };
  }, [activeDivision, simOutcomes, ruleset]);

  const setFixtureOutcome = (fixtureId: number, mode: "H" | "D" | "A", homeScore?: number, awayScore?: number) => {
    setSimOutcomes((prev) => {
      // Clicking the same 1-click button again toggles it off back to unplayed
      if (homeScore === undefined && awayScore === undefined && prev[fixtureId]?.mode === mode) {
        const next = { ...prev };
        delete next[fixtureId];
        return next;
      }
      const h = homeScore ?? (mode === "H" ? 1 : mode === "D" ? 1 : 0);
      const a = awayScore ?? (mode === "A" ? 1 : mode === "D" ? 1 : 0);
      return {
        ...prev,
        [fixtureId]: { homeScore: h, awayScore: a, mode },
      };
    });
  };

  // Smart Presets
  const applyBestCasePreset = () => {
    if (!activeDivision || !presetTeamId) return;
    const targetId = Number(presetTeamId);
    const next: Record<number, SimOutcome> = {};
    for (const fix of activeDivision.unplayedFixtures) {
      if (fix.homeTeamId === targetId) {
        next[fix.id] = { homeScore: 2, awayScore: 0, mode: "H" };
      } else if (fix.awayTeamId === targetId) {
        next[fix.id] = { homeScore: 0, awayScore: 2, mode: "A" };
      } else {
        // Draws split points among rivals (2 total pts instead of 3)
        next[fix.id] = { homeScore: 1, awayScore: 1, mode: "D" };
      }
    }
    setSimOutcomes(next);
    toast.success("Applied Best-Case Scenario");
  };

  const applyWorstCasePreset = () => {
    if (!activeDivision || !presetTeamId) return;
    const targetId = Number(presetTeamId);
    const next: Record<number, SimOutcome> = {};
    for (const fix of activeDivision.unplayedFixtures) {
      if (fix.homeTeamId === targetId) {
        next[fix.id] = { homeScore: 0, awayScore: 2, mode: "A" };
      } else if (fix.awayTeamId === targetId) {
        next[fix.id] = { homeScore: 2, awayScore: 0, mode: "H" };
      } else {
        // Higher-ranked rival wins
        const hRank = baselineRankMap.get(fix.homeTeamId) ?? 99;
        const aRank = baselineRankMap.get(fix.awayTeamId) ?? 99;
        if (hRank <= aRank) {
          next[fix.id] = { homeScore: 2, awayScore: 0, mode: "H" };
        } else {
          next[fix.id] = { homeScore: 0, awayScore: 2, mode: "A" };
        }
      }
    }
    setSimOutcomes(next);
    toast.success("Applied Worst-Case Scenario");
  };

  const applyChalkPreset = () => {
    if (!activeDivision) return;
    const next: Record<number, SimOutcome> = {};
    for (const fix of activeDivision.unplayedFixtures) {
      const hRank = baselineRankMap.get(fix.homeTeamId) ?? 99;
      const aRank = baselineRankMap.get(fix.awayTeamId) ?? 99;
      if (hRank < aRank) {
        next[fix.id] = { homeScore: 2, awayScore: 1, mode: "H" };
      } else if (aRank < hRank) {
        next[fix.id] = { homeScore: 1, awayScore: 2, mode: "A" };
      } else {
        next[fix.id] = { homeScore: 1, awayScore: 1, mode: "D" };
      }
    }
    setSimOutcomes(next);
    toast.success("Applied Chalk (Higher-Ranked Win-Out) Scenario");
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      toast.success("Scenario URL copied to clipboard!");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Unable to copy link.");
    }
  };

  const simulatedCount = activeDivision
    ? activeDivision.unplayedFixtures.filter((f) => Boolean(simOutcomes[f.id])).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/80 pb-5">
        <div>
          <Link
            href={`/leagues/${league.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted hover:text-primary mb-2"
          >
            <ArrowLeft size={14} />
            <span>Back to {league.name} Standings</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-text tracking-tight flex items-center gap-2.5">
            <Sparkles className="text-primary" size={24} />
            <span>What-If Standings Simulator</span>
          </h1>
          <p className="text-xs text-muted mt-1">
            Simulate remaining fixtures to preview live tiebreakers, rank shifts, and clinch/elimination scenarios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSimOutcomes({})}
            disabled={simulatedCount === 0}
          >
            <RotateCcw size={14} className="mr-1.5" />
            Reset to Live
          </Button>
          <Button variant="outline" size="sm" onClick={handleCopyShareLink}>
            {copiedLink ? <Check size={14} className="mr-1.5 text-emerald-400" /> : <Share2 size={14} className="mr-1.5" />}
            {copiedLink ? "Copied!" : "Share Scenario"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer size={14} className="mr-1.5" />
            Print / PDF
          </Button>
        </div>
      </div>

      {/* Controls & Smart Presets */}
      <Card variant="default" padding="md" className="space-y-4 print:hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <Select
              label="Division / Group"
              width="full"
              showPlaceholder={false}
              value={String(activeDivision?.id || "")}
              onChange={(e: any) => {
                setSelectedDivId(Number(e.target.value));
                setSimOutcomes({});
              }}
              options={divisions.map((d) => ({
                value: String(d.id),
                label: d.fullPath || d.leagueNodeName,
              }))}
            />
          </div>

          <div>
            <Select
              label="Target Team for Presets"
              width="full"
              showPlaceholder={false}
              value={presetTeamId}
              onChange={(e: any) => setPresetTeamId(e.target.value)}
              options={(activeDivision?.teams || []).map((t) => ({
                value: String(t.teamId),
                label: `${t.clubName ? t.clubName + " " : ""}${t.teamName}`,
              }))}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="xs" onClick={applyBestCasePreset}>
              Best Case
            </Button>
            <Button variant="outline" size="xs" onClick={applyWorstCasePreset}>
              Worst Case
            </Button>
            <Button variant="outline" size="xs" onClick={applyChalkPreset}>
              Favorites Win Out
            </Button>
          </div>
        </div>
      </Card>

      {!activeDivision ? (
        <Card variant="outlined" padding="lg" className="text-center py-12">
          <p className="text-sm text-muted">No active divisions found for this league.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Simulated Standings Table (7 cols) */}
          <div className="xl:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-text flex items-center gap-2">
                <Trophy size={18} className="text-primary" />
                <span>Simulated Standings ({activeDivision.fullPath || activeDivision.leagueNodeName})</span>
              </h2>
              <span className="text-xs font-semibold text-muted">
                {simulatedCount} of {activeDivision.unplayedFixtures.length} fixtures simulated
              </span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-border/80 bg-surface shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-background/50 text-[10px] font-bold uppercase tracking-wider text-muted">
                    <th className="py-2 px-3 text-center">Pos</th>
                    <th className="py-2 px-3">Team</th>
                    <th className="py-2 px-2 text-center">GP</th>
                    <th className="py-2 px-2 text-center">GR</th>
                    <th className="py-2 px-2 text-center">W-L-D</th>
                    <th className="py-2 px-2 text-center">GD</th>
                    <th className="py-2 px-3 text-center text-primary">Pts</th>
                    <th className="py-2 px-3 text-center">Proj.</th>
                  </tr>
                </thead>
                <tbody>
                  {(simulatedResult?.standingsRes.rows || []).map((row) => {
                    const baseRank = baselineRankMap.get(row.teamId) ?? row.rank;
                    const delta = baseRank - row.rank;
                    const proj = simulatedResult?.projections.get(row.teamId);
                    const isTarget = String(row.teamId) === presetTeamId;

                    return (
                      <tr
                        key={row.teamId}
                        className={`border-b border-border/60 last:border-none ${
                          isTarget ? "bg-primary/10" : "hover:bg-background/25"
                        }`}
                      >
                        <td className="py-2 px-3 text-center font-bold text-xs">
                          <div className="flex items-center justify-center gap-1">
                            <span>{row.rank}</span>
                            {delta > 0 && (
                              <span className="text-[10px] font-black text-emerald-400">▲+{delta}</span>
                            )}
                            {delta < 0 && (
                              <span className="text-[10px] font-black text-rose-400">▼{delta}</span>
                            )}
                            {proj?.clinchBadge && (
                              <span
                                title={proj.clinchNote}
                                className={`text-[9px] px-1 rounded font-mono font-black border ${
                                  proj.clinchBadge === "c-div"
                                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                    : proj.clinchBadge === "c-playoff"
                                      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                                      : "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                }`}
                              >
                                {proj.clinchBadge === "c-div" ? "C" : proj.clinchBadge === "c-playoff" ? "X" : "E"}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-xs font-bold text-text">
                          <div>{row.clubName ? `${row.clubName} ` : ""}{row.teamName}</div>
                          {row.tiebreakerReason && (
                            <div className="text-[10px] font-medium text-amber-400">{row.tiebreakerReason}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center text-xs">{row.gamesPlayed}</td>
                        <td className="py-2 px-2 text-center text-xs font-mono text-muted">
                          {proj?.gamesRemaining ?? 0}
                        </td>
                        <td className="py-2 px-2 text-center text-xs font-mono">
                          {row.wins}-{row.losses}-{row.draws}
                        </td>
                        <td className="py-2 px-2 text-center text-xs font-bold">
                          {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                        </td>
                        <td className="py-2 px-3 text-center text-sm font-black text-primary">
                          {row.points}
                        </td>
                        <td className="py-2 px-3 text-center text-[11px] font-mono text-amber-300">
                          {proj?.finishRange || "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Remaining Fixtures Controls (5 cols) */}
          <div className="xl:col-span-5 space-y-3 print:hidden">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <Calendar size={18} className="text-primary" />
              <span>Remaining Fixtures ({activeDivision.unplayedFixtures.length})</span>
            </h2>

            {activeDivision.unplayedFixtures.length === 0 ? (
              <Card variant="outlined" padding="md" className="text-center py-8 text-xs text-muted">
                All fixtures in this division are completed.
              </Card>
            ) : (
              <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
                {activeDivision.unplayedFixtures.map((fix) => {
                  const sim = simOutcomes[fix.id];
                  return (
                    <Card key={fix.id} variant="default" padding="sm" className="space-y-2">
                      <div className="flex items-center justify-between text-[10px] text-muted font-semibold">
                        <span>{formatDateStandard(fix.startDate)} • {formatTimeStandard(fix.startTime)}</span>
                        {sim && (
                          <span className="text-primary font-bold">
                            Simulated ({sim.homeScore}-{sim.awayScore})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-text">
                        <span className="truncate flex-1">{fix.homeClubName || fix.homeTeamName}</span>
                        <span className="text-muted text-[10px]">vs</span>
                        <span className="truncate flex-1 text-right">{fix.awayClubName || fix.awayTeamName}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setFixtureOutcome(fix.id, "H")}
                            className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                              sim?.mode === "H"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-background border-border text-muted hover:text-text"
                            }`}
                          >
                            Home Win
                          </button>
                          <button
                            type="button"
                            onClick={() => setFixtureOutcome(fix.id, "D")}
                            className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                              sim?.mode === "D"
                                ? "bg-amber-600 text-white border-amber-600"
                                : "bg-background border-border text-muted hover:text-text"
                            }`}
                          >
                            Draw
                          </button>
                          <button
                            type="button"
                            onClick={() => setFixtureOutcome(fix.id, "A")}
                            className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                              sim?.mode === "A"
                                ? "bg-blue-600 text-white border-blue-600"
                                : "bg-background border-border text-muted hover:text-text"
                            }`}
                          >
                            Away Win
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            placeholder="H"
                            value={sim ? sim.homeScore : ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? 0 : Math.max(0, Number(e.target.value));
                              const other = sim?.awayScore ?? 0;
                              const mode = val > other ? "H" : val < other ? "A" : "D";
                              setFixtureOutcome(fix.id, mode, val, other);
                            }}
                            className="w-10 text-center text-xs font-bold py-1 bg-background border border-border rounded"
                          />
                          <span className="text-muted text-[10px]">-</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="A"
                            value={sim ? sim.awayScore : ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? 0 : Math.max(0, Number(e.target.value));
                              const other = sim?.homeScore ?? 0;
                              const mode = other > val ? "H" : other < val ? "A" : "D";
                              setFixtureOutcome(fix.id, mode, other, val);
                            }}
                            className="w-10 text-center text-xs font-bold py-1 bg-background border border-border rounded"
                          />
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

