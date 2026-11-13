"use client";

import React, { useState, useTransition, useRef, useEffect } from "react";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Users,
  Calendar,
  Layers,
  ArrowRight,
  Loader2,
  HelpCircle,
  ShieldAlert,
  Info,
  Check,
  UserPlus,
  Trophy,
  FileText,
  Paperclip,
  Sliders,
  Settings2,
  HeartHandshake,
} from "lucide-react";
import Button from "@/components/ui/Button";
import Select from "@/components/ui/Select";
import Input from "@/components/ui/Input";
import {
  batchImportTeams,
  batchImportSchedule,
  batchImportRoster,
  getImportLocationsData,
  TeamImportRecord,
  ScheduleImportRecord,
  RosterImportRecord,
  ParentImportRecord,
} from "@/lib/actions/import-actions";
import EntityMatchingWizardModal, { UnmatchedFieldItem } from "@/components/admin/importer/EntityMatchingWizardModal";
import { createInlineLeague, createInlineLeagueNode, carryoverLeagueTeamsFromPreviousSeason } from "@/lib/actions/league-actions";
import { discernVenueAndField, discernClubAndTeam, isTbdOrSeedTeam, normalizeTeamName } from "@/lib/utils/locationUtils";
import { normalizeGender, formatGenderDisplay } from "@/lib/utils/gender";
import { parseGameDatesAndTimesUTC } from "@/lib/utils/dateTimeUtils";

interface BatchImporterClientProps {
  seasons: { id: number; name: string }[];
  leagues?: { id: number; name: string; isTournament: boolean }[];
  leagueNodes?: {
    id: number;
    leagueNodeId?: number;
    parentId?: number | null;
    leagueId?: number;
    name: string;
    nodeName?: string;
    level?: number | null;
  }[];
  teamSeasons?: { id: number; seasonId: number; clubName: string; teamName: string; label: string }[];
}

