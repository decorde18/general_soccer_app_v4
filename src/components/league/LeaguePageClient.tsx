"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Trophy, Calendar, Shield, Clock, MapPin, Search, Filter, Plus, Edit3, TrendingUp } from "lucide-react";
import { normalizeGender } from "@/lib/utils/gender";
import { Card } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import QuickScoreModal from "@/components/dashboard/QuickScoreModal";
import GameSchedulerModal from "@/components/dashboard/GameSchedulerModal";
import TournamentScheduleView from "@/components/league/TournamentScheduleView";
import StandingsRulesModal from "@/components/admin/StandingsRulesModal";
import type { StandingsRuleset } from "@/lib/types/standings";
import { STANDINGS_PRESETS } from "@/lib/types/standings";
import { updateLeagueStandingsRuleset } from "@/lib/actions/league-actions";
import { applyStandingsRulesetToAllSubnodes } from "@/lib/actions/leagueNode-actions";
import { toast } from "sonner";
import { ChevronRight } from "lucide-react";
import { calculateStandingsProjections } from "@/lib/standings/standingsProjector";

import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { formatTimeStandard } from "@/lib/utils/dateTimeUtils";

interface StandingsRow {
  teamSeasonId: number;
  teamName: string;
  clubName: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  bonusPoints?: number;
  shutouts?: number;
  pointsPerGame?: number;
  tiebreakerReason?: string;
}

interface Game {
  id: number;
  startDate: string;
  startTime: string | null;
  status: string;
  gameType: string;
  homeTeamName: string;
  homeClubName: string;
  awayTeamName: string;
  awayClubName: string;
  homeScore: number | null;
  awayScore: number | null;
  locationName: string | null;
}

interface UnplayedMatchSummary {
  id: number;
  homeTeamSeasonId: number;
  awayTeamSeasonId: number;
  status?: string;
}

interface DivisionData {
  id: number;
  leagueNodeId?: number;
  leagueNodeName: string;
  fullPath?: string;
  seasonName: string;
  standings: StandingsRow[];
  games: Game[];
  unplayedMatches?: UnplayedMatchSummary[];
}

interface LeaguePageClientProps {
  leagueId?: number;
  leagueName: string;
  governingBodyName: string | null;
  abbreviation: string | null;
  description: string | null;
  divisions: DivisionData[];
  tournamentGames?: any[];
  initialRuleset?: StandingsRuleset | null;
}

export default function LeaguePageClient({
  leagueId,
  leagueName,
  governingBodyName,
  abbreviation,
  description,
  divisions = [],
  tournamentGames = [],
  initialRuleset,
}: LeaguePageClientProps) {
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const [activeTab, setActiveTab] = useState<"standings" | "schedule">("standings");
  const [quickScoreGame, setQuickScoreGame] = useState<Game | null>(null);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [showProjections, setShowProjections] = useState(false);
  const [isStandingsRulesOpen, setIsStandingsRulesOpen] = useState(false);
  const [activeRuleset, setActiveRuleset] = useState<StandingsRuleset>(
    initialRuleset || STANDINGS_PRESETS.STANDARD_DEFAULT || STANDINGS_PRESETS.FIFA_STANDARD
  );

  const handleSaveRuleset = async (newRuleset: StandingsRuleset) => {
    if (leagueId) {
      await updateLeagueStandingsRuleset(leagueId, newRuleset);
      setActiveRuleset(newRuleset);
      toast.success("Standings & tiebreaker rules saved successfully");
      router.refresh();
    }
  };

  const handleApplyRulesetToAll = async (newRuleset: StandingsRuleset) => {
    if (leagueId) {
      const res = await applyStandingsRulesetToAllSubnodes(leagueId, newRuleset);
      setActiveRuleset(newRuleset);
      toast.success(`Applied standings rules to ${res.count} divisions`);
      router.refresh();
    }
  };

  const canManage = Boolean(session?.user);

  // Read initial states from URL query parameters
  const initialDivision = searchParams?.get("divisionId") || searchParams?.get("division") || searchParams?.get("nodeId") || "all";
  const initialTeamSeasonId = searchParams?.get("teamSeasonId") || searchParams?.get("team") || "";
  const initialView = searchParams?.get("view") || (initialDivision === "combined" ? "combined" : "divisions");

  const [searchQuery, setSearchQuery] = useState(() => searchParams?.get("q") || "");
  const [selectedGender, setSelectedGender] = useState<"all" | "boys" | "girls">(() => {
    const gender = searchParams?.get("gender");
    if (gender === "boys" || gender === "girls") return gender;
    return "all";
  });
  const [selectedAge, setSelectedAge] = useState(() => searchParams?.get("age") || "all");
  const [selectedDivision, setSelectedDivision] = useState<string>(() => initialDivision);
  const [viewMode, setViewMode] = useState<"divisions" | "combined">(initialView === "combined" ? "combined" : "divisions");
  const [highlightTeamSeasonId, setHighlightTeamSeasonId] = useState<number | null>(() => {
    const parsed = Number(initialTeamSeasonId);
    return !isNaN(parsed) && parsed > 0 ? parsed : null;
  });

  useEffect(() => {
    const divParam = searchParams?.get("divisionId") || searchParams?.get("division") || searchParams?.get("nodeId") || "all";
    const teamParam = searchParams?.get("teamSeasonId") || searchParams?.get("team") || "";
    const vParam = searchParams?.get("view");
    setSelectedDivision(divParam);
    if (vParam === "combined" || divParam === "combined") {
      setViewMode("combined");
    } else if (vParam === "divisions") {
      setViewMode("divisions");
    }
    const parsedTeam = Number(teamParam);
    setHighlightTeamSeasonId(!isNaN(parsedTeam) && parsedTeam > 0 ? parsedTeam : null);
    if (searchParams?.has("q")) setSearchQuery(searchParams.get("q") || "");
    if (searchParams?.has("gender")) {
      const g = searchParams.get("gender");
      if (g === "boys" || g === "girls") setSelectedGender(g);
      else setSelectedGender("all");
    }
    if (searchParams?.has("age")) setSelectedAge(searchParams.get("age") || "all");
  }, [searchParams]);

  const updateQueryParams = (newFilters: {
    q?: string;
    gender?: string;
    age?: string;
    divisionId?: string;
    teamSeasonId?: number | null;
    view?: "divisions" | "combined";
  }) => {
    const params = new URLSearchParams();
    const q = newFilters.q !== undefined ? newFilters.q : searchQuery;
    const gender = newFilters.gender !== undefined ? newFilters.gender : selectedGender;
    const age = newFilters.age !== undefined ? newFilters.age : selectedAge;
    const div = newFilters.divisionId !== undefined ? newFilters.divisionId : selectedDivision;
    const team = newFilters.teamSeasonId !== undefined ? newFilters.teamSeasonId : highlightTeamSeasonId;
    const v = newFilters.view !== undefined ? newFilters.view : viewMode;

    if (q) params.set("q", q);
    if (gender !== "all") params.set("gender", gender);
    if (age !== "all") params.set("age", age);
    if (div && div !== "all") params.set("divisionId", div);
    if (team) params.set("teamSeasonId", String(team));
    if (v === "combined") params.set("view", "combined");

    const query = params.toString();
    const dest = query ? `${pathname}?${query}` : pathname;
    router.replace(dest, { scroll: false });
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    updateQueryParams({ q: val });
  };

  const handleGenderChange = (val: "all" | "boys" | "girls") => {
    setSelectedGender(val);
    updateQueryParams({ gender: val });
  };

  const handleAgeChange = (val: string) => {
    setSelectedAge(val);
    updateQueryParams({ age: val });
  };

  const handleDivisionChange = (val: string) => {
    setSelectedDivision(val);
    if (val === "combined") {
      setViewMode("combined");
      updateQueryParams({ divisionId: "combined", view: "combined" });
    } else {
      if (viewMode === "combined") {
        setViewMode("divisions");
      }
      updateQueryParams({ divisionId: val, view: "divisions" });
    }
  };

  const handleViewModeChange = (mode: "divisions" | "combined") => {
    setViewMode(mode);
    if (mode === "combined") {
      setSelectedDivision("combined");
      updateQueryParams({ divisionId: "combined", view: "combined" });
    } else {
      setSelectedDivision("all");
      updateQueryParams({ divisionId: "all", view: "divisions" });
    }
  };

  const extractAgeGroup = (d: DivisionData): string => {
    const pathText = (d.fullPath || d.leagueNodeName || "").toLowerCase();
    const uMatch = pathText.match(/\b(u\d+(?:\/u?\d+)?|\d+u)\b/i);
    if (uMatch) return uMatch[1].toUpperCase();
    const yrMatch = pathText.match(/\b(20\d{2}(?:\/\d{2,4})?)\b/);
    if (yrMatch) return yrMatch[1];
    // Fallback: inspect team names in standings
    for (const t of d.standings || []) {
      const tText = (t.teamName || "").toLowerCase();
      const tU = tText.match(/\b(u\d+(?:\/u?\d+)?|\d+u)\b/i);
      if (tU) return tU[1].toUpperCase();
      const tYr = tText.match(/(?:g|b)?(20\d{2}(?:\/\d{2,4})?)\b/i);
      if (tYr) return tYr[1];
    }
    return "Other";
  };

  // Dynamically extract unique age groups from full division paths
  const availableAges = useMemo(() => {
    const ages = new Set<string>();
    (divisions || []).forEach((d) => {
      const age = extractAgeGroup(d);
      if (age && age !== "Other") {
        ages.add(age);
      }
    });
    return Array.from(ages).sort();
  }, [divisions]);

  // Filter divisions list based on search and filters
  const filteredDivisions = useMemo(() => {
    return (divisions || []).filter((d) => {
      if (selectedDivision !== "all" && selectedDivision !== "combined") {
        const matchesId = String(d.id) === selectedDivision;
        const matchesNodeId = d.leagueNodeId && String(d.leagueNodeId) === selectedDivision;
        if (!matchesId && !matchesNodeId) {
          return false;
        }
      }

      const fullLabel = (d.fullPath || d.leagueNodeName || "").toLowerCase();
      
      if (searchQuery && !fullLabel.includes(searchQuery.toLowerCase())) {
        return false;
      }

      if (selectedGender !== "all") {
        const targetGender = normalizeGender(selectedGender);
        const divGender = normalizeGender(d.fullPath || d.leagueNodeName || "");
        if (divGender !== targetGender) {
          return false;
        }
      }

      if (selectedAge !== "all") {
        const divAge = extractAgeGroup(d).toLowerCase();
        const queryAge = selectedAge.toLowerCase();
        if (divAge !== queryAge && !fullLabel.includes(queryAge)) {
          return false;
        }
      }

      return true;
    });
  }, [divisions, selectedDivision, searchQuery, selectedGender, selectedAge]);

  // Combined Standings grouped strictly by age group (never mixing e.g. U13 & U14)
  const combinedAgeGroups = useMemo(() => {
    const targetDivs = (divisions || []).filter((d) => {
      const fullLabel = (d.fullPath || d.leagueNodeName || "").toLowerCase();
      if (searchQuery && !fullLabel.includes(searchQuery.toLowerCase())) return false;
      if (selectedGender !== "all") {
        const targetGender = normalizeGender(selectedGender);
        const divGender = normalizeGender(d.fullPath || d.leagueNodeName || "");
        if (divGender !== targetGender) return false;
      }
      if (selectedAge !== "all") {
        const divAge = extractAgeGroup(d).toLowerCase();
        const queryAge = selectedAge.toLowerCase();
        if (divAge !== queryAge && !fullLabel.includes(queryAge)) return false;
      }
      return true;
    });

    type CombinedTeamRow = DivisionData["standings"][0] & {
      divisionName: string;
      divisionId: number;
      divisionRank: number;
      isDivWinner: boolean;
      hasClinched: boolean;
      unplayedMatches: DivisionData["unplayedMatches"];
    };

    const groupsMap = new Map<string, CombinedTeamRow[]>();

    targetDivs.forEach((div) => {
      const ageKey = extractAgeGroup(div);
      if (!groupsMap.has(ageKey)) groupsMap.set(ageKey, []);
      const groupList = groupsMap.get(ageKey)!;

      const divProjections = calculateStandingsProjections(
        div.standings,
        div.unplayedMatches || [],
        activeRuleset,
        { playoffSpots: activeRuleset?.directQualifiersPerGroup ?? 1 },
      );

      div.standings.forEach((team, idx) => {
        const proj = divProjections.get(team.teamSeasonId);
        const hasClinched = proj?.clinchBadge === "c-div" || proj?.clinchBadge === "c-playoff";
        groupList.push({
          ...team,
          divisionName: div.leagueNodeName,
          divisionId: div.id,
          divisionRank: idx + 1,
          isDivWinner: idx === 0,
          hasClinched,
          unplayedMatches: div.unplayedMatches || [],
        });
      });
    });

    const result = Array.from(groupsMap.entries()).map(([ageGroup, teams]) => {
      teams.sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        const ppgA = a.pointsPerGame ?? (a.gamesPlayed > 0 ? a.points / a.gamesPlayed : 0);
        const ppgB = b.pointsPerGame ?? (b.gamesPlayed > 0 ? b.points / b.gamesPlayed : 0);
        if (ppgB !== ppgA) return ppgB - ppgA;
        const gdA = a.goalsFor - a.goalsAgainst;
        const gdB = b.goalsFor - b.goalsAgainst;
        if (gdB !== gdA) return gdB - gdA;
        if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return a.goalsAgainst - b.goalsAgainst;
      });
      return { ageGroup, teams };
    });

    result.sort((a, b) => a.ageGroup.localeCompare(b.ageGroup));
    return result;
  }, [divisions, searchQuery, selectedGender, selectedAge, activeRuleset]);

  return (
    <div className="space-y-8">
      {/* League Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-md">
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-primary/5 to-accent/5" />
        <div className="absolute right-0 top-0 -z-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 shadow-inner flex-shrink-0">
              <Trophy size={36} className="stroke-[1.5]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {governingBodyName && (
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted bg-surface border border-border px-2.5 py-0.5 rounded-full">
                    {governingBodyName}
                  </span>
                )}
                {abbreviation && (
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent bg-accent/10 border border-accent/20 px-2.5 py-0.5 rounded-full">
                    {abbreviation}
                  </span>
                )}
              </div>
              <h1 className="mt-1.5 text-2xl font-extrabold text-text sm:text-3xl tracking-tight">
                {leagueName}
              </h1>
              {description && (
                <p className="text-muted text-sm mt-1 max-w-2xl">{description}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              onClick={() => setIsStandingsRulesOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold text-text bg-surface border border-border/80 hover:border-primary/50 hover:text-primary rounded-xl shadow-sm transition-all"
              title="View or configure tiebreaker and standings rules"
            >
              <Trophy size={15} className="text-primary" />
              <span>Standings & Tiebreakers</span>
            </button>

            {canManage && (
              <button
                onClick={() => setIsScheduleModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-extrabold text-white bg-primary hover:bg-primary/90 rounded-xl shadow-md transition-all"
              >
                <Plus size={16} />
                <span>Schedule Match</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* VIEW SELECTION TAB BAR */}
      <div className="flex border-b border-border/80 text-sm font-bold gap-6">
        <button
          onClick={() => setActiveTab("standings")}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-all ${
            activeTab === "standings"
              ? "border-primary text-primary font-black"
              : "border-transparent text-muted hover:text-text"
          }`}
        >
          <Trophy size={18} />
          <span>Division Standings ({divisions.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("schedule")}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-all ${
            activeTab === "schedule"
              ? "border-primary text-primary font-black"
              : "border-transparent text-muted hover:text-text"
          }`}
        >
          <Calendar size={18} />
          <span>Full Tournament Schedule ({tournamentGames.length} Matches)</span>
        </button>

        <Link
          href={`/leagues/${leagueId}/scenarios`}
          className="pb-3 flex items-center gap-2 border-b-2 border-transparent text-muted hover:text-primary transition-all"
        >
          <TrendingUp size={18} />
          <span>What-If Simulator</span>
        </Link>
      </div>

      {activeTab === "schedule" ? (
        <TournamentScheduleView leagueId={leagueId} leagueName={leagueName} games={tournamentGames} />
      ) : (
        <div className="space-y-8">
          {/* TIEBREAKER & STANDINGS RULES SUMMARY CARD */}
          <div className="bg-surface/60 border border-border/80 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2.5">
              <div className="flex items-center gap-2">
                <Trophy size={16} className="text-primary" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text">
                  Rules, Tiebreakers & Advancement
                </h3>
                <span className="text-[10px] font-bold text-muted bg-background px-2 py-0.5 rounded-full border border-border/60">
                  {activeRuleset.name || "Standard Soccer Rules"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsStandingsRulesOpen(true)}
                className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{canManage ? "Configure Rules & Advancement" : "View Full Rules"}</span>
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {/* Point System */}
              <div className="p-2.5 rounded-xl bg-background/50 border border-border/60">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted block mb-1">
                  Point Values
                </span>
                <div className="font-semibold text-text">
                  Win: <span className="text-primary font-black">{activeRuleset.pointSystem?.winPoints ?? 3} pts</span> • Tie: <span className="text-amber-400 font-bold">{activeRuleset.pointSystem?.drawPoints ?? 1} pt</span> • Loss: <span className="text-muted">{activeRuleset.pointSystem?.lossPoints ?? 0} pts</span>
                </div>
              </div>

              {/* Tiebreaker Pipeline */}
              <div className="p-2.5 rounded-xl bg-background/50 border border-border/60">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted block mb-1">
                  Tiebreaker Priority Order
                </span>
                <div className="font-semibold text-text/90 truncate" title={(activeRuleset.tieBreakerPipeline || []).map((r, i) => `${i + 1}. ${r.label || r.criterion}`).join(" > ")}>
                  {(activeRuleset.tieBreakerPipeline || []).slice(0, 3).map((r, i) => `${i + 1}. ${r.label || r.criterion}`).join(" > ")}
                  {(activeRuleset.tieBreakerPipeline?.length || 0) > 3 && " > ..."}
                </div>
              </div>

              {/* Advancement Criteria */}
              <div className="p-2.5 rounded-xl bg-background/50 border border-border/60">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted block mb-1">
                  Advancement Criteria
                </span>
                <div className="font-semibold text-emerald-400 truncate">
                  Top {activeRuleset.directQualifiersPerGroup ?? 1} team(s) advance
                  {activeRuleset.advancementZones && activeRuleset.advancementZones.length > 0 && (
                    <span className="text-text/75 font-normal ml-1">
                      ({activeRuleset.advancementZones.map((z) => `${z.startRank}${z.startRank !== z.endRank ? `-${z.endRank}` : ""}: ${z.name}`).join(", ")})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* FILTER & DRILL DOWN CONTROLS */}
          <div className="bg-surface border border-border/80 p-5 rounded-2xl shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-2.5">
              <div className="flex items-center gap-2">
                <Filter size={16} className="text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Filter Standings & Divisions
                </h3>
              </div>

              {/* View Mode Toggle: By Division vs Overall / Combined */}
              <div className="flex items-center gap-1 bg-background border border-border/60 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleViewModeChange("divisions")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    viewMode === "divisions" && selectedDivision !== "combined"
                      ? "bg-primary text-white shadow-sm"
                      : "text-muted hover:text-text"
                  }`}
                >
                  By Division
                </button>
                <button
                  type="button"
                  onClick={() => handleViewModeChange("combined")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    viewMode === "combined" || selectedDivision === "combined"
                      ? "bg-primary text-white shadow-sm"
                      : "text-muted hover:text-text"
                  }`}
                >
                  Overall / Combined Table
                </button>
              </div>
            </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
          {/* Text Search */}
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <Input
              type="text"
              placeholder="Search divisions..."
              value={searchQuery}
              onChange={(e: any) => handleSearchChange(e.target.value)}
              className="pl-9 text-sm"
            />
          </div>

          {/* Division Filter Dropdown */}
          <Select
            value={selectedDivision}
            onChange={(e: any) => handleDivisionChange(e.target.value)}
            options={[
              { value: "all", label: "All Divisions (Separate)" },
              { value: "combined", label: "Combined / Overall Standings" },
              ...divisions.map((d) => ({
                value: String(d.id),
                label: d.fullPath || d.leagueNodeName,
              })),
            ]}
            showPlaceholder={false}
          />

          {/* Gender Filter Buttons */}
          <div className="flex rounded-xl bg-background border border-border/60 p-1">
            {(["all", "boys", "girls"] as const).map((gender) => (
              <button
                type="button"
                key={gender}
                onClick={() => handleGenderChange(gender)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                  selectedGender === gender ? "bg-primary text-white shadow-sm" : "text-muted hover:text-text"
                }`}
              >
                {gender === "all" ? "All" : gender}
              </button>
            ))}
          </div>

          {/* Age group filter selector */}
          <Select
            value={selectedAge}
            onChange={(e: any) => handleAgeChange(e.target.value)}
            options={[
              { value: "all", label: "All Ages" },
              ...availableAges.map((age) => ({ value: age, label: age })),
            ]}
            showPlaceholder={false}
          />
        </div>
      </div>

      {/* Standings View Section (Combined vs By Division) */}
      <div className="space-y-12">
        {viewMode === "combined" || selectedDivision === "combined" ? (
          combinedAgeGroups.length === 0 ? (
            <Card variant="outlined" padding="lg" className="text-center py-16 bg-surface/35">
              <Shield size={40} className="mx-auto text-muted/60 mb-3" />
              <p className="text-muted font-medium">No teams or match results found matching filters.</p>
            </Card>
          ) : (
            <div className="space-y-10">
              {combinedAgeGroups.map((group) => (
                <section key={group.ageGroup} className="space-y-5">
                  <div className="pb-3 border-b border-border/80 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-text flex items-center gap-2">
                        <Trophy className="text-primary" size={20} />
                        <span>
                          {group.ageGroup !== "Other" ? `${group.ageGroup} — ` : ""}Overall Conference Standings
                        </span>
                      </h2>
                      <p className="text-xs text-muted mt-0.5">
                        Unified {group.ageGroup !== "Other" ? `${group.ageGroup} ` : ""}ranking across divisions • Division leaders & wildcard standings
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowProjections(!showProjections)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                          showProjections
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/40 shadow-sm"
                            : "bg-background text-muted border-border hover:text-text hover:border-border/80"
                        }`}
                      >
                        <TrendingUp size={14} className={showProjections ? "text-amber-400" : "text-muted"} />
                        <span>{showProjections ? "Projections (Active)" : "Show Projections"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-border/80 bg-surface shadow-sm">
                    <table className="w-full text-left border-collapse min-w-[680px]">
                      <thead>
                        <tr className="border-b border-border bg-background/50 text-[10px] font-bold uppercase tracking-wider text-muted">
                          <th className="py-1.5 px-3 w-12 text-center">Pos</th>
                          <th className="py-1.5 px-2 text-center">Div</th>
                          <th className="py-1.5 px-3">Club / Team</th>
                          <th className="py-1.5 px-2 text-center">GP</th>
                          <th className="py-1.5 px-2 text-center" title="Games Remaining">GR</th>
                          <th className="py-1.5 px-2 text-center">W</th>
                          <th className="py-1.5 px-2 text-center">L</th>
                          <th className="py-1.5 px-2 text-center">D</th>
                          <th className="py-1.5 px-2 text-center">GF</th>
                          <th className="py-1.5 px-2 text-center font-normal">GA</th>
                          <th className="py-1.5 px-2 text-center font-normal">GD</th>
                          <th className="py-1.5 px-3 text-center text-primary font-black">Pts</th>
                          <th className="py-1.5 px-2 text-center text-muted font-bold">PPG</th>
                          <th className="py-1.5 px-3 text-center font-bold">Seeding / Status</th>
                          {showProjections && (
                            <th className="py-1.5 px-2 text-center text-amber-400 font-bold" title="Maximum Possible Points">Max Pts</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {group.teams.map((team, index) => {
                          const gd = team.goalsFor - team.goalsAgainst;
                          const ppg = team.pointsPerGame ?? (team.gamesPlayed > 0 ? (team.points / team.gamesPlayed).toFixed(2) : "0.00");
                          const isHighlighted = highlightTeamSeasonId !== null && team.teamSeasonId === highlightTeamSeasonId;
                          const overallRank = index + 1;
                          const grCount = (team.unplayedMatches || []).filter(
                            (m) => m.homeTeamSeasonId === team.teamSeasonId || m.awayTeamSeasonId === team.teamSeasonId
                          ).length;

                          const isDivLeader = team.isDivWinner;
                          const nonLeaders = group.teams.filter((t) => !t.isDivWinner);
                          const wildcardIndex = nonLeaders.findIndex((t) => t.teamSeasonId === team.teamSeasonId);
                          const isWildcardLine = !isDivLeader && wildcardIndex >= 0 && wildcardIndex < 2;

                          const rowBorderClass = isHighlighted
                            ? "bg-primary/15 border-l-4 border-l-primary font-bold shadow-sm"
                            : isDivLeader
                              ? "border-l-4 border-l-amber-500 bg-amber-500/5 hover:bg-amber-500/10"
                              : isWildcardLine
                                ? "border-l-4 border-l-emerald-500 bg-emerald-500/5 hover:bg-emerald-500/10"
                                : "hover:bg-background/25 last:border-none";

                          return (
                            <tr key={`${team.divisionId}_${team.teamSeasonId}`} className={`border-b border-border/60 transition-colors ${rowBorderClass}`}>
                              <td className="py-1.5 px-3 font-bold text-center text-muted/80 text-xs sm:text-sm">
                                {overallRank}
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface border border-border text-muted">
                                  {team.divisionName.replace(/ECNL RL\s*/i, "").trim()}
                                </span>
                              </td>
                              <td className="py-1.5 px-3">
                                <Link
                                  href={`/teams/${team.teamSeasonId}`}
                                  className={`font-bold transition-colors text-xs sm:text-sm leading-tight block ${
                                    isHighlighted ? "text-primary hover:underline" : "text-text hover:text-primary"
                                  }`}
                                >
                                  {team.clubName && <span className="font-semibold text-[10px] text-muted block">{team.clubName}</span>}
                                  <span className="flex items-center gap-1.5 flex-wrap">
                                    <span>{team.teamName}</span>
                                    {isHighlighted && (
                                      <span className="inline-flex items-center text-[10px] font-extrabold text-primary bg-primary/20 border border-primary/30 px-1.5 py-0.5 rounded-full">
                                        Selected Team
                                      </span>
                                    )}
                                  </span>
                                </Link>
                              </td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-medium">{team.gamesPlayed}</td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-mono text-muted">{grCount}</td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-semibold text-success">{team.wins}</td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-semibold text-danger">{team.losses}</td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-semibold text-muted">{team.draws}</td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm text-text/75">{team.goalsFor}</td>
                              <td className="py-1.5 px-2 text-center text-xs sm:text-sm text-muted/75">{team.goalsAgainst}</td>
                              <td className={`py-1.5 px-2 text-center text-xs sm:text-sm font-bold ${gd > 0 ? "text-success" : gd < 0 ? "text-danger" : "text-muted"}`}>
                                {gd > 0 ? `+${gd}` : gd}
                              </td>
                              <td className="py-1.5 px-3 text-center font-extrabold text-primary text-sm sm:text-base">
                                <div>{team.points}</div>
                                {team.bonusPoints !== undefined && team.bonusPoints > 0 && (
                                  <div className="text-[9px] text-emerald-400/90 font-semibold tracking-tight">+{team.bonusPoints} bns</div>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-center text-xs text-muted font-mono font-medium">
                                {typeof ppg === "number" ? ppg.toFixed(2) : ppg}
                              </td>
                              <td className="py-1.5 px-3 text-center">
                                {team.hasClinched && isDivLeader ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                    ✓ Clinched Div (#{team.divisionRank})
                                  </span>
                                ) : team.hasClinched ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                                    ✓ Clinched Berth
                                  </span>
                                ) : isDivLeader ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold tracking-wider bg-amber-500/10 text-amber-300/90 border border-amber-500/30">
                                    Div Leader (#1)
                                  </span>
                                ) : isWildcardLine ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold tracking-wider bg-emerald-500/10 text-emerald-400/90 border border-emerald-500/30">
                                    Wildcard Spot #{wildcardIndex + 1}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-muted">
                                    #{team.divisionRank} in div
                                  </span>
                                )}
                              </td>
                              {showProjections && (
                                <td className="py-1.5 px-2 text-center text-xs font-mono font-bold text-amber-400">
                                  {team.points + grCount * (activeRuleset?.pointSystem?.winPoints ?? 3)}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Combined View Legend */}
                  <div className="bg-surface/50 border border-border/60 rounded-xl p-3 flex flex-wrap items-center gap-4 text-xs text-muted">
                    <span className="font-bold text-text">Seeding Key:</span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-full bg-amber-500/30 border border-amber-500/50" />
                      <span>Division Leader (Top seed per division)</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-full bg-emerald-500/30 border border-emerald-500/50" />
                      <span>Wildcard Line (Next best overall record)</span>
                    </span>
                  </div>
                </section>
              ))}
            </div>
          )
        ) : filteredDivisions.length === 0 ? (
          <Card variant="outlined" padding="lg" className="text-center py-16 bg-surface/35">
            <Shield size={40} className="mx-auto text-muted/60 mb-3" />
            <p className="text-muted font-medium">No divisions found matching your filters.</p>
          </Card>
        ) : (
          filteredDivisions.map((division) => {
            const divisionProjections = calculateStandingsProjections(
              division.standings,
              division.unplayedMatches || [],
              activeRuleset,
              { playoffSpots: activeRuleset?.directQualifiersPerGroup ?? 1 },
            );

            return (
            <section key={division.id} className="space-y-6">
              <div className="pb-3 border-b border-border/80 flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-text flex items-center gap-2">
                    <Shield className="text-primary" size={20} />
                    <span>{division.fullPath || division.leagueNodeName}</span>
                  </h2>
                  <p className="text-xs text-muted mt-0.5">{division.seasonName} Season Standings</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowProjections(!showProjections)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                      showProjections
                        ? "bg-amber-500/15 text-amber-300 border-amber-500/40 shadow-sm"
                        : "bg-background text-muted border-border hover:text-text hover:border-border/80"
                    }`}
                  >
                    <TrendingUp size={14} className={showProjections ? "text-amber-400" : "text-muted"} />
                    <span>{showProjections ? "Projections (Active)" : "Show Projections"}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Standings Table - Left (2 cols) */}
                <div className="lg:col-span-2 overflow-x-auto rounded-2xl border border-border/80 bg-surface shadow-sm">
                  <table className="w-full text-left border-collapse min-w-[500px]">
                    <thead>
                      <tr className="border-b border-border bg-background/50 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <th className="py-1.5 px-3 w-12 text-center">Pos</th>
                        <th className="py-1.5 px-3">Club / Team</th>
                        <th className="py-1.5 px-2 text-center">GP</th>
                        <th className="py-1.5 px-2 text-center" title="Games Remaining">GR</th>
                        <th className="py-1.5 px-2 text-center">W</th>
                        <th className="py-1.5 px-2 text-center">L</th>
                        <th className="py-1.5 px-2 text-center">D</th>
                        <th className="py-1.5 px-2 text-center">GF</th>
                        <th className="py-1.5 px-2 text-center font-normal">GA</th>
                        <th className="py-1.5 px-2 text-center font-normal">GD</th>
                        <th className="py-1.5 px-3 text-center text-primary font-black">Pts</th>
                        {showProjections && (
                          <>
                            <th className="py-1.5 px-2 text-center text-amber-400 font-bold" title="Maximum Possible Points">Max Pts</th>
                            <th className="py-1.5 px-3 text-center text-amber-400 font-bold" title="Mathematical Projected Finish Range">Proj. Finish</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {division.standings.length === 0 ? (
                        <tr>
                          <td colSpan={showProjections ? 13 : 11} className="py-4 text-center text-sm text-muted font-medium">
                            No match results reported for this division yet.
                          </td>
                        </tr>
                      ) : (
                        division.standings.map((team, index) => {
                          const gd = team.goalsFor - team.goalsAgainst;
                          const proj = divisionProjections.get(team.teamSeasonId);
                          const isHighlighted = highlightTeamSeasonId !== null && team.teamSeasonId === highlightTeamSeasonId;
                          const rank = index + 1;
                          const isAdvancing = rank <= (activeRuleset?.directQualifiersPerGroup ?? 1);
                          const matchingZone = activeRuleset?.advancementZones?.find((z) => rank >= z.startRank && rank <= z.endRank);
                          const hasClinched = proj?.clinchBadge === "c-div" || proj?.clinchBadge === "c-playoff";

                          const rowBorderClass = isHighlighted
                            ? "bg-primary/15 border-l-4 border-l-primary font-bold shadow-sm"
                            : matchingZone
                              ? matchingZone.color === "emerald"
                                ? "border-l-4 border-l-emerald-500 bg-emerald-500/5 hover:bg-emerald-500/10"
                                : matchingZone.color === "blue"
                                  ? "border-l-4 border-l-blue-500 bg-blue-500/5 hover:bg-blue-500/10"
                                  : matchingZone.color === "amber"
                                    ? "border-l-4 border-l-amber-500 bg-amber-500/5 hover:bg-amber-500/10"
                                    : "border-l-4 border-l-rose-500 bg-rose-500/5 hover:bg-rose-500/10"
                              : isAdvancing
                                ? "border-l-4 border-l-emerald-500 bg-emerald-500/5 hover:bg-emerald-500/10"
                                : "hover:bg-background/25 last:border-none";

                          return (
                            <React.Fragment key={team.teamSeasonId}>
                              <tr className={`border-b border-border/60 transition-colors ${rowBorderClass}`}>
                                <td className="py-1.5 px-3 font-bold text-center text-muted/80 text-xs sm:text-sm">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <span>{rank}</span>
                                    {hasClinched && matchingZone ? (
                                      <span
                                        title={matchingZone.name}
                                        className={`inline-flex items-center justify-center text-[9px] px-1 py-0.5 rounded font-black uppercase tracking-wider ${
                                          matchingZone.color === "emerald"
                                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                                            : matchingZone.color === "blue"
                                              ? "bg-blue-500/20 text-blue-400 border border-blue-500/40"
                                              : matchingZone.color === "amber"
                                                ? "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                                                : "bg-rose-500/20 text-rose-400 border border-rose-500/40"
                                        }`}
                                      >
                                        ADV
                                      </span>
                                    ) : hasClinched && isAdvancing ? (
                                      <span
                                        title={`Clinched Postseason Berth (Top ${activeRuleset?.directQualifiersPerGroup ?? 1})`}
                                        className="inline-flex items-center justify-center text-[9px] px-1 py-0.5 rounded font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                                      >
                                        ADV
                                      </span>
                                    ) : null}
                                    {proj?.clinchBadge && (
                                      <span
                                        title={proj.clinchNote}
                                        className={`inline-flex items-center justify-center cursor-help text-[9px] px-1 py-0.5 rounded font-mono font-black border uppercase tracking-wider ${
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
                                    {team.tiebreakerReason && (
                                      <span
                                        title={`Tiebreaker: ${team.tiebreakerReason}`}
                                        className="inline-flex items-center justify-center cursor-help text-[9px] text-amber-400 bg-amber-500/10 px-1 py-0.5 rounded font-mono border border-amber-500/30"
                                      >
                                        TB
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-1.5 px-3">
                                  <Link
                                    href={`/teams/${team.teamSeasonId}`}
                                    className={`font-bold transition-colors text-xs sm:text-sm leading-tight block ${
                                      isHighlighted ? "text-primary hover:underline" : "text-text hover:text-primary"
                                    }`}
                                  >
                                    {team.clubName && <span className="font-semibold text-[10px] text-muted block">{team.clubName}</span>}
                                    <span className="flex items-center gap-1.5 flex-wrap">
                                      <span>{team.teamName}</span>
                                      {isHighlighted && (
                                        <span className="inline-flex items-center text-[10px] font-extrabold text-primary bg-primary/20 border border-primary/30 px-1.5 py-0.5 rounded-full">
                                          Selected Team
                                        </span>
                                      )}
                                    </span>
                                  </Link>
                                </td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-medium">{team.gamesPlayed}</td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-mono text-muted">{proj?.gamesRemaining ?? 0}</td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-semibold text-success">{team.wins}</td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-semibold text-danger">{team.losses}</td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm font-semibold text-muted">{team.draws}</td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm text-text/75">{team.goalsFor}</td>
                                <td className="py-1.5 px-2 text-center text-xs sm:text-sm text-muted/75">{team.goalsAgainst}</td>
                                <td className={`py-1.5 px-2 text-center text-xs sm:text-sm font-bold ${gd > 0 ? "text-success" : gd < 0 ? "text-danger" : "text-muted"}`}>
                                  {gd > 0 ? `+${gd}` : gd}
                                </td>
                                <td className="py-1.5 px-3 text-center font-extrabold text-primary text-sm sm:text-base">
                                  <div>{team.points}</div>
                                  {team.bonusPoints !== undefined && team.bonusPoints > 0 && (
                                    <div className="text-[9px] text-emerald-400/90 font-semibold tracking-tight">+{team.bonusPoints} bns</div>
                                  )}
                                </td>
                                {showProjections && (
                                  <>
                                    <td className="py-1.5 px-2 text-center text-xs font-bold text-amber-400 font-mono">
                                      {proj?.maxPossiblePoints ?? team.points}
                                    </td>
                                    <td className="py-1.5 px-3 text-center text-xs">
                                      <div className="inline-flex items-center justify-center gap-1">
                                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 font-mono text-[11px] font-bold">
                                          {proj?.finishRange || "—"}
                                        </span>
                                        {proj?.magicNumber !== null && proj?.magicNumber !== undefined && proj?.magicNumber > 0 && (
                                          <span
                                            title={`Magic Number: ${proj.magicNumber} pts needed to clinch 1st place`}
                                            className="text-[9px] text-muted font-mono bg-background px-1 py-0.5 rounded border border-border"
                                          >
                                            M#{proj.magicNumber}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                  </>
                                )}
                              </tr>

                              {/* Dynamic Visual Qualification Cutoff Line based on configured ruleset */}
                              {(() => {
                                const primaryZone = activeRuleset?.advancementZones?.[0];
                                const cutoffSpots = primaryZone ? primaryZone.endRank : (activeRuleset?.directQualifiersPerGroup ?? 1);
                                if (cutoffSpots <= 0 || rank !== cutoffSpots || division.standings.length <= cutoffSpots) {
                                  return null;
                                }
                                const cutoffLabel = primaryZone
                                  ? primaryZone.name
                                  : cutoffSpots === 1
                                    ? "Top Team Advances to Postseason / Playoff Berth"
                                    : `Top ${cutoffSpots} Advance to Postseason / Playoff Berth`;
                                return (
                                  <tr key="advancement-cutoff-line" className="bg-emerald-500/10 border-y-2 border-emerald-500/30 text-[10px] text-emerald-400 font-bold tracking-wider uppercase">
                                    <td colSpan={showProjections ? 13 : 11} className="py-1 px-3">
                                      <div className="flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                                        <span>{cutoffLabel}</span>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })()}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>

                  {/* Visual Qualification & Status Legend */}
                  <div className="flex flex-wrap items-center gap-4 px-3 py-2 border-t border-border/60 bg-background/40 text-[11px] text-muted font-medium">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded bg-emerald-500/30 border border-emerald-500"></span>
                      <span>
                        {activeRuleset?.advancementZones && activeRuleset.advancementZones.length > 0
                          ? activeRuleset.advancementZones[0].name
                          : `Playoff Qualification (Top ${activeRuleset?.directQualifiersPerGroup ?? 1})`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center justify-center text-[9px] px-1 py-0.2 rounded font-mono font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">C</span>
                      <span>Clinched 1st Place</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center justify-center text-[9px] px-1 py-0.2 rounded font-mono font-black bg-rose-500/15 text-rose-400 border border-rose-500/30">E</span>
                      <span>Eliminated from 1st</span>
                    </div>
                    {division.standings.some((t) => t.tiebreakerReason) && (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center justify-center text-[9px] px-1 py-0.2 rounded font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">TB</span>
                        <span>Tiebreaker Applied</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Recent Games Panel - Right (1 col) */}
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-text flex items-center gap-1.5 px-1 uppercase tracking-wider text-muted">
                    <Calendar size={14} className="text-primary" />
                    <span>Recent / Upcoming Matches</span>
                  </h3>
                  
                  {division.games.length === 0 ? (
                    <Card variant="outlined" padding="md" className="text-center py-6 text-muted text-sm font-medium bg-surface/30">
                      No matches scheduled.
                    </Card>
                  ) : (
                    <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
                      {division.games.map((game) => {
                        const isCompleted = game.status === "completed";
                        const homeClub = (game as any).homeClubAbbreviation || game.homeClubName || "";
                        const awayClub = (game as any).awayClubAbbreviation || game.awayClubName || "";
                        const fullHomeName = `${game.homeClubName || ""} ${game.homeTeamName}`.trim();
                        const fullAwayName = `${game.awayClubName || ""} ${game.awayTeamName}`.trim();
                        const shortHomeName = `${homeClub} ${game.homeTeamName}`.trim();
                        const shortAwayName = `${awayClub} ${game.awayTeamName}`.trim();

                        return (
                          <Card key={game.id} variant="default" padding="sm" className="bg-surface/50 border-border/80 text-xs">
                            <div className="flex justify-between items-center text-[10px] text-muted mb-2 border-b border-border/40 pb-1">
                              <span className="capitalize font-semibold">{game.gameType}</span>
                              {isCompleted ? (
                                <span className="font-extrabold text-success uppercase">Final</span>
                              ) : (
                                <span>{game.startDate}</span>
                              )}
                            </div>
                            
                            <div className="space-y-1.5">
                              <div className="flex justify-between items-center gap-2">
                                <span className="font-medium truncate flex-1 min-w-0" title={fullHomeName}>
                                  {shortHomeName}
                                </span>
                                {isCompleted ? (
                                  <span className="font-bold text-sm bg-background px-1.5 rounded">{game.homeScore}</span>
                                ) : (
                                  <span className="text-[10px] text-muted flex-shrink-0">Home</span>
                                )}
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="font-medium truncate flex-1 min-w-0" title={fullAwayName}>
                                  {shortAwayName}
                                </span>
                                {isCompleted ? (
                                  <span className="font-bold text-sm bg-background px-1.5 rounded">{game.awayScore}</span>
                                ) : (
                                  <span className="text-[10px] text-muted flex-shrink-0">Away</span>
                                )}
                              </div>
                            </div>

                            <div className="mt-2.5 pt-2 border-t border-border/40 flex items-center justify-between text-[10px] text-muted">
                              <span className="flex items-center gap-1 font-mono">
                                <Clock size={10} />
                                <span>{formatTimeStandard(game.startTime)}</span>
                              </span>

                              {canManage && (
                                <button
                                  onClick={() => setQuickScoreGame(game)}
                                  className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400 hover:underline"
                                  title="Enter or update match score"
                                >
                                  <Edit3 size={11} />
                                  <span>Quick Score</span>
                                </button>
                              )}
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })
      )}
      </div>
      </div>
      )}

      {/* QUICK SCORE MODAL */}
      {quickScoreGame && (
        <QuickScoreModal
          gameId={quickScoreGame.id}
          homeTeamName={`${(quickScoreGame as any).homeClubAbbreviation || quickScoreGame.homeClubName || ""} ${quickScoreGame.homeTeamName}`.trim()}
          awayTeamName={`${(quickScoreGame as any).awayClubAbbreviation || quickScoreGame.awayClubName || ""} ${quickScoreGame.awayTeamName}`.trim()}
          currentHomeScore={quickScoreGame.homeScore}
          currentAwayScore={quickScoreGame.awayScore}
          onClose={() => setQuickScoreGame(null)}
        />
      )}

      {/* GAME SCHEDULER MODAL */}
      {isScheduleModalOpen && (
        <GameSchedulerModal
          onClose={() => setIsScheduleModalOpen(false)}
        />
      )}

      {/* STANDINGS & ADVANCEMENT RULES MODAL */}
      <StandingsRulesModal
        isOpen={isStandingsRulesOpen}
        onClose={() => setIsStandingsRulesOpen(false)}
        target={
          leagueId
            ? {
                type: "league",
                id: leagueId,
                name: leagueName,
                leagueId: leagueId,
              }
            : null
        }
        initialRuleset={activeRuleset}
        onSave={handleSaveRuleset}
        onApplyToAllSubnodes={handleApplyRulesetToAll}
      />
    </div>
  );
}