// Robust CSV Line Parser respecting quotes and escaped characters
export function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' || char === "'") {
      if (inQuotes && line[i + 1] === char) {
        current += char;
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((char === "," || char === "\t") && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function detectScheduleHeaderMapping(headers: string[]) {
  const sMap = {
    startDate: -1,
    startTime: -1,
    homeClub: -1,
    homeTeam: -1,
    awayClub: -1,
    awayTeam: -1,
    gender: -1,
    location: -1,
    sublocation: -1,
    gameType: -1,
    divisionName: -1,
    homeScore: -1,
    awayScore: -1,
    status: -1,
    gameNumber: -1,
  };

  headers.forEach((header, idx) => {
    const h = header.toLowerCase().trim().replace(/[^a-z0-9]/g, "");

    // 1. START DATE
    if (h === "date" || h === "gamedate" || h === "matchdate" || h === "dt") {
      sMap.startDate = idx;
    } else if (sMap.startDate === -1 && h.includes("date") && !h.includes("sort") && !h.includes("update")) {
      sMap.startDate = idx;
    }

    // 2. START TIME
    if (h === "time" || h === "gametime" || h === "matchtime" || h === "tm") {
      sMap.startTime = idx;
    } else if (sMap.startTime === -1 && h.includes("time") && !h.includes("sort") && !h.includes("update")) {
      sMap.startTime = idx;
    }

    // 3. HOME CLUB & HOME TEAM
    if (h === "homeclub" || h === "homeclubname") {
      sMap.homeClub = idx;
    } else if (sMap.homeClub === -1 && h.includes("homeclub")) {
      sMap.homeClub = idx;
    }

    if (h === "hometeam" || h === "hometeamname" || h === "home") {
      sMap.homeTeam = idx;
    } else if (sMap.homeTeam === -1 && (h.includes("hometeam") || h === "home")) {
      sMap.homeTeam = idx;
    }

    // 4. AWAY CLUB & AWAY TEAM
    if (h === "awayclub" || h === "awayclubname" || h === "visitorclub") {
      sMap.awayClub = idx;
    } else if (sMap.awayClub === -1 && h.includes("awayclub")) {
      sMap.awayClub = idx;
    }

    if (h === "awayteam" || h === "awayteamname" || h === "away" || h === "visitingteam") {
      sMap.awayTeam = idx;
    } else if (sMap.awayTeam === -1 && (h.includes("awayteam") || h === "away" || h === "visitor")) {
      sMap.awayTeam = idx;
    }

    // 5. GENDER
    if (h === "gender" || h === "sex") {
      sMap.gender = idx;
    }

    // 6. LOCATION / VENUE / EXPORT SITE / COMPLEX
    if (h === "exportsite" || h === "venue" || h === "location" || h === "complex" || h === "facility") {
      sMap.location = idx;
    } else if (sMap.location === -1 && (h.includes("location") || h.includes("venue") || h.includes("complex") || h.includes("facility"))) {
      sMap.location = idx;
    }

    // 7. SUBLOCATION / FIELD / EXPORT FIELD
    if (h === "exportfield" || h === "field" || h === "pitch" || h === "sublocation" || h === "fieldno") {
      sMap.sublocation = idx;
    } else if (sMap.sublocation === -1 && (h.includes("field") || h.includes("pitch") || h.includes("sublocation"))) {
      sMap.sublocation = idx;
    }

    // 8. GAME TYPE / PLAY TYPE / ROUND
    if (h === "type" || h === "gametype" || h === "round" || h === "playtype") {
      sMap.gameType = idx;
    } else if (sMap.gameType === -1 && (h.includes("gametype") || h.includes("round") || h.includes("playtype"))) {
      sMap.gameType = idx;
    }

    // 9. DIVISION NAME
    if (h === "divisionname" || h === "division" || h === "agegroup" || h === "bracket" || h === "group") {
      sMap.divisionName = idx;
    } else if (sMap.divisionName === -1 && (h.includes("division") || h.includes("agegroup") || h.includes("bracket"))) {
      sMap.divisionName = idx;
    }

    // 10. HOME SCORE
    if (h === "homescore" || h === "hscore" || h === "hg" || h === "homegoals" || h === "scorehome") {
      sMap.homeScore = idx;
    } else if (sMap.homeScore === -1 && (h.includes("homescore") || h.includes("hscore"))) {
      sMap.homeScore = idx;
    }

    // 11. AWAY SCORE
    if (h === "awayscore" || h === "ascore" || h === "ag" || h === "awaygoals" || h === "scoreaway") {
      sMap.awayScore = idx;
    } else if (sMap.awayScore === -1 && (h.includes("awayscore") || h.includes("ascore"))) {
      sMap.awayScore = idx;
    }

    // 12. STATUS
    if (h === "status" || h === "gamestatus" || h === "matchstatus" || h === "result") {
      sMap.status = idx;
    } else if (sMap.status === -1 && (h.includes("status") || h.includes("result"))) {
      sMap.status = idx;
    }

    // 13. GAME / MATCH NUMBER
    if (h === "gm" || h === "gm#" || h === "game" || h === "game#" || h === "gamenumber" || h === "match" || h === "match#" || h === "matchnumber" || h === "gameid" || h === "matchid") {
      sMap.gameNumber = idx;
    } else if (sMap.gameNumber === -1 && (h === "gm" || h.includes("gamenum") || h.includes("matchnum"))) {
      sMap.gameNumber = idx;
    }
  });

  return sMap;
}

function detectTeamsHeaderMapping(headers: string[]) {
  const tMap = {
    clubName: -1,
    teamName: -1,
    gender: -1,
    city: -1,
    state: -1,
  };

  headers.forEach((header, idx) => {
    const h = header.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
    if (h.includes("club")) tMap.clubName = idx;
    else if (h.includes("team")) tMap.teamName = idx;
    else if (h.includes("gender") || h === "sex") tMap.gender = idx;
    else if (h.includes("city")) tMap.city = idx;
    else if (h.includes("state")) tMap.state = idx;
  });

  return tMap;
}

function normalizeGenderInput(genderStr?: string): "MALE" | "FEMALE" | "MIXED" {
  return normalizeGender(genderStr, "MIXED");
}

function normalizeGenderDisplay(genderStr?: string): string {
  return formatGenderDisplay(genderStr);
}

function cleanGrade(gradeStr?: string): string | undefined {
  if (!gradeStr) return undefined;
  const cleaned = gradeStr.replace(/[\s\-_]*grade/gi, "").trim();
  return cleaned || gradeStr.trim();
}

export function normalizeScheduleGameType(rawStr?: string, defaultType: string = "league"): string {
  if (!rawStr || !rawStr.trim()) return defaultType;
  const s = rawStr.trim().toLowerCase();

  if (["final", "finals", "championship", "gold final", "silver final"].includes(s)) return "final";
  if (["semifinal", "semi-final", "semifinals", "semi", "semis"].includes(s)) return "semifinal";
  if (["quarterfinal", "quarter-final", "quarterfinals", "quarter"].includes(s)) return "quarterfinal";
  if (["round_of_16", "round of 16", "r16", "sweet 16"].includes(s)) return "round_of_16";
  if (["group_stage", "group", "group play", "group stage", "pool play", "round robin"].includes(s)) return "group_stage";
  if (["playoff", "playoffs", "knockout", "postseason"].includes(s)) return "playoff";
  if (["consolation", "consolation final", "3rd place"].includes(s)) return "consolation";
  if (["showcase"].includes(s)) return "showcase";
  if (["friendly", "scrimmage", "exhibition"].includes(s)) return s;
  if (["tournament"].includes(s)) return "tournament";
  if (["league"].includes(s)) return "league";

  return defaultType;
}

// Synchronous Header Auto-Detection
function detectRosterHeaderMapping(headers: string[]) {
  const rMap = {
    firstName: -1,
    lastName: -1,
    gender: -1,
    birthDate: -1,
    jerseyNumber: -1,
    position: -1,
    grade: -1,
    email: -1,
    phone: -1,
    status: -1,
    clubName: -1,
    teamName: -1,
    parent1FirstName: -1,
    parent1LastName: -1,
    parent1Email: -1,
    parent1Phone: -1,
    parent2FirstName: -1,
    parent2LastName: -1,
    parent2Email: -1,
    parent2Phone: -1,
  };

  headers.forEach((header, idx) => {
    const h = header.toLowerCase().trim().replace(/[^a-z0-9]/g, "");

    // PARENT 1 FIELDS
    if (h.startsWith("parent1") || h.includes("guardian1") || h.includes("mom") || h.includes("mother")) {
      if (h.includes("first") || h.includes("fname")) rMap.parent1FirstName = idx;
      else if (h.includes("last") || h.includes("lname")) rMap.parent1LastName = idx;
      else if (h.includes("email") || h.includes("mail")) rMap.parent1Email = idx;
      else if (h.includes("mobile") || h.includes("phone") || h.includes("cell") || h.includes("number")) rMap.parent1Phone = idx;
    }
    // PARENT 2 FIELDS
    else if (h.startsWith("parent2") || h.includes("guardian2") || h.includes("dad") || h.includes("father")) {
      if (h.includes("first") || h.includes("fname")) rMap.parent2FirstName = idx;
      else if (h.includes("last") || h.includes("lname")) rMap.parent2LastName = idx;
      else if (h.includes("email") || h.includes("mail")) rMap.parent2Email = idx;
      else if (h.includes("phone") || h.includes("mobile") || h.includes("cell") || h.includes("number")) rMap.parent2Phone = idx;
    }
    // PLAYER FIELDS
    else {
      if (h.includes("playerfirst") || h === "playername" || (h.includes("first") && !h.includes("parent"))) {
        rMap.firstName = idx;
      } else if (h.includes("playerlast") || (h.includes("last") && !h.includes("parent"))) {
        rMap.lastName = idx;
      } else if (h.includes("gender") || h === "sex" || h === "g") {
        rMap.gender = idx;
      } else if (h.includes("birth") || h.includes("dob")) {
        rMap.birthDate = idx;
      } else if (h.includes("jersey") || h.includes("shirt") || h.includes("number") || h === "num" || h === "no") {
        rMap.jerseyNumber = idx;
      } else if (h.includes("pos") || h.includes("role")) {
        rMap.position = idx;
      } else if (h.includes("grade") || h.includes("class")) {
        rMap.grade = idx;
      } else if (h.includes("email") && !h.includes("parent")) {
        rMap.email = idx;
      } else if ((h.includes("phone") || h.includes("mobile")) && !h.includes("parent")) {
        rMap.phone = idx;
      } else if (h.includes("status")) {
        rMap.status = idx;
      } else if (h.includes("club")) {
        rMap.clubName = idx;
      } else if (h.includes("team") && !h.includes("teamseason") && !h.includes("seasonid")) {
        rMap.teamName = idx;
      }
    }
  });

  return rMap;
}

export default function BatchImporterClient({
  seasons,
  leagues = [],
  leagueNodes = [],
  teamSeasons = [],
}: BatchImporterClientProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Import Mode: Roster Players (default), Clubs & Teams, or Match Schedules
  const [importMode, setImportMode] = useState<"roster" | "teams" | "schedule">("roster");

  // Target Season & Target Team Selection
  const [targetSeasonId, setTargetSeasonId] = useState<number>(seasons[0]?.id || 1);
  const [targetRosterTeamSeasonId, setTargetRosterTeamSeasonId] = useState<number | "">("");

  // Input Data & File State
  const [rawText, setRawText] = useState<string>("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [hasHeaderRow, setHasHeaderRow] = useState<boolean>(true);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);

  // Schedule Mode Options
  const [defaultScheduleGameType, setDefaultScheduleGameType] = useState<"league" | "tournament" | "friendly" | "playoff">("league");
  const [selectedLeagueId, setSelectedLeagueId] = useState<number | "">("");
  const [leagueNodeId, setLeagueNodeId] = useState<number | "">("");
  const [defaultTimezone, setDefaultTimezone] = useState<string>("America/New_York");
  const [scheduleHostTeamSeasonId, setScheduleHostTeamSeasonId] = useState<number | "">("");

  // Dynamic Lists for Leagues & Nodes
  const [leaguesList, setLeaguesList] = useState(leagues || []);
  const [nodesList, setNodesList] = useState(leagueNodes || []);

  // Inline Creation Modal States
  const [isLeagueModalOpen, setIsLeagueModalOpen] = useState(false);
  const [newLeagueName, setNewLeagueName] = useState("");
  const [newLeagueIsTournament, setNewLeagueIsTournament] = useState(false);
  const [newLeagueFormat, setNewLeagueFormat] = useState<string>("11v11");
  const [newLeaguePeriodDuration, setNewLeaguePeriodDuration] = useState<string>("40");
  const [newLeagueTiebreaker, setNewLeagueTiebreaker] = useState<string>("penalties");

  const [isNodeModalOpen, setIsNodeModalOpen] = useState(false);
  const [newNodeName, setNewNodeName] = useState("");
  const [newNodeParentId, setNewNodeParentId] = useState<number | "">("");
  const [isCreatingNode, setIsCreatingNode] = useState(false);

  // Interactive Entity Matching Wizard States
  const [isWizardOpen, setIsWizardOpen] = useState<boolean>(false);
  const [unmatchedClubs, setUnmatchedClubs] = useState<string[]>([]);
  const [unmatchedTeams, setUnmatchedTeams] = useState<{ teamName: string; clubName: string }[]>([]);
  const [unmatchedLocations, setUnmatchedLocations] = useState<string[]>([]);
  const [unmatchedFields, setUnmatchedFields] = useState<(string | UnmatchedFieldItem)[]>([]);
  const [dbClubs, setDbClubs] = useState<{ id: number; name: string; abbreviation?: string }[]>([]);
  const [dbLocations, setDbLocations] = useState<{ id: number; name: string; abbreviation?: string; address?: string | null }[]>([]);
  const [dbSublocations, setDbSublocations] = useState<{ id: number; name: string; code?: string; locationId?: number; locationName?: string }[]>([]);

  const handleCreateLeagueInline = async () => {
    if (!newLeagueName.trim()) return;
    try {
      const matchRulesObj = {
        format: newLeagueFormat,
        halfDurationMinutes: Number(newLeaguePeriodDuration) || 40,
        tiebreaker: newLeagueTiebreaker,
      };
      const matchRulesStr = JSON.stringify(matchRulesObj, null, 2);

      const created = await createInlineLeague(newLeagueName, newLeagueIsTournament, matchRulesStr);
      setLeaguesList((prev) => [...prev, created]);
      setSelectedLeagueId(created.id);
      setIsLeagueModalOpen(false);
      setNewLeagueName("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to create league");
    }
  };

  const handleCarryoverTeams = async () => {
    if (!selectedLeagueId || seasons.length < 2) return;
    // Find previous season ID
    const curSeasonIdx = seasons.findIndex((s) => s.id === targetSeasonId);
    const prevSeason = seasons[curSeasonIdx + 1] || seasons[0];
    if (!prevSeason || prevSeason.id === targetSeasonId) {
      setErrorMsg("No previous season found to carry over teams from.");
      return;
    }

    try {
      const res = await carryoverLeagueTeamsFromPreviousSeason(Number(selectedLeagueId), prevSeason.id, targetSeasonId);
      setImportSummary(`Successfully carried over ${res.totalCarriedOver} team registrations from ${prevSeason.name} into ${selectedSeason.name}!`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to carry over teams.");
    }
  };

  const handleCreateNodeInline = async () => {
    if (!newNodeName.trim() || !selectedLeagueId) return;
    setIsCreatingNode(true);
    try {
      const targetLeague = leaguesList.find((l) => l.id === Number(selectedLeagueId));
      const created = await createInlineLeagueNode(
        Number(selectedLeagueId),
        newNodeName,
        targetSeasonId,
        newNodeParentId ? Number(newNodeParentId) : null
      );

      const updatedNodes = [...nodesList];
      const itemsToProcess =
        created.allNodes && created.allNodes.length > 0 ? created.allNodes : [created];

      for (const item of itemsToProcess) {
        const parentEntry = updatedNodes.find(
          (n) =>
            (n.leagueNodeId && n.leagueNodeId === item.parentId) ||
            n.id === item.parentId
        );
        const displayName = parentEntry
          ? `${parentEntry.name} > ${item.name}`
          : `${targetLeague?.name || "League"} > ${item.name}`;

        const formatted = {
          id: item.id,
          leagueNodeId: item.leagueNodeId,
          parentId: item.parentId,
          leagueId: Number(selectedLeagueId),
          name: displayName,
          nodeName: item.name,
          level: item.level,
        };

        const existingIdx = updatedNodes.findIndex(
          (n) =>
            n.id === formatted.id ||
            (n.leagueNodeId && n.leagueNodeId === formatted.leagueNodeId)
        );
        if (existingIdx >= 0) {
          updatedNodes[existingIdx] = formatted;
        } else {
          updatedNodes.push(formatted);
        }
      }

      setNodesList(updatedNodes);
      setLeagueNodeId(created.id);
      setNewNodeParentId(created.leagueNodeId || created.id);
      setIsNodeModalOpen(false);
      setNewNodeName("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to create division node");
    } finally {
      setIsCreatingNode(false);
    }
  };

  // --- HEADER-BASED COLUMN MAPPING STATES FOR PLAYERS & PARENTS ---
  const [rosterMapping, setRosterMapping] = useState<{
    firstName: number;
    lastName: number;
    gender: number;
    birthDate: number;
    jerseyNumber: number;
    position: number;
    grade: number;
    email: number;
    phone: number;
    status: number;
    clubName: number;
    teamName: number;
    // Parent 1 Fields
    parent1FirstName: number;
    parent1LastName: number;
    parent1Email: number;
    parent1Phone: number;
    // Parent 2 Fields
    parent2FirstName: number;
    parent2LastName: number;
    parent2Email: number;
    parent2Phone: number;
  }>({
    firstName: -1,
    lastName: -1,
    gender: -1,
    birthDate: -1,
    jerseyNumber: -1,
    position: -1,
    grade: -1,
    email: -1,
    phone: -1,
    status: -1,
    clubName: -1,
    teamName: -1,
    parent1FirstName: -1,
    parent1LastName: -1,
    parent1Email: -1,
    parent1Phone: -1,
    parent2FirstName: -1,
    parent2LastName: -1,
    parent2Email: -1,
    parent2Phone: -1,
  });

  const [teamsMapping, setTeamsMapping] = useState<{
    clubName: number;
    teamName: number;
    gender: number;
    city: number;
    state: number;
  }>({
    clubName: -1,
    teamName: -1,
    gender: -1,
    city: -1,
    state: -1,
  });

  const [scheduleMapping, setScheduleMapping] = useState<{
    startDate: number;
    startTime: number;
    homeClub: number;
    homeTeam: number;
    awayClub: number;
    awayTeam: number;
    gender: number;
    location: number;
    sublocation: number;
    gameType: number;
    divisionName: number;
    homeScore: number;
    awayScore: number;
    status: number;
    gameNumber: number;
  }>({
    startDate: -1,
    startTime: -1,
    homeClub: -1,
    homeTeam: -1,
    awayClub: -1,
    awayTeam: -1,
    gender: -1,
    location: -1,
    sublocation: -1,
    gameType: -1,
    divisionName: -1,
    homeScore: -1,
    awayScore: -1,
    status: -1,
    gameNumber: -1,
  });

  // Parsed records state
  const [parsedRoster, setParsedRoster] = useState<RosterImportRecord[]>([]);
  const [parsedTeams, setParsedTeams] = useState<TeamImportRecord[]>([]);
  const [parsedSchedule, setParsedSchedule] = useState<ScheduleImportRecord[]>([]);

  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Selected Objects
  const selectedSeason = seasons.find((s) => s.id === targetSeasonId) || seasons[0];
  const selectedLeague = leaguesList.find((l) => l.id === Number(selectedLeagueId));
  const availableTeamSeasons = teamSeasons.filter((ts) => ts.seasonId === targetSeasonId);
  const selectedTargetTeam = teamSeasons.find((ts) => ts.id === Number(targetRosterTeamSeasonId));

  // --- HEADER-BASED SMART AUTO-MAPPER FOR PLAYERS, TEAMS & SCHEDULES ---
  useEffect(() => {
    if (!rawText.trim()) {
      setCsvHeaders([]);
      setParsedRoster([]);
      setParsedTeams([]);
      setParsedSchedule([]);
      return;
    }

    const lines = rawText.trim().split(/\r?\n/);
    if (lines.length === 0) return;

    const firstLineParts = parseCSVLine(lines[0]);
    setCsvHeaders(firstLineParts);

    if (hasHeaderRow) {
      if (importMode === "roster") {
        const autoMap = detectRosterHeaderMapping(firstLineParts);
        setRosterMapping(autoMap);
      } else if (importMode === "teams") {
        const autoMap = detectTeamsHeaderMapping(firstLineParts);
        setTeamsMapping(autoMap);
      } else if (importMode === "schedule") {
        const autoMap = detectScheduleHeaderMapping(firstLineParts);
        setScheduleMapping(autoMap);
      }
    }
  }, [rawText, hasHeaderRow, importMode]);

  // Re-parse when target team or mapping changes dynamically
  useEffect(() => {
    if (rawText.trim()) {
      if (importMode === "roster") {
        parseRosterText(rawText, rosterMapping);
      } else if (importMode === "teams") {
        parseTeamsText(rawText, teamsMapping);
      } else if (importMode === "schedule") {
        parseScheduleText(rawText, scheduleMapping);
      }
    }
  }, [
    targetRosterTeamSeasonId,
    rosterMapping,
    teamsMapping,
    scheduleMapping,
    importMode,
    rawText,
    hasHeaderRow,
    defaultScheduleGameType,
    selectedLeagueId,
    leagueNodeId,
  ]);

  // Handle Native CSV File Upload (.csv, .tsv, .txt)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setErrorMsg(null);
    setImportSummary(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = (event.target?.result as string) || "";
      setRawText(text);

      setTimeout(() => {
        if (importMode === "roster") parseRosterText(text, rosterMapping);
        else if (importMode === "teams") parseTeamsText(text, teamsMapping);
        else if (importMode === "schedule") parseScheduleText(text, scheduleMapping);
      }, 50);
    };
    reader.readAsText(file);
  };

  // --- PARSE ROSTER PLAYERS & PARENTS ---
  const parseRosterText = (text: string, currentMapping = rosterMapping) => {
    setErrorMsg(null);
    setImportSummary(null);

    const lines = text.trim().split(/\r?\n/);
    if (lines.length === 0) return;

    const activeMapping = { ...currentMapping };
    const records: RosterImportRecord[] = [];
    const isSpecificTeamSelected = Boolean(targetRosterTeamSeasonId);
    const startIndex = hasHeaderRow ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const parts = parseCSVLine(line);

      let firstName = activeMapping.firstName >= 0 ? parts[activeMapping.firstName] || "" : "";
      let lastName = activeMapping.lastName >= 0 ? parts[activeMapping.lastName] || "" : "";

      if (!lastName && firstName.includes(" ")) {
        const nameParts = firstName.trim().split(/\s+/);
        firstName = nameParts[0];
        lastName = nameParts.slice(1).join(" ");
      }

      const rawGender = activeMapping.gender >= 0 ? parts[activeMapping.gender] : undefined;
      const birthDate = activeMapping.birthDate >= 0 ? parts[activeMapping.birthDate] || undefined : undefined;
      const email = activeMapping.email >= 0 ? parts[activeMapping.email] || undefined : undefined;
      const phone = activeMapping.phone >= 0 ? parts[activeMapping.phone] || undefined : undefined;
      const jNum = activeMapping.jerseyNumber >= 0 ? parts[activeMapping.jerseyNumber] : undefined;
      const jerseyNumber = jNum && !isNaN(Number(jNum)) ? Number(jNum) : undefined;
      const position = activeMapping.position >= 0 ? parts[activeMapping.position] || undefined : undefined;
      const rawGrade = activeMapping.grade >= 0 ? parts[activeMapping.grade] || undefined : undefined;
      const grade = cleanGrade(rawGrade);
      const status = activeMapping.status >= 0 ? parts[activeMapping.status] || "rostered" : "rostered";

      // Parent 1 Fields
      const p1First = activeMapping.parent1FirstName >= 0 ? parts[activeMapping.parent1FirstName] : undefined;
      const p1Last = activeMapping.parent1LastName >= 0 ? parts[activeMapping.parent1LastName] : undefined;
      const p1Email = activeMapping.parent1Email >= 0 ? parts[activeMapping.parent1Email] : undefined;
      const p1Phone = activeMapping.parent1Phone >= 0 ? parts[activeMapping.parent1Phone] : undefined;

      const parent1: ParentImportRecord | undefined =
        p1First || p1Last || p1Email || p1Phone
          ? { firstName: p1First, lastName: p1Last, email: p1Email, phone: p1Phone }
          : undefined;

      // Parent 2 Fields
      const p2First = activeMapping.parent2FirstName >= 0 ? parts[activeMapping.parent2FirstName] : undefined;
      const p2Last = activeMapping.parent2LastName >= 0 ? parts[activeMapping.parent2LastName] : undefined;
      const p2Email = activeMapping.parent2Email >= 0 ? parts[activeMapping.parent2Email] : undefined;
      const p2Phone = activeMapping.parent2Phone >= 0 ? parts[activeMapping.parent2Phone] : undefined;

      const parent2: ParentImportRecord | undefined =
        p2First || p2Last || p2Email || p2Phone
          ? { firstName: p2First, lastName: p2Last, email: p2Email, phone: p2Phone }
          : undefined;

      const clubName = isSpecificTeamSelected
        ? selectedTargetTeam?.clubName
        : activeMapping.clubName >= 0
        ? parts[activeMapping.clubName] || undefined
        : undefined;

      const teamName = isSpecificTeamSelected
        ? selectedTargetTeam?.teamName
        : activeMapping.teamName >= 0
        ? parts[activeMapping.teamName] || undefined
        : undefined;

      if (!firstName || !lastName) continue;

      if (!isSpecificTeamSelected && (!clubName || !teamName)) {
        continue;
      }

      records.push({
        firstName,
        lastName,
        gender: rawGender ? normalizeGenderDisplay(rawGender) : undefined,
        birthDate,
        email,
        phone,
        jerseyNumber,
        position,
        grade,
        status,
        targetTeamSeasonId: isSpecificTeamSelected ? Number(targetRosterTeamSeasonId) : undefined,
        clubName,
        teamName,
        parent1,
        parent2,
      });
    }

    if (records.length === 0) {
      if (activeMapping.gender < 0) {
        setErrorMsg("Gender column is required for player import. Please map the Gender column in the matrix below.");
      } else if (!isSpecificTeamSelected && (activeMapping.clubName < 0 || activeMapping.teamName < 0)) {
        setErrorMsg(
          "No Target Team selected in the top dropdown AND Club/Team columns are not mapped. Please select a Target Team at the top OR map Club Name and Team Name columns."
        );
      } else {
        setErrorMsg("No valid player records found. Please check your First Name, Last Name, and Gender column mappings.");
      }
    } else {
      setParsedRoster(records);
    }
  };

  // --- PARSE TEAMS & CLUBS ---
  const parseTeamsText = (text: string, currentMapping = teamsMapping) => {
    setErrorMsg(null);
    setImportSummary(null);

    const lines = text.trim().split(/\r?\n/);
    const activeMapping = { ...currentMapping };
    const records: TeamImportRecord[] = [];
    const startIndex = hasHeaderRow ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const parts = parseCSVLine(line);

      const clubName = activeMapping.clubName >= 0 ? parts[activeMapping.clubName] || "" : "";
      const teamName = activeMapping.teamName >= 0 ? parts[activeMapping.teamName] || "" : "";
      const gender = activeMapping.gender >= 0 ? normalizeGenderInput(parts[activeMapping.gender]) : "MIXED";
      const city = activeMapping.city >= 0 ? parts[activeMapping.city] || "" : "";
      const state = activeMapping.state >= 0 ? parts[activeMapping.state] || "" : "";

      if (!clubName || !teamName) continue;
      records.push({ clubName, teamName, gender, city, state });
    }

    if (records.length === 0) {
      setErrorMsg("No valid team records found. Please check your CSV column mapping.");
    } else {
      setParsedTeams(records);
    }
  };

  // --- PARSE MATCH SCHEDULES ---
  const parseScheduleText = (text: string, currentMapping = scheduleMapping) => {
    setErrorMsg(null);
    setImportSummary(null);

    const lines = text.trim().split(/\r?\n/);
    if (lines.length === 0) return;

    const activeMapping = { ...currentMapping };

    const records: ScheduleImportRecord[] = [];
    const startIndex = hasHeaderRow ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const parts = parseCSVLine(line);

      const rawStartDate = activeMapping.startDate >= 0 ? parts[activeMapping.startDate] || "" : "";
      const startTime = activeMapping.startTime >= 0 ? parts[activeMapping.startTime] || undefined : undefined;
      
      let startDate = rawStartDate.trim();
      if (startDate) {
        try {
          const { startDate: parsedDate } = parseGameDatesAndTimesUTC(startDate, startTime);
          startDate = parsedDate.toISOString().slice(0, 10);
        } catch {
          // fallback to raw string if parsing fails
        }
      }
      
      const rawHomeClub = activeMapping.homeClub >= 0 ? parts[activeMapping.homeClub] || "" : "";
      const rawHomeTeam = activeMapping.homeTeam >= 0 ? parts[activeMapping.homeTeam] || "" : "";
      const discernedHome = discernClubAndTeam(rawHomeTeam, rawHomeClub);

      const isHomeTbd = isTbdOrSeedTeam(rawHomeTeam) || isTbdOrSeedTeam(discernedHome.teamName);
      let homeClubName = isHomeTbd ? "TBD" : discernedHome.clubName;
      let homeTeamName = isHomeTbd ? "TBD" : discernedHome.teamName;
      const rawHomePlaceholder = isHomeTbd ? rawHomeTeam || discernedHome.teamName || "TBD" : undefined;

      const rawAwayClub = activeMapping.awayClub >= 0 ? parts[activeMapping.awayClub] || "" : "";
      const rawAwayTeam = activeMapping.awayTeam >= 0 ? parts[activeMapping.awayTeam] || rawHomeTeam : rawHomeTeam;
      const discernedAway = discernClubAndTeam(rawAwayTeam, rawAwayClub);

      const isAwayTbd = isTbdOrSeedTeam(rawAwayTeam) || isTbdOrSeedTeam(discernedAway.teamName);
      let awayClubName = isAwayTbd ? "TBD" : discernedAway.clubName;
      let awayTeamName = isAwayTbd ? "TBD" : discernedAway.teamName;
      const rawAwayPlaceholder = isAwayTbd ? rawAwayTeam || discernedAway.teamName || "TBD" : undefined;

      const rawLoc = activeMapping.location >= 0 ? parts[activeMapping.location] || undefined : undefined;
      const rawSub = activeMapping.sublocation >= 0 ? parts[activeMapping.sublocation] || undefined : undefined;
      const discernedLoc = discernVenueAndField(rawLoc, rawSub);

      const rawType = activeMapping.gameType >= 0 ? parts[activeMapping.gameType] : undefined;
      const divisionName = activeMapping.divisionName >= 0 ? parts[activeMapping.divisionName] || undefined : undefined;

      // Determine gender with fallback deduction from division or team names
      let gender: "MALE" | "FEMALE" | "MIXED" = "MIXED";
      if (activeMapping.gender >= 0 && parts[activeMapping.gender]) {
        gender = normalizeGenderInput(parts[activeMapping.gender]);
      } else if (divisionName) {
        const divClean = divisionName.trim().toUpperCase();
        if (divClean.startsWith("GU") || divClean.startsWith("G-") || divClean.startsWith("G ") || divClean.includes("GIRL")) {
          gender = "FEMALE";
        } else if (divClean.startsWith("BU") || divClean.startsWith("B-") || divClean.startsWith("B ") || divClean.includes("BOY")) {
          gender = "MALE";
        }
      }
      if (gender === "MIXED") {
        const combinedNames = `${rawHomeTeam} ${rawAwayTeam}`.toUpperCase();
        if (combinedNames.includes(" G20") || combinedNames.includes(" GU") || combinedNames.includes("GIRL")) {
          gender = "FEMALE";
        } else if (combinedNames.includes(" B20") || combinedNames.includes(" BU") || combinedNames.includes("BOY")) {
          gender = "MALE";
        }
      }

      // Parse score and status
      const rawHomeScore = activeMapping.homeScore >= 0 ? parts[activeMapping.homeScore] : undefined;
      const rawAwayScore = activeMapping.awayScore >= 0 ? parts[activeMapping.awayScore] : undefined;
      const rawStatus = activeMapping.status >= 0 ? parts[activeMapping.status] : undefined;
      const rawGameNumber = activeMapping.gameNumber >= 0 ? parts[activeMapping.gameNumber] : undefined;

      let homeScore: number | string | null = null;
      if (rawHomeScore !== undefined && rawHomeScore.trim() !== "") {
        const parsed = Number(rawHomeScore.trim());
        if (!isNaN(parsed)) homeScore = parsed;
      }

      let awayScore: number | string | null = null;
      if (rawAwayScore !== undefined && rawAwayScore.trim() !== "") {
        const parsed = Number(rawAwayScore.trim());
        if (!isNaN(parsed)) awayScore = parsed;
      }

      const status = rawStatus?.trim() || undefined;
      const gameNumber = rawGameNumber?.trim() || undefined;

      let gameType = rawType ? normalizeScheduleGameType(rawType, defaultScheduleGameType) : defaultScheduleGameType;

      // Auto-detect playoff/final game type ONLY if no explicit game type was provided in CSV
      if (!rawType && (isHomeTbd || isAwayTbd)) {
        const combinedText = `${rawHomeTeam || ""} ${rawAwayTeam || ""} ${divisionName || ""}`.toLowerCase();
        if (combinedText.includes("final") || combinedText.includes("championship")) {
          gameType = "final";
        } else if (combinedText.includes("semi") || combinedText.includes("semifinal")) {
          gameType = "semifinal";
        } else if (combinedText.includes("quarter") || combinedText.includes("quarterfinal")) {
          gameType = "quarterfinal";
        } else {
          gameType = "playoff";
        }
      }

      let notes: string | undefined = undefined;
      if (isHomeTbd || isAwayTbd) {
        const hLabel = rawHomePlaceholder || "TBD";
        const aLabel = rawAwayPlaceholder || "TBD";
        notes = `Playoff Matchup: ${hLabel} vs ${aLabel}`;
      }

      if (!startDate || (!homeTeamName && !isHomeTbd)) continue;

      records.push({
        startDate,
        startTime,
        homeClubName,
        homeTeamName,
        awayClubName,
        awayTeamName,
        gender,
        locationName: discernedLoc.venueName || undefined,
        sublocationName: discernedLoc.sublocationName || undefined,
        gameType,
        leagueId: selectedLeagueId ? Number(selectedLeagueId) : undefined,
        leagueNodeId: leagueNodeId ? Number(leagueNodeId) : undefined,
        divisionName,
        notes,
        isHomeTbd,
        isAwayTbd,
        rawHomePlaceholder,
        rawAwayPlaceholder,
        homeScore,
        awayScore,
        status,
        gameNumber,
      });
    }

    if (records.length === 0) {
      setErrorMsg("No valid schedule records found. Please check Date and Team column mappings.");
    } else {
      setParsedSchedule(records);
    }
  };

  // Execute Import Action
  const handleExecuteImport = () => {
    setErrorMsg(null);
    setImportSummary(null);

    startTransition(async () => {
      try {
        if (importMode === "roster") {
          const res = await batchImportRoster(
            targetSeasonId,
            parsedRoster,
            targetRosterTeamSeasonId ? Number(targetRosterTeamSeasonId) : undefined
          );
          setImportSummary(res.summary);
          setParsedRoster([]);
          setRawText("");
          setUploadedFileName(null);
        } else if (importMode === "teams") {
          const res = await batchImportTeams(targetSeasonId, parsedTeams);
          setImportSummary(res.summary);
          setParsedTeams([]);
          setRawText("");
          setUploadedFileName(null);
        } else {
          // Fetch existing DB clubs, locations & sublocations for verification wizard
          const { existingClubs, existingLocations, existingSublocations } = await getImportLocationsData();
          setDbClubs(existingClubs);
          setDbLocations(existingLocations);
          setDbSublocations(existingSublocations);

          const existingClubNames = new Set(existingClubs.map((c) => c.name.toLowerCase().trim()));
          const existingClubAbbrs = new Set(
            existingClubs.map((c) => (c.abbreviation || "").toLowerCase().trim()).filter(Boolean)
          );

          const existingTeamFull = new Set(
            teamSeasons.map((ts) => `${ts.clubName} ${ts.teamName}`.toLowerCase().trim())
          );
          const existingTeamSimple = new Set(
            teamSeasons.map((ts) => ts.teamName.toLowerCase().trim())
          );

          const missingTeams: { teamName: string; clubName: string }[] = [];
          const missingClubs: string[] = [];
          const missingLocs: string[] = [];
          const missingSublocs: (string | UnmatchedFieldItem)[] = [];

          const existingLocNames = new Set(existingLocations.map((l) => l.name.toLowerCase().trim()));
          const existingLocAbbrs = new Set(
            existingLocations.map((l) => (l.abbreviation || "").toLowerCase().trim()).filter(Boolean)
          );
          const existingSubCodes = new Set(
            existingSublocations.map((s) => (s.code || "").toLowerCase().trim()).filter(Boolean)
          );
          const existingSubNames = new Set(existingSublocations.map((s) => s.name.toLowerCase().trim()));

          parsedSchedule.forEach((rec) => {
            // Check Club Matching
            if (rec.homeClubName && rec.homeClubName.toLowerCase().trim() !== "tbd" && !isTbdOrSeedTeam(rec.homeClubName)) {
              const hcLower = rec.homeClubName.toLowerCase().trim();
              const isWny = hcLower.startsWith("wny");
              if (!existingClubNames.has(hcLower) && !existingClubAbbrs.has(hcLower) && !(isWny && existingClubAbbrs.has("wny"))) {
                if (!missingClubs.includes(rec.homeClubName.trim())) missingClubs.push(rec.homeClubName.trim());
              }
            }
            if (rec.awayClubName && rec.awayClubName.toLowerCase().trim() !== "tbd" && !isTbdOrSeedTeam(rec.awayClubName)) {
              const acLower = rec.awayClubName.toLowerCase().trim();
              const isWny = acLower.startsWith("wny");
              if (!existingClubNames.has(acLower) && !existingClubAbbrs.has(acLower) && !(isWny && existingClubAbbrs.has("wny"))) {
                if (!missingClubs.includes(rec.awayClubName.trim())) missingClubs.push(rec.awayClubName.trim());
              }
            }

            // Check Team Matching
            if (rec.homeTeamName && rec.homeTeamName.toLowerCase().trim() !== "tbd" && !isTbdOrSeedTeam(rec.homeTeamName) && !rec.isHomeTbd) {
              const hFull = `${rec.homeClubName} ${rec.homeTeamName}`.toLowerCase().trim();
              const hSimple = rec.homeTeamName.toLowerCase().trim();
              const hNormalized = normalizeTeamName(rec.homeTeamName).toLowerCase().trim();
              if (!existingTeamFull.has(hFull) && !existingTeamSimple.has(hSimple) && !existingTeamSimple.has(hNormalized)) {
                const tName = rec.homeTeamName.trim();
                const cName = rec.homeClubName ? rec.homeClubName.trim() : "";
                if (!missingTeams.some((t) => t.teamName === tName && t.clubName === cName)) {
                  missingTeams.push({ teamName: tName, clubName: cName });
                }
              }
            }

            if (rec.awayTeamName && rec.awayTeamName.toLowerCase().trim() !== "tbd" && !isTbdOrSeedTeam(rec.awayTeamName) && !rec.isAwayTbd) {
              const aFull = `${rec.awayClubName} ${rec.awayTeamName}`.toLowerCase().trim();
              const aSimple = rec.awayTeamName.toLowerCase().trim();
              const aNormalized = normalizeTeamName(rec.awayTeamName).toLowerCase().trim();
              if (!existingTeamFull.has(aFull) && !existingTeamSimple.has(aSimple) && !existingTeamSimple.has(aNormalized)) {
                const tName = rec.awayTeamName.trim();
                const cName = rec.awayClubName ? rec.awayClubName.trim() : "";
                if (!missingTeams.some((t) => t.teamName === tName && t.clubName === cName)) {
                  missingTeams.push({ teamName: tName, clubName: cName });
                }
              }
            }

            // Check location matching
            if (rec.locationName) {
              const locRaw = rec.locationName.trim();
              const locLower = locRaw.toLowerCase();
              const isMatched =
                existingLocNames.has(locLower) ||
                existingLocAbbrs.has(locLower) ||
                existingSubCodes.has(locLower);

              if (!isMatched && !missingLocs.includes(locRaw)) {
                missingLocs.push(locRaw);
              }
            }

            if (rec.sublocationName) {
              const subRaw = rec.sublocationName.trim();
              const subLower = subRaw.toLowerCase();
              const isSubMatched = existingSubCodes.has(subLower) || existingSubNames.has(subLower);
              if (!isSubMatched && !missingSublocs.includes(subRaw)) {
                missingSublocs.push(subRaw);
              }
            }
          });

          if (missingClubs.length > 0 || missingTeams.length > 0 || missingLocs.length > 0 || missingSublocs.length > 0) {
            setUnmatchedTeams(missingTeams);
            setUnmatchedClubs(missingClubs);
            setUnmatchedLocations(missingLocs);
            setUnmatchedFields(missingSublocs);
            setIsWizardOpen(true);
            return;
          }

          const res = await batchImportSchedule(targetSeasonId, parsedSchedule);
          setImportSummary(res.summary);
          setParsedSchedule([]);
          setRawText("");
          setUploadedFileName(null);
        }
      } catch (err: any) {
        setErrorMsg(err?.message || "Batch import failed.");
      }
    });
  };

  // Dynamic CSV Header Dropdown Options reading exact CSV Header Names!
  const columnSelectOptions = [
    { value: "-1", label: "— Skip Field (Not in CSV) —" },
    ...csvHeaders.map((header, idx) => ({
      value: String(idx),
      label: header ? `"${header}" (Col ${idx + 1})` : `Column ${idx + 1}`,
    })),
  ];

  return (
    <div className="space-y-8">
      {/* 1. TOP HEADER & TARGET SCOPE CARD */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-800/80 p-6 md:p-8 backdrop-blur-md shadow-xl space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
              <FileSpreadsheet className="h-8 w-8 text-indigo-400" />
              Batch Data Importer
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Import player rosters, parents (`player_relationships`), teams/clubs, and match schedules via CSV file or copy-paste text.
            </p>
          </div>

          {/* Import Mode Selector Tabs */}
          <div className="flex bg-slate-950/90 p-1.5 rounded-xl border border-slate-700/80">
            <button
              onClick={() => {
                setImportMode("roster");
                setErrorMsg(null);
                setImportSummary(null);
              }}
              className={`px-4 py-2 rounded-lg font-bold text-xs flex items-center gap-2 transition-all ${
                importMode === "roster"
                  ? "bg-indigo-600 text-white shadow-md"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Players & Parents
            </button>
            <button
              onClick={() => {
                setImportMode("teams");
                setErrorMsg(null);
                setImportSummary(null);
              }}
              className={`px-4 py-2 rounded-lg font-bold text-xs flex items-center gap-2 transition-all ${
                importMode === "teams"
                  ? "bg-indigo-600 text-white shadow-md"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Users className="h-4 w-4" />
              Teams & Clubs
            </button>
            <button
              onClick={() => {
                setImportMode("schedule");
                setErrorMsg(null);
                setImportSummary(null);
              }}
              className={`px-4 py-2 rounded-lg font-bold text-xs flex items-center gap-2 transition-all ${
                importMode === "schedule"
                  ? "bg-indigo-600 text-white shadow-md"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Calendar className="h-4 w-4" />
              Schedules
            </button>
          </div>
        </div>

        {/* TARGET SEASON, LEAGUE/TOURNAMENT & DIVISION SELECTION GRID */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-700/60">
          {/* Target Season */}
          <div className="bg-slate-950/80 p-4 rounded-xl border border-indigo-500/30 space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-indigo-400" />
              Target Season *
            </label>
            <Select
              value={targetSeasonId}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                setTargetSeasonId(Number(e.target.value));
                setTargetRosterTeamSeasonId("");
              }}
              options={seasons.map((s) => ({
                value: String(s.id),
                label: s.name,
              }))}
            />
            <p className="text-[11px] text-slate-400">
              All imports scope to <strong className="text-white">{selectedSeason?.name}</strong>
            </p>
          </div>

          {/* SCHEDULE MODE: LEAGUE / TOURNAMENT PROMPT */}
          {importMode === "schedule" && (
            <div className="bg-slate-950/80 p-4 rounded-xl border border-indigo-500/30 space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  Target League / Tournament *
                </span>
                <button
                  type="button"
                  onClick={() => setIsLeagueModalOpen(true)}
                  className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold underline flex items-center gap-1"
                >
                  + Create New
                </button>
              </label>
              <Select
                value={selectedLeagueId}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                  setSelectedLeagueId(e.target.value ? Number(e.target.value) : "");
                  setLeagueNodeId("");
                  setNewNodeParentId("");
                }}
                options={leaguesList.map((l) => ({
                  value: String(l.id),
                  label: `${l.name} ${l.isTournament ? "🎪 (Tournament)" : "🏆 (League)"}`,
                }))}
                placeholder="Select League or Tournament..."
                showPlaceholder={true}
              />
              <p className="text-[11px] text-slate-400 flex items-center justify-between">
                {selectedLeague ? (
                  <span>Selected <strong className="text-emerald-300">{selectedLeague.name}</strong></span>
                ) : (
                  <span>Choose or create the tournament/league before uploading schedule</span>
                )}
                {selectedLeagueId && seasons.length > 1 && (
                  <button
                    type="button"
                    onClick={handleCarryoverTeams}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-bold underline ml-2"
                  >
                    🔄 Copy Prev Season Teams
                  </button>
                )}
              </p>
            </div>
          )}

          {/* SCHEDULE MODE: LEAGUE NODE / DIVISION PROMPT */}
          {importMode === "schedule" && (
            <div className="bg-slate-950/80 p-4 rounded-xl border border-indigo-500/30 space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-indigo-400" />
                  Target Division / Node (Optional)
                </span>
                {selectedLeagueId && (
                  <button
                    type="button"
                    onClick={() => {
                      if (leagueNodeId) {
                        const sel = nodesList.find((n) => n.id === Number(leagueNodeId));
                        if (sel?.leagueNodeId) {
                          setNewNodeParentId(sel.leagueNodeId);
                        } else {
                          setNewNodeParentId(Number(leagueNodeId));
                        }
                      } else {
                        const leagueNodesForLeague = nodesList.filter(
                          (n) => n.leagueId === Number(selectedLeagueId)
                        );
                        const rootNode = leagueNodesForLeague.find(
                          (n) => n.level === 0 || n.parentId === null
                        );
                        if (rootNode) {
                          setNewNodeParentId(rootNode.leagueNodeId || rootNode.id);
                        } else {
                          setNewNodeParentId("");
                        }
                      }
                      setIsNodeModalOpen(true);
                    }}
                    className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold underline flex items-center gap-1"
                  >
                    + Create Node
                  </button>
                )}
              </label>
              <Select
                value={leagueNodeId}
                disabled={!selectedLeagueId}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setLeagueNodeId(e.target.value ? Number(e.target.value) : "")
                }
                options={nodesList
                  .filter((n) => !selectedLeagueId || !n.leagueId || n.leagueId === Number(selectedLeagueId))
                  .map((n) => ({
                    value: String(n.id),
                    label: n.name,
                  }))}
                placeholder={selectedLeagueId ? "-- Auto-Deduce Hierarchy from CSV (or Select Specific Node) --" : "Select League First..."}
                showPlaceholder={true}
              />
              <p className="text-[11px] text-slate-400">
                {leagueNodeId ? (
                  <span>Selected explicit division node for import.</span>
                ) : (
                  <span>Left blank: Importer will auto-deduce <strong>Gender $\rightarrow$ Age Group $\rightarrow$ Division</strong> node tree for each row.</span>
                )}
              </p>
            </div>
          )}

          {/* Target Team Selection (For Players / Roster Mode) */}
          {importMode === "roster" && (
            <div className="bg-slate-950/80 p-4 rounded-xl border border-indigo-500/30 space-y-1.5 col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-indigo-400" />
                  Target Team for Roster Import
                </span>
                {targetRosterTeamSeasonId ? (
                  <span className="text-[10px] text-emerald-400 font-semibold px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                    Target Team Set ✓
                  </span>
                ) : (
                  <span className="text-[10px] text-amber-400 font-semibold px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30">
                    Read Club/Team from CSV
                  </span>
                )}
              </label>
              <Select
                value={targetRosterTeamSeasonId}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setTargetRosterTeamSeasonId(e.target.value ? Number(e.target.value) : "")
                }
                options={availableTeamSeasons.map((ts) => ({
                  value: String(ts.id),
                  label: `${ts.clubName} — ${ts.teamName}`,
                }))}
                placeholder="Select Target Team (Or Read Club & Team Name from CSV)"
                showPlaceholder={true}
              />
              <p className="text-[11px] text-slate-400">
                {targetRosterTeamSeasonId ? (
                  <span>
                    Rostering players directly to <strong className="text-emerald-300">{selectedTargetTeam?.label}</strong>. Club/Team columns are not needed!
                  </span>
                ) : (
                  <span>
                    No team selected. Each CSV row MUST include <strong className="text-amber-300">Club Name</strong> and <strong className="text-amber-300">Team Name</strong> columns.
                  </span>
                )}
              </p>
            </div>
          )}

          {importMode === "teams" && (
            <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-700/60 flex items-center">
              <p className="text-xs text-slate-400">
                Importing Clubs & Teams into target season.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2. HEADER MAPPING MATRIX (Displays when CSV Headers exist) */}
      {csvHeaders.length > 0 && (
        <div className="rounded-xl border border-indigo-500/40 bg-slate-900/90 p-5 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-700/80 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sliders className="h-4 w-4 text-indigo-400" />
                CSV Header Mapping Matrix ({csvHeaders.length} Columns Detected)
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Match target fields to the actual header names read from your CSV file.
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-700">
              <input
                type="checkbox"
                checked={hasHeaderRow}
                onChange={(e) => setHasHeaderRow(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
              />
              <span>Row 1 is Header Name</span>
            </label>
          </div>

          {/* PLAYERS & PARENTS MAPPING SECTIONS */}
          {importMode === "roster" && (
            <div className="space-y-5">
              {/* SECTION A: PLAYER FIELDS */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300 mb-2.5 flex items-center gap-1.5">
                  <UserPlus className="h-3.5 w-3.5 text-indigo-400" />
                  Player Information Fields
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-red-300 mb-1">
                      Player First Name *
                    </label>
                    <Select
                      value={String(rosterMapping.firstName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, firstName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-red-300 mb-1">
                      Player Last Name *
                    </label>
                    <Select
                      value={String(rosterMapping.lastName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, lastName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-red-300 mb-1">
                      Gender * [Required]
                    </label>
                    <Select
                      value={String(rosterMapping.gender)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, gender: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Jersey # (`number`)
                    </label>
                    <Select
                      value={String(rosterMapping.jerseyNumber)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, jerseyNumber: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Position (Optional)
                    </label>
                    <Select
                      value={String(rosterMapping.position)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, position: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Grade (Optional)
                    </label>
                    <Select
                      value={String(rosterMapping.grade)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, grade: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Birth Date (Optional)
                    </label>
                    <Select
                      value={String(rosterMapping.birthDate)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, birthDate: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Player Email (Optional)
                    </label>
                    <Select
                      value={String(rosterMapping.email)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, email: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>
                </div>
              </div>

              {/* SECTION B: PARENT 1 & PARENT 2 OPTIONAL FIELDS */}
              <div className="border-t border-slate-700/80 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2.5 flex items-center gap-1.5">
                  <HeartHandshake className="h-3.5 w-3.5 text-amber-400" />
                  Parent & Guardian Optional Fields (`player_relationships`)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  {/* Parent 1 */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 1 First Name
                    </label>
                    <Select
                      value={String(rosterMapping.parent1FirstName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent1FirstName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 1 Last Name
                    </label>
                    <Select
                      value={String(rosterMapping.parent1LastName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent1LastName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 1 Email
                    </label>
                    <Select
                      value={String(rosterMapping.parent1Email)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent1Email: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 1 Mobile Phone
                    </label>
                    <Select
                      value={String(rosterMapping.parent1Phone)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent1Phone: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  {/* Parent 2 */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 2 First Name
                    </label>
                    <Select
                      value={String(rosterMapping.parent2FirstName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent2FirstName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 2 Last Name
                    </label>
                    <Select
                      value={String(rosterMapping.parent2LastName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent2LastName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 2 Email
                    </label>
                    <Select
                      value={String(rosterMapping.parent2Email)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent2Email: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Parent 2 Mobile Phone
                    </label>
                    <Select
                      value={String(rosterMapping.parent2Phone)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, parent2Phone: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>
                </div>
              </div>

              {/* ONLY SHOW Club/Team mapping fields IF Target Team is NOT selected */}
              {!targetRosterTeamSeasonId ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-t border-slate-700/80 pt-4">
                  <div>
                    <label className="block text-[11px] font-bold text-amber-300 mb-1">
                      Club Name * (Required if no Target Team)
                    </label>
                    <Select
                      value={String(rosterMapping.clubName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, clubName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-300 mb-1">
                      Team Name * (Required if no Target Team)
                    </label>
                    <Select
                      value={String(rosterMapping.teamName)}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setRosterMapping((prev) => ({ ...prev, teamName: Number(e.target.value) }))
                      }
                      options={columnSelectOptions}
                    />
                  </div>
                </div>
              ) : (
                <div className="bg-emerald-500/10 border border-emerald-500/30 p-3 rounded-xl text-[11px] text-emerald-300 flex items-center gap-2 font-medium">
                  <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Target Team is set to <strong>{selectedTargetTeam?.label}</strong>. Club Name and Team Name columns are automatically skipped and assigned.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* TEAMS MODE TARGET FIELDS */}
          {importMode === "teams" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-red-300 mb-1">Club Name *</label>
                <Select
                  value={String(teamsMapping.clubName)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setTeamsMapping((prev) => ({ ...prev, clubName: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-red-300 mb-1">Team Name *</label>
                <Select
                  value={String(teamsMapping.teamName)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setTeamsMapping((prev) => ({ ...prev, teamName: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">Gender</label>
                <Select
                  value={String(teamsMapping.gender)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setTeamsMapping((prev) => ({ ...prev, gender: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">City</label>
                <Select
                  value={String(teamsMapping.city)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setTeamsMapping((prev) => ({ ...prev, city: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>
            </div>
          )}

          {/* SCHEDULE MODE TARGET FIELDS */}
          {importMode === "schedule" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-200 mb-1 flex items-center justify-between">
                  <span>Match Date *</span>
                  {scheduleMapping.startDate >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-400 font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30">
                      Action Needed ⚠️
                    </span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.startDate)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, startDate: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Match Time (Optional)</span>
                  {scheduleMapping.startTime >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.startTime)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, startTime: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-200 mb-1 flex items-center justify-between">
                  <span>Home Team *</span>
                  {scheduleMapping.homeTeam >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-400 font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30">
                      Action Needed ⚠️
                    </span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.homeTeam)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, homeTeam: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-200 mb-1 flex items-center justify-between">
                  <span>Away Team *</span>
                  {scheduleMapping.awayTeam >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-400 font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30">
                      Action Needed ⚠️
                    </span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.awayTeam)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, awayTeam: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Venue / Location</span>
                  {scheduleMapping.location >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.location)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, location: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Field / Sublocation</span>
                  {scheduleMapping.sublocation >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.sublocation)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, sublocation: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Game Type / Round</span>
                  {scheduleMapping.gameType >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.gameType)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, gameType: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Division / Group Name</span>
                  {scheduleMapping.divisionName >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.divisionName)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, divisionName: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Home Club (Optional)</span>
                  {scheduleMapping.homeClub >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.homeClub)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, homeClub: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Away Club (Optional)</span>
                  {scheduleMapping.awayClub >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.awayClub)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, awayClub: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Home Score (Optional)</span>
                  {scheduleMapping.homeScore >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.homeScore)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, homeScore: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Away Score (Optional)</span>
                  {scheduleMapping.awayScore >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.awayScore)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, awayScore: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Match Status (Optional)</span>
                  {scheduleMapping.status >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.status)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, status: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Game / Match # (Optional)</span>
                  {scheduleMapping.gameNumber >= 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                      Mapped ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  )}
                </label>
                <Select
                  value={String(scheduleMapping.gameNumber)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setScheduleMapping((prev) => ({ ...prev, gameNumber: Number(e.target.value) }))
                  }
                  options={columnSelectOptions}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. CSV INPUT & PREVIEW GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left Column: FILE UPLOAD & TEXTAREA */}
        <div className="space-y-5">
          {/* FILE UPLOAD DROPZONE */}
          <div className="rounded-xl border border-indigo-500/30 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Upload className="h-4 w-4 text-indigo-400" />
                Upload CSV / TSV File 📁
              </h3>
              {uploadedFileName && (
                <span className="text-xs text-emerald-400 font-medium flex items-center gap-1">
                  <Paperclip className="h-3.5 w-3.5" />
                  {uploadedFileName}
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-700 hover:border-indigo-500 bg-slate-950/60 hover:bg-slate-900/60 rounded-xl p-6 text-center cursor-pointer transition-all space-y-2 group"
            >
              <FileText className="mx-auto h-8 w-8 text-slate-500 group-hover:text-indigo-400 transition-colors" />
              <p className="text-xs font-bold text-slate-200">
                Click to choose `.csv` file or drag & drop
              </p>
              <p className="text-[11px] text-slate-400">
                Supports standard comma or tab-separated exports from Excel / Google Sheets
              </p>
            </div>
          </div>

          {/* SCHEDULE GAME TYPE & TIMEZONE PROMPTS */}
          {importMode === "schedule" && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1">
                    <Trophy className="h-3.5 w-3.5 text-amber-400" />
                    Game Play Type Prompt *
                  </label>
                  <Select
                    value={defaultScheduleGameType}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                      setDefaultScheduleGameType(e.target.value as any)
                    }
                    options={[
                      { value: "league", label: "League Play 🏆" },
                      { value: "tournament", label: "Tournament Play 🎪" },
                      { value: "friendly", label: "Friendly Match 🤝" },
                      { value: "playoff", label: "Playoff Match 🥇" },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1">
                    <Settings2 className="h-3.5 w-3.5 text-indigo-400" />
                    Default Game Time Zone *
                  </label>
                  <Select
                    value={defaultTimezone}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                      setDefaultTimezone(e.target.value)
                    }
                    options={[
                      { value: "America/New_York", label: "Eastern Time (America/New_York)" },
                      { value: "America/Chicago", label: "Central Time (America/Chicago)" },
                      { value: "America/Denver", label: "Mountain Time (America/Denver)" },
                      { value: "America/Los_Angeles", label: "Pacific Time (America/Los_Angeles)" },
                    ]}
                  />
                </div>
              </div>

              {leagueNodes.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    League / Division Node (Optional)
                  </label>
                  <Select
                    value={leagueNodeId}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                      setLeagueNodeId(e.target.value ? Number(e.target.value) : "")
                    }
                    options={leagueNodes.map((n) => ({
                      value: String(n.id),
                      label: n.name,
                    }))}
                    placeholder="Choose division node..."
                    showPlaceholder={true}
                  />
                </div>
              )}
            </div>
          )}

          {/* RAW TEXTAREA FALLBACK */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">
                Or Paste Raw CSV Data Below
              </label>
              <span className="text-xs text-slate-400">Commas or Tabs</span>
            </div>

            <textarea
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                importMode === "roster"
                  ? targetRosterTeamSeasonId
                    ? "id,team,season_id,season,division,player_first_name,player_last_name,gender,birth_date,grade,age_group,position,number,Foot,parent1_email,parent1_first_name,parent1_last_name,parent1_mobile_number\n1,TSC,1,2026,U15,John,Smith,Boys,2010-05-12,9th,U15,Midfielder,10,Right,john.sr@example.com,John,Smith,555-0192"
                    : "player_first_name,player_last_name,gender,number,position,grade,parent1_first_name,parent1_last_name,parent1_email"
                  : importMode === "teams"
                  ? "Dallas Texans, Texans 08 Boys, boys, Dallas, TX\nSolar SC, Solar 09 Girls, girls, Frisco, TX"
                  : "2026-09-15, 10:00 AM, Dallas Texans, Texans 08 Boys, Solar SC, Solar 08 Boys, boys, Toyota Stadium, Field 1, league"
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-4 font-mono text-xs text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-relaxed"
            />
          </div>

          <Button
            onClick={() => {
              if (importMode === "roster") parseRosterText(rawText);
              else if (importMode === "teams") parseTeamsText(rawText);
              else if (importMode === "schedule") parseScheduleText(rawText);
            }}
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-2.5 shadow-lg shadow-indigo-600/20"
          >
            Parse & Validate Records 🔍
          </Button>
        </div>

        {/* Right Column: Mapping Preview & Execution */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center justify-between">
            <span>Validated Field Mapping Preview</span>
            {importMode === "roster" && (
              <span className="text-xs text-indigo-400 font-normal">{parsedRoster.length} players ready</span>
            )}
            {importMode === "teams" && (
              <span className="text-xs text-indigo-400 font-normal">{parsedTeams.length} teams ready</span>
            )}
            {importMode === "schedule" && (
              <span className="text-xs text-indigo-400 font-normal">{parsedSchedule.length} fixtures ready</span>
            )}
          </h3>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {importSummary && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>{importSummary}</span>
            </div>
          )}

          {/* Table Preview */}
          <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-700/80 bg-slate-950/60 p-1">
            {importMode === "roster" && parsedRoster.length > 0 && (
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Target Team</th>
                    <th className="p-2.5">Player Name</th>
                    <th className="p-2.5">Gender</th>
                    <th className="p-2.5">Jersey</th>
                    <th className="p-2.5">Parent 1 Info</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {parsedRoster.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-800/30">
                      <td className="p-2.5 text-slate-300">
                        {r.clubName || selectedTargetTeam?.clubName} - {r.teamName || selectedTargetTeam?.teamName}
                      </td>
                      <td className="p-2.5 font-bold text-white">{r.firstName} {r.lastName}</td>
                      <td className="p-2.5 text-amber-300 font-semibold">{r.gender || "-"}</td>
                      <td className="p-2.5 text-indigo-400 font-bold">{r.jerseyNumber ? `#${r.jerseyNumber}` : "-"}</td>
                      <td className="p-2.5 text-slate-400">
                        {r.parent1?.firstName || r.parent1?.email ? (
                          <span>
                            {r.parent1.firstName} {r.parent1.lastName} ({r.parent1.email || r.parent1.phone || "No contact"})
                          </span>
                        ) : (
                          "-"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {importMode === "teams" && parsedTeams.length > 0 && (
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Club Name</th>
                    <th className="p-2.5">Team Name</th>
                    <th className="p-2.5">Gender</th>
                    <th className="p-2.5">Location</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {parsedTeams.map((t, i) => (
                    <tr key={i} className="hover:bg-slate-800/30">
                      <td className="p-2.5 font-bold text-white">{t.clubName}</td>
                      <td className="p-2.5 text-indigo-300">{t.teamName}</td>
                      <td className="p-2.5 capitalize">{t.gender}</td>
                      <td className="p-2.5 text-slate-400">{[t.city, t.state].filter(Boolean).join(", ") || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {importMode === "schedule" && parsedSchedule.length > 0 && (
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Date & Time</th>
                    <th className="p-2.5">Home Team</th>
                    <th className="p-2.5">Away Team</th>
                    <th className="p-2.5 text-center">Score</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Location / Field</th>
                    <th className="p-2.5">Play Type</th>
                    <th className="p-2.5">Matchup / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {parsedSchedule.map((s, i) => (
                    <tr key={i} className="hover:bg-slate-800/30">
                      <td className="p-2.5 text-slate-300">{s.startDate} {s.startTime || ""}</td>
                      <td className="p-2.5 font-bold text-emerald-400">
                        {s.isHomeTbd ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-700/50">
                            TBD <span className="text-[10px] text-amber-200/70">({s.rawHomePlaceholder || "TBD"})</span>
                          </span>
                        ) : (
                          `${s.homeClubName ? `${s.homeClubName} ` : ""}${s.homeTeamName}`
                        )}
                      </td>
                      <td className="p-2.5 font-bold text-blue-400">
                        {s.isAwayTbd ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-700/50">
                            TBD <span className="text-[10px] text-amber-200/70">({s.rawAwayPlaceholder || "TBD"})</span>
                          </span>
                        ) : (
                          `${s.awayClubName ? `${s.awayClubName} ` : ""}${s.awayTeamName}`
                        )}
                      </td>
                      <td className="p-2.5 font-bold text-center">
                        {s.homeScore !== undefined && s.homeScore !== null && s.awayScore !== undefined && s.awayScore !== null ? (
                          <span className="text-white bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                            {s.homeScore} - {s.awayScore}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                      <td className="p-2.5">
                        {s.status ? (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${
                            s.status.toLowerCase().includes("box") || s.status.toLowerCase().includes("final") || s.status.toLowerCase().includes("comp")
                              ? "bg-emerald-950/80 text-emerald-300 border border-emerald-700/60"
                              : "bg-slate-800 text-slate-400"
                          }`}>
                            {s.status}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-slate-300">
                        {s.locationName || s.sublocationName ? (
                          <span>
                            {s.locationName || ""}{s.locationName && s.sublocationName ? " - " : ""}{s.sublocationName || ""}
                          </span>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>
                      <td className="p-2.5 font-bold capitalize">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                          ["playoff", "final", "semifinal", "quarterfinal"].includes((s.gameType || "").toLowerCase())
                            ? "bg-purple-950/80 text-purple-300 border border-purple-700/60"
                            : "bg-slate-800 text-slate-300"
                        }`}>
                          {s.gameType || defaultScheduleGameType}
                        </span>
                      </td>
                      <td className="p-2.5 text-slate-400 italic">
                        {s.notes || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {parsedRoster.length === 0 && parsedTeams.length === 0 && parsedSchedule.length === 0 && (
              <div className="p-8 text-center text-slate-500 text-xs">
                Upload a `.csv` file or paste data on the left, then click "Parse & Validate Records".
              </div>
            )}
          </div>

          <Button
            onClick={handleExecuteImport}
            disabled={
              isPending ||
              (importMode === "roster" && parsedRoster.length === 0) ||
              (importMode === "teams" && parsedTeams.length === 0) ||
              (importMode === "schedule" && parsedSchedule.length === 0)
            }
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3 flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Importing Records...
              </>
            ) : (
              <>
                {importMode === "roster"
                  ? targetRosterTeamSeasonId
                    ? `Import Players & Parents into ${selectedTargetTeam?.teamName} 🚀`
                    : `Import All Players & Parents 🚀`
                  : importMode === "teams"
                  ? `Import Teams & Clubs into ${selectedSeason?.name} 🚀`
                  : `Import Match Schedules into ${selectedSeason?.name} 🚀`}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* INTERACTIVE ENTITY MATCHING WIZARD MODAL */}
      <EntityMatchingWizardModal
        isOpen={isWizardOpen}
        unmatchedClubs={unmatchedClubs}
        unmatchedTeams={unmatchedTeams}
        unmatchedLocations={unmatchedLocations}
        unmatchedFields={unmatchedFields}
        existingClubs={dbClubs}
        existingTeams={teamSeasons.map((ts) => ({ id: ts.id, name: ts.teamName, clubName: ts.clubName }))}
        existingLocations={dbLocations}
        existingSublocations={dbSublocations}
        onComplete={(resolvedMappings) => {
          setIsWizardOpen(false);
          // Execute import after wizard resolution
          startTransition(async () => {
            try {
              const res = await batchImportSchedule(targetSeasonId, parsedSchedule, resolvedMappings as any);
              setImportSummary(res.summary);
              setParsedSchedule([]);
              setRawText("");
              setUploadedFileName(null);
            } catch (err: any) {
              setErrorMsg(err?.message || "Schedule import failed.");
            }
          });
        }}
        onCancel={() => setIsWizardOpen(false)}
      />

      {/* INLINE LEAGUE / TOURNAMENT CREATION MODAL */}
      {isLeagueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-400" />
              Create New League or Tournament
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">League / Tournament Name *</label>
                <input
                  type="text"
                  value={newLeagueName}
                  onChange={(e) => setNewLeagueName(e.target.value)}
                  placeholder="e.g. DPL National Championship"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newLeagueIsTournament}
                  onChange={(e) => setNewLeagueIsTournament(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-800 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                />
                <span className="font-semibold text-amber-300">This is a Tournament Event 🎪</span>
              </label>

              {/* Tournament Match Format & Rules Configuration */}
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/20 p-3 space-y-2.5">
                <p className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider">
                  Tournament Match Rules & Format
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Match Format</label>
                    <Select
                      value={newLeagueFormat}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setNewLeagueFormat(e.target.value)}
                      options={[
                        { value: "11v11", label: "11v11 (Standard)" },
                        { value: "9v9", label: "9v9 (U11/U12)" },
                        { value: "7v7", label: "7v7 (U9/U10)" },
                        { value: "5v5", label: "5v5 / Futsal" },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Half Duration (Mins)</label>
                    <input
                      type="number"
                      value={newLeaguePeriodDuration}
                      onChange={(e) => setNewLeaguePeriodDuration(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white focus:border-indigo-500 focus:outline-none text-xs"
                      placeholder="40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Tied Match Resolution / Tiebreaker</label>
                  <Select
                    value={newLeagueTiebreaker}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setNewLeagueTiebreaker(e.target.value)}
                    options={[
                      { value: "penalties", label: "Penalty Shootout (PKs)" },
                      { value: "golden_goal", label: "Golden Goal Overtime" },
                      { value: "none", label: "Allow Draws (Group Stage)" },
                    ]}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setIsLeagueModalOpen(false)} variant="secondary" className="text-xs">
                Cancel
              </Button>
              <Button onClick={handleCreateLeagueInline} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs">
                Create & Select
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE DIVISION NODE CREATION MODAL */}
      {isNodeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Layers className="h-5 w-5 text-indigo-400" />
              Create New Division / League Node
            </h3>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Parent Node (Nests Under)
                </label>
                <Select
                  value={String(newNodeParentId || "")}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setNewNodeParentId(e.target.value ? Number(e.target.value) : "")
                  }
                  options={[
                    { value: "", label: "-- Top Level / League Root Node --" },
                    ...nodesList
                      .filter((n) => !selectedLeagueId || !n.leagueId || n.leagueId === Number(selectedLeagueId))
                      .map((n) => ({
                        value: String(n.leagueNodeId || n.id),
                        label: n.name,
                      })),
                  ]}
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Select an existing parent node to nest under, or leave as root.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Subnode Name or Path *
                </label>
                <Input
                  type="text"
                  value={newNodeName}
                  onChange={(e: any) => setNewNodeName(e.target.value)}
                  placeholder="e.g. Girls > U11/U12 Girls Yellow or U13 Boys Navy"
                  className="w-full bg-slate-950 text-white border-slate-700 placeholder:text-slate-500 focus:border-indigo-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Tip: Subnodes automatically nest under the parent selected above. You can also type a full hierarchy path using <code className="text-indigo-300 font-mono">&gt;</code> (e.g. <span className="text-slate-300 font-medium">Girls &gt; U11/U12 Girls Yellow</span>) to create multiple levels at once.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <Button
                onClick={() => setIsNodeModalOpen(false)}
                variant="secondary"
                disabled={isCreatingNode}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                onClick={handleCreateNodeInline}
                disabled={isCreatingNode || !newNodeName.trim()}
                isLoading={isCreatingNode}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs"
              >
                {isCreatingNode ? "Creating Node..." : "Create & Select Node"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
