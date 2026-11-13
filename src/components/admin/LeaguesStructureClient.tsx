"use client";

import React, { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import {
  ChevronRight,
  ChevronDown,
  Trophy,
  FolderTree,
  Shield,
  Plus,
  Edit,
  Trash2,
  Search,
  ArrowRight,
  FolderOpen,
  Calendar,
  AlertCircle,
  ExternalLink,
  Sliders,
  Filter,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import Dialog from "@/components/ui/Dialog";
import Select from "@/components/ui/Select";
import Input from "@/components/ui/Input";
import Checkbox from "@/components/ui/Checkbox";
import ClubTeamSelect from "@/components/ui/ClubTeamSelect";
import { Loader2 } from "lucide-react";
import { createLeague, updateLeagueMatchRules } from "@/lib/actions/league-actions";
import {
  createLeagueNode,
  updateLeagueNode,
  deleteLeagueNode,
  updateLeagueNodeMatchRules,
} from "@/lib/actions/leagueNode-actions";
import {
  createTeamEnrollment,
  deleteTeamEnrollment,
  moveTeamEnrollment,
  batchMoveTeamEnrollments,
} from "@/lib/actions/teamEnrollment-actions";
import MatchSettingsAccordions from "@/components/game/MatchSettingsAccordions";
import StandingsRulesModal from "@/components/admin/StandingsRulesModal";
import type { StandingsRuleset } from "@/lib/types/standings";
import {
  getLeagueStandingsRuleset,
  updateLeagueStandingsRuleset,
} from "@/lib/actions/league-actions";
import {
  getLeagueNodeStandingsRuleset,
  updateLeagueNodeStandingsRuleset,
  applyStandingsRulesetToAllSubnodes,
} from "@/lib/actions/leagueNode-actions";
import type { GameSettings } from "@/types/game";
import {
  SYSTEM_DEFAULT_GAME_SETTINGS,
  resolveHierarchyGameSettings,
  inferRulesFromNodeName,
} from "@/lib/utils/gameRules";

interface LeaguesStructureClientProps {
  leaguesData: { label: string; value: string }[];
  leagueNodesOptionsData: { label: string; value: string }[];
  teamSeasonsData: {
    label: string;
    value: string;
    id?: number | string;
    teamName?: string;
    clubId?: string | number;
    clubName?: string;
    seasonId?: string | number;
    seasonName?: string;
  }[];
  seasonsData: { label: string; value: string }[];
  leaguesRecords?: any[];
  leagueNodesRecords: any[];
  teamEnrollmentsRecords: any[];
  defaultSeasonId?: string;
}

interface TreeNode {
  id: string; // e.g. "league-12" or "node-45"
  type: "league" | "node";
  name: string;
  nodeType?: string;
  leagueId: number;
  nodeId?: number;
  parentId?: number | null;
  children: TreeNode[];
  record?: any;
}

import {
  ORGANIZATION_TYPES,
  PROGRAM_MODE_SHORT_OPTIONS,
  normalizeOrganizationType,
  matchesOrganizationType,
  type OrganizationType,
} from "@/lib/types/organization";
import { useAppModeStore } from "@/stores/appModeStore";

function getLeagueProgramTypes(
  league: any,
  enrollments?: any[],
): OrganizationType[] {
  const types = new Set<OrganizationType>();

  if (league?.matchRules) {
    try {
      const parsed =
        typeof league.matchRules === "string"
          ? JSON.parse(league.matchRules)
          : league.matchRules;
      if (parsed?.programType === "all" || parsed?.programType === "both") {
        ORGANIZATION_TYPES.forEach((t) => types.add(t.id));
      } else if (parsed?.programType) {
        types.add(normalizeOrganizationType(parsed.programType));
      }
    } catch (e) {}
  }

  if (enrollments && enrollments.length > 0) {
    for (const enr of enrollments) {
      if (enr.leagueId === league?.id && enr.clubType) {
        types.add(normalizeOrganizationType(enr.clubType));
      }
    }
  }

  const text = `${league?.name || ""} ${league?.abbreviation || ""} ${
    league?.governingBodyName || league?.governing_bodies?.name || ""
  } ${league?.description || ""}`.toLowerCase();

  if (
    text.includes("world cup") ||
    text.includes("fifa") ||
    text.includes("uefa") ||
    text.includes("concacaf") ||
    text.includes("international") ||
    text.includes("nations league") ||
    text.includes("copa america")
  ) {
    types.add("international");
  } else if (
    text.includes("mls") ||
    text.includes("nwsl") ||
    text.includes("usl championship") ||
    text.includes("premier league") ||
    text.includes("la liga") ||
    text.includes("bundesliga") ||
    text.includes("serie a")
  ) {
    types.add("professional");
  } else if (
    text.includes("ncaa") ||
    text.includes("college") ||
    text.includes("university") ||
    text.includes("naia") ||
    text.includes("njcaa")
  ) {
    types.add("college");
  } else if (
    text.includes("high school") ||
    text.includes("tssaa") ||
    text.includes("nfhs") ||
    text.includes("athletic association") ||
    text.includes("secondary school")
  ) {
    types.add("high_school");
  } else if (
    text.includes("amateur") ||
    text.includes("upsl") ||
    text.includes("npsl") ||
    text.includes("sunday league")
  ) {
    types.add("amateur");
  }

  if (types.size === 0) {
    types.add("club");
  }

  return Array.from(types);
}

export default function LeaguesStructureClient({
  leaguesData,
  leagueNodesOptionsData,
  teamSeasonsData,
  seasonsData,
  leaguesRecords,
  leagueNodesRecords,
  teamEnrollmentsRecords,
  defaultSeasonId,
}: LeaguesStructureClientProps) {
  const router = useRouter();

  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(
    defaultSeasonId || seasonsData[0]?.value || "",
  );

  // Program Type state ('club' | 'high_school' | '')
  const [selectedProgramType, setSelectedProgramType] = useState<string>("");

  // Sync with localStorage after mount to prevent SSR hydration mismatch
  useEffect(() => {
    const saved = localStorage.getItem("soccer_sidepanel_club_type");
    if (saved) {
      setSelectedProgramType(saved);
    }
  }, []);

  // Competition Type filter ('all' | 'leagues' | 'tournaments')
  const [competitionTypeFilter, setCompetitionTypeFilter] = useState<
    "all" | "leagues" | "tournaments"
  >("all");

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  // Match Rules Modal states (supports both League and Node levels)
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [rulesTarget, setRulesTarget] = useState<{
    type: "league" | "node";
    id: number;
    name: string;
    leagueId: number;
    hasCustomOverrides: boolean;
    inheritedFromName?: string;
    inheritedFromType?: "league" | "node" | "system";
  } | null>(null);
  const [activeRules, setActiveRules] = useState<GameSettings>(SYSTEM_DEFAULT_GAME_SETTINGS);
  const [inheritedRulesBackup, setInheritedRulesBackup] = useState<GameSettings>(SYSTEM_DEFAULT_GAME_SETTINGS);
  const [isSavingRules, setIsSavingRules] = useState(false);

  // Move Team Modal State
  const [isMoveTeamModalOpen, setIsMoveTeamModalOpen] = useState(false);
  const [moveTargetTeam, setMoveTargetTeam] = useState<{ id: number; name: string } | null>(null);
  const [selectedEnrollmentIds, setSelectedEnrollmentIds] = useState<number[]>([]);
  const [targetDestinationNodeId, setTargetDestinationNodeId] = useState<string>("");
  const [isMovingTeams, setIsMovingTeams] = useState(false);

  const handleOpenMoveSingleTeam = (enrollmentId: number, teamName: string) => {
    setMoveTargetTeam({ id: enrollmentId, name: teamName });
    setSelectedEnrollmentIds([enrollmentId]);
    setTargetDestinationNodeId("");
    setIsMoveTeamModalOpen(true);
  };

  const handleOpenBatchMove = () => {
    setMoveTargetTeam(null);
    setTargetDestinationNodeId("");
    setIsMoveTeamModalOpen(true);
  };

  const handleExecuteMoveTeams = async () => {
    const destNodeId = Number(targetDestinationNodeId);
    if (!destNodeId) {
      toast.error("Please select a target division");
      return;
    }
    if (selectedEnrollmentIds.length === 0) return;

    try {
      setIsMovingTeams(true);
      if (selectedEnrollmentIds.length === 1) {
        await moveTeamEnrollment(selectedEnrollmentIds[0], destNodeId);
        toast.success("Team moved to division successfully");
      } else {
        await batchMoveTeamEnrollments(selectedEnrollmentIds, destNodeId);
        toast.success(`Moved ${selectedEnrollmentIds.length} teams to division successfully`);
      }
      setSelectedEnrollmentIds([]);
      setIsMoveTeamModalOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to move team to division");
    } finally {
      setIsMovingTeams(false);
    }
  };

  // Standings & Tiebreaker Rules Modal State
  const [isStandingsModalOpen, setIsStandingsModalOpen] = useState(false);
  const [standingsTarget, setStandingsTarget] = useState<{
    type: "league" | "node";
    id: number;
    name: string;
    leagueId?: number;
    inheritedFromName?: string;
  } | null>(null);
  const [activeStandingsRuleset, setActiveStandingsRuleset] = useState<StandingsRuleset | null>(null);

  const handleOpenLeagueStandingsRules = async (leagueId: number) => {
    const lRecord = leaguesRecords?.find((l) => l.id === leagueId);
    const ruleset = await getLeagueStandingsRuleset(leagueId);
    setStandingsTarget({
      type: "league",
      id: leagueId,
      name: lRecord?.name || "League",
      leagueId,
      inheritedFromName: "System Preset",
    });
    setActiveStandingsRuleset(ruleset);
    setIsStandingsModalOpen(true);
  };

  const handleOpenNodeStandingsRules = async (nodeRecord: any) => {
    const ruleset = await getLeagueNodeStandingsRuleset(nodeRecord.id);
    setStandingsTarget({
      type: "node",
      id: nodeRecord.id,
      name: nodeRecord.name || "Division",
      leagueId: nodeRecord.leagueId,
      inheritedFromName: "Parent League",
    });
    setActiveStandingsRuleset(ruleset);
    setIsStandingsModalOpen(true);
  };

  const handleSaveStandingsRules = async (ruleset: StandingsRuleset) => {
    if (!standingsTarget) return;
    if (standingsTarget.type === "league") {
      await updateLeagueStandingsRuleset(standingsTarget.id, ruleset);
    } else {
      await updateLeagueNodeStandingsRuleset(standingsTarget.id, ruleset);
    }
    toast.success("Standings & tiebreaker rules saved successfully");
    router.refresh();
  };

  const handleApplyStandingsRulesToAll = async (ruleset: StandingsRuleset) => {
    if (!standingsTarget) return;
    const lId = standingsTarget.leagueId || standingsTarget.id;
    const res = await applyStandingsRulesetToAllSubnodes(lId, ruleset);
    toast.success(`Applied standings ruleset to ${res.count} divisions`);
    router.refresh();
  };

  const handleOpenLeagueRules = (leagueId: number) => {
    const lRecord = leaguesRecords?.find((l) => l.id === leagueId);
    const { resolvedRules } = resolveHierarchyGameSettings({
      leagueId,
      allLeagues: leaguesRecords,
    });
    setRulesTarget({
      type: "league",
      id: leagueId,
      name: lRecord?.name || "League",
      leagueId,
      hasCustomOverrides: Boolean(lRecord?.matchRules),
      inheritedFromName: "System Standard",
      inheritedFromType: "system",
    });
    setActiveRules(resolvedRules);
    setInheritedRulesBackup(SYSTEM_DEFAULT_GAME_SETTINGS);
    setIsRulesModalOpen(true);
  };

  const handleOpenNodeRules = (nodeRecord: any) => {
    const { resolvedRules, inheritedFrom, hasCustomOverrides } = resolveHierarchyGameSettings({
      nodeId: nodeRecord.id,
      allNodes: leagueNodesRecords,
      leagueId: nodeRecord.leagueId,
      allLeagues: leaguesRecords,
    });

    const parentResolved = resolveHierarchyGameSettings({
      nodeId: nodeRecord.parentId || undefined,
      allNodes: leagueNodesRecords,
      leagueId: nodeRecord.leagueId,
      allLeagues: leaguesRecords,
    });

    setRulesTarget({
      type: "node",
      id: nodeRecord.id,
      name: nodeRecord.name,
      leagueId: nodeRecord.leagueId,
      hasCustomOverrides,
      inheritedFromName: inheritedFrom.name,
      inheritedFromType: inheritedFrom.type,
    });
    setActiveRules(resolvedRules);
    setInheritedRulesBackup(parentResolved.resolvedRules);
    setIsRulesModalOpen(true);
  };

  const handleSaveRules = async () => {
    if (!rulesTarget) return;
    setIsSavingRules(true);
    try {
      if (rulesTarget.type === "league") {
        await updateLeagueMatchRules(rulesTarget.id, activeRules);
        toast.success(`Default match rules saved for ${rulesTarget.name}!`);
      } else {
        await updateLeagueNodeMatchRules(rulesTarget.id, activeRules);
        toast.success(`Match rules updated for ${rulesTarget.name}!`);
      }
      setIsRulesModalOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to save match rules.");
    } finally {
      setIsSavingRules(false);
    }
  };

  const handleResetNodeRulesToInherited = async () => {
    if (!rulesTarget || rulesTarget.type !== "node") return;
    setIsSavingRules(true);
    try {
      await updateLeagueNodeMatchRules(rulesTarget.id, null);
      toast.success(`Reset rules for ${rulesTarget.name} to inherit from parent!`);
      setIsRulesModalOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to reset match rules.");
    } finally {
      setIsSavingRules(false);
    }
  };

  // Dialog & Modal states
  const [isAddNodeOpen, setIsAddNodeOpen] = useState(false);
  const [addParentItem, setAddParentItem] = useState<{
    id: string;
    name: string;
    type: "league" | "node";
    leagueId: number;
    nodeId?: number;
  } | null>(null);

  const [isEditNodeOpen, setIsEditNodeOpen] = useState(false);
  const [editItem, setEditItem] = useState<{
    id: number;
    name: string;
    nodeType: string;
    level: number;
    displayOrder: number;
    leagueId?: number;
  } | null>(null);

  const [isDeleteNodeOpen, setIsDeleteNodeOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<{
    id: number;
    name: string;
  } | null>(null);

  // Brand New League modal states
  const [isAddLeagueOpen, setIsAddLeagueOpen] = useState(false);
  const [leagueFormName, setLeagueFormName] = useState("");
  const [leagueFormAbbrev, setLeagueFormAbbrev] = useState("");
  const [leagueFormIsTournament, setLeagueFormIsTournament] = useState(false);
  const [leagueFormProgramType, setLeagueFormProgramType] = useState<string>("club");
  const [leagueFormDescription, setLeagueFormDescription] = useState("");
  const [leagueFormRules, setLeagueFormRules] = useState<GameSettings>(SYSTEM_DEFAULT_GAME_SETTINGS);
  const [isCustomizeLeagueRulesOpen, setIsCustomizeLeagueRulesOpen] = useState(false);
  const [isSavingLeague, setIsSavingLeague] = useState(false);

  // Form states
  const [nodeFormLeagueId, setNodeFormLeagueId] = useState("");
  const [nodeFormName, setNodeFormName] = useState("");
  const [nodeFormType, setNodeFormType] = useState("conference");
  const [nodeFormOrder, setNodeFormOrder] = useState("");
  const [nodeFormParentId, setNodeFormParentId] = useState("");
  const [isParentNodeCreation, setIsParentNodeCreation] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // New Node Match Rules states
  const [nodeFormRules, setNodeFormRules] = useState<GameSettings>(SYSTEM_DEFAULT_GAME_SETTINGS);
  const [nodeInheritedRules, setNodeInheritedRules] = useState<GameSettings>(SYSTEM_DEFAULT_GAME_SETTINGS);
  const [nodeFormHasCustomRules, setNodeFormHasCustomRules] = useState(false);
  const [nodeInheritedSourceName, setNodeInheritedSourceName] = useState("Parent League");

  const [enrollFormTeamSeasonId, setEnrollFormTeamSeasonId] = useState("");
  const [isEnrolling, setIsEnrolling] = useState(false);

  // Build the hierarchical tree of leagues and nodes
  const fullTree = useMemo(() => {
    const nodeMap: Record<number, TreeNode> = {};

    // 1. Initialize nodes map
    leagueNodesRecords.forEach((n) => {
      nodeMap[n.id] = {
        id: `node-${n.id}`,
        type: "node",
        name: n.name,
        nodeType: n.nodeType,
        leagueId: n.leagueId,
        nodeId: n.id,
        parentId: n.parentId,
        children: [],
        record: n,
      };
    });

    // 2. Map of root nodes by leagueId
    const rootsByLeague: Record<number, TreeNode[]> = {};
    leaguesData.forEach((l) => {
      rootsByLeague[Number(l.value)] = [];
    });

    // 3. Populate relationships
    leagueNodesRecords.forEach((n) => {
      const treeNode = nodeMap[n.id];
      if (n.parentId && nodeMap[n.parentId]) {
        nodeMap[n.parentId].children.push(treeNode);
      } else {
        if (rootsByLeague[n.leagueId]) {
          rootsByLeague[n.leagueId].push(treeNode);
        }
      }
    });

    // 4. Construct root tree nodes (Leagues)
    const tree: TreeNode[] = leaguesData.map((l) => ({
      id: `league-${l.value}`,
      type: "league",
      name: l.label,
      leagueId: Number(l.value),
      children: rootsByLeague[Number(l.value)] || [],
      record: leaguesRecords?.find((rec) => rec.id === Number(l.value)),
    }));

    return tree;
  }, [leaguesData, leagueNodesRecords, leaguesRecords]);

  // Counts of competitions for active program type
  const competitionCounts = useMemo(() => {
    const programFiltered = fullTree.filter((l) => {
      if (!selectedProgramType) return true;
      const lRecord =
        l.record || leaguesRecords?.find((rec) => rec.id === l.leagueId);
      const progTypes = getLeagueProgramTypes(lRecord, teamEnrollmentsRecords);
      return progTypes.includes(selectedProgramType as any);
    });

    let leagues = 0;
    let tournaments = 0;
    programFiltered.forEach((l) => {
      const isTourn = Boolean(
        l.record?.isTournament ?? l.record?.is_tournament,
      );
      if (isTourn) {
        tournaments++;
      } else {
        leagues++;
      }
    });

    return {
      all: programFiltered.length,
      leagues,
      tournaments,
    };
  }, [fullTree, selectedProgramType, leaguesRecords, teamEnrollmentsRecords]);

  // Expand all root keys by default on mount
  useEffect(() => {
    const initialKeys: Record<string, boolean> = {};
    leaguesData.forEach((l) => {
      initialKeys[`league-${l.value}`] = true;
    });
    setExpandedKeys(initialKeys);
  }, [leaguesData]);

  // Filter and sort tree based on program type, competition type (leagues vs tournaments), and search query
  const filteredTree = useMemo(() => {
    // 1. Program Type Filter
    let base = fullTree.filter((l) => {
      if (!selectedProgramType) return true;
      const lRecord =
        l.record || leaguesRecords?.find((rec) => rec.id === l.leagueId);
      const progTypes = getLeagueProgramTypes(lRecord, teamEnrollmentsRecords);
      return progTypes.includes(selectedProgramType as any);
    });

    // 2. Competition Type Filter (all | leagues | tournaments)
    if (competitionTypeFilter === "leagues") {
      base = base.filter(
        (l) => !(l.record?.isTournament ?? l.record?.is_tournament),
      );
    } else if (competitionTypeFilter === "tournaments") {
      base = base.filter(
        (l) => !!(l.record?.isTournament ?? l.record?.is_tournament),
      );
    }

    // 3. Sort root nodes: Leagues first, Tournaments second; both alphabetical
    base = [...base].sort((a, b) => {
      const aIsTourn = Boolean(
        a.record?.isTournament ?? a.record?.is_tournament,
      );
      const bIsTourn = Boolean(
        b.record?.isTournament ?? b.record?.is_tournament,
      );
      if (aIsTourn !== bIsTourn) {
        return aIsTourn ? 1 : -1;
      }
      return a.name.localeCompare(b.name);
    });

    if (!searchQuery.trim()) return base;

    const query = searchQuery.toLowerCase();
    const newExpandedKeys = { ...expandedKeys };

    const checkNodeMatch = (node: TreeNode): boolean => {
      const selfMatches =
        node.name.toLowerCase().includes(query) ||
        (node.nodeType && node.nodeType.toLowerCase().includes(query));

      let anyChildMatches = false;
      node.children.forEach((c) => {
        if (checkNodeMatch(c)) {
          anyChildMatches = true;
        }
      });

      // If this season has any matching enrolled teams under this node
      const nodeTeams =
        node.type === "node"
          ? teamEnrollmentsRecords.filter(
              (e) =>
                e.leagueNodeId === node.nodeId &&
                e.seasonId === Number(selectedSeasonId),
            )
          : [];
      const teamMatches = nodeTeams.some(
        (t) =>
          t.teamName.toLowerCase().includes(query) ||
          t.clubName.toLowerCase().includes(query),
      );

      const matches = selfMatches || anyChildMatches || teamMatches;
      if (matches) {
        newExpandedKeys[node.id] = true;
      }
      return matches;
    };

    const filtered = base.filter((l) => checkNodeMatch(l));

    // Delay updating expandedKeys state to avoid re-renders during render phase
    setTimeout(() => {
      setExpandedKeys((prev) => ({ ...prev, ...newExpandedKeys }));
    }, 0);

    return filtered;
  }, [
    fullTree,
    selectedProgramType,
    competitionTypeFilter,
    searchQuery,
    teamEnrollmentsRecords,
    selectedSeasonId,
    leaguesRecords,
  ]);

  // Helper to toggle node expansion
  const toggleExpand = (id: string) => {
    setExpandedKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Helper to get breadcrumb trail
  const getBreadcrumbs = (nodeId: number) => {
    const path: string[] = [];
    let curr = leagueNodesRecords.find((n) => n.id === nodeId);
    while (curr) {
      path.unshift(curr.name);
      if (curr.parentId) {
        curr = leagueNodesRecords.find((n) => n.id === curr.parentId);
      } else {
        const l = leaguesData.find((lg) => Number(lg.value) === curr.leagueId);
        if (l) path.unshift(l.label);
        break;
      }
    }
    return path;
  };

  // ─── Selection Resolutions ──────────────────────────────────────────────────
  const selectedInfo = useMemo(() => {
    if (!selectedItemId) return null;

    if (selectedItemId.startsWith("league-")) {
      const leagueId = Number(selectedItemId.replace("league-", ""));
      const league = leaguesData.find((l) => Number(l.value) === leagueId);
      if (!league) return null;
      const leagueRecord = leaguesRecords?.find((l) => l.id === leagueId);
      return {
        type: "league" as const,
        id: leagueId,
        name: league.label,
        record: leagueRecord || league,
      };
    }

    if (selectedItemId.startsWith("node-")) {
      const nodeId = Number(selectedItemId.replace("node-", ""));
      const node = leagueNodesRecords.find((n) => n.id === nodeId);
      if (!node) return null;
      return {
        type: "node" as const,
        id: nodeId,
        name: node.name,
        nodeType: node.nodeType,
        level: node.level,
        displayOrder: node.displayOrder,
        leagueId: node.leagueId,
        parentId: node.parentId,
        breadcrumbs: getBreadcrumbs(nodeId),
        record: node,
      };
    }

    if (selectedItemId.startsWith("enrollment-")) {
      const enrollId = Number(selectedItemId.replace("enrollment-", ""));
      const enrollment = teamEnrollmentsRecords.find((e) => e.id === enrollId);
      if (!enrollment) return null;
      return {
        type: "enrollment" as const,
        id: enrollId,
        name: `${enrollment.clubName} - ${enrollment.teamName}`,
        teamName: enrollment.teamName,
        clubName: enrollment.clubName,
        seasonName: enrollment.seasonName,
        leagueNodeId: enrollment.leagueNodeId,
        leagueNodeName: enrollment.leagueNodeName,
        breadcrumbs: getBreadcrumbs(enrollment.leagueNodeId),
        record: enrollment,
      };
    }

    return null;
  }, [selectedItemId, leaguesData, leagueNodesRecords, teamEnrollmentsRecords]);

  // Resolve target league ID for viewing public standings & schedule
  const effectiveLeagueId = useMemo(() => {
    if (!selectedInfo) return null;
    if (selectedInfo.type === "league") return selectedInfo.id;
    if (selectedInfo.type === "node") return selectedInfo.leagueId;
    if (selectedInfo.type === "enrollment") {
      const node = leagueNodesRecords.find(
        (n) => n.id === (selectedInfo.record as any)?.leagueNodeId,
      );
      return node?.leagueId || null;
    }
    return null;
  }, [selectedInfo, leagueNodesRecords]);

  // Scoped resolution for Move Division action within current competition
  const activeLeagueId = useMemo(() => {
    if (!selectedInfo) return null;
    if (selectedInfo.type === "league") return selectedInfo.id;
    if (selectedInfo.type === "node") return selectedInfo.leagueId;
    if (selectedInfo.type === "enrollment") {
      return (
        (selectedInfo.record as any)?.leagueId ||
        leagueNodesRecords.find((n) => n.id === (selectedInfo as any).leagueNodeId)?.leagueId ||
        null
      );
    }
    return null;
  }, [selectedInfo, leagueNodesRecords]);

  const activeCurrentNodeId = useMemo(() => {
    if (!selectedInfo) return null;
    if (selectedInfo.type === "node") return selectedInfo.id;
    if (selectedInfo.type === "enrollment") return (selectedInfo as any).leagueNodeId;
    return null;
  }, [selectedInfo]);

  const activeLeagueName = useMemo(() => {
    if (!activeLeagueId) return "Current Competition";
    const l = leaguesData.find((lg) => Number(lg.value) === activeLeagueId);
    return l ? l.label : "Current Competition";
  }, [activeLeagueId, leaguesData]);

  const scopedDestinationNodeOptions = useMemo(() => {
    if (!activeLeagueId) return [];

    const parentNodeIds = new Set(
      leagueNodesRecords
        .filter((n) => n.parentId && n.leagueId === activeLeagueId)
        .map((n) => n.parentId),
    );

    // Filter to nodes strictly within activeLeagueId and not the current node
    const nodesInLeague = leagueNodesRecords.filter(
      (n) => n.leagueId === activeLeagueId && n.id !== activeCurrentNodeId,
    );

    return nodesInLeague.map((n) => {
      const isLeaf = !parentNodeIds.has(n.id);
      const crumbs = getBreadcrumbs(n.id);
      // Remove league name from crumbs if present to keep label clean and concise
      const relativePath = crumbs.length > 1 ? crumbs.slice(1).join(" > ") : n.name;
      return {
        value: String(n.id),
        label: `${relativePath}${isLeaf ? "" : " (Parent Category)"}`,
        isLeaf,
      };
    });
  }, [activeLeagueId, activeCurrentNodeId, leagueNodesRecords]);

  // Teams currently enrolled in the selected node for this season
  const selectedNodeEnrollments = useMemo(() => {
    if (selectedInfo?.type !== "node") return [];
    return teamEnrollmentsRecords.filter(
      (e) =>
        e.leagueNodeId === selectedInfo.id &&
        e.seasonId === Number(selectedSeasonId),
    );
  }, [selectedInfo, teamEnrollmentsRecords, selectedSeasonId]);

  // Options for team seasons available to enroll in the selected node (exclude already enrolled)
  const availableTeamSeasonOptions = useMemo(() => {
    if (selectedInfo?.type !== "node") return [];
    const enrolledIds = new Set(
      selectedNodeEnrollments.map((e) => Number(e.teamSeasonId)),
    );
    return teamSeasonsData
      .filter((ts) => {
        const isNotEnrolled = !enrolledIds.has(Number(ts.value));
        const isMatchingSeason = ts.seasonId
          ? String(ts.seasonId) === String(selectedSeasonId)
          : true;
        const isMatchingProgram = matchesOrganizationType(
          (ts as any).clubType,
          selectedProgramType
        );
        return isNotEnrolled && isMatchingSeason && isMatchingProgram;
      })
      .map((ts) => ({
        id: ts.value,
        teamName: ts.teamName || ts.label.split(" - ")[1] || ts.label,
        clubId: ts.clubId,
        clubName: ts.clubName || ts.label.split(" - ")[0],
        seasonId: ts.seasonId,
        seasonName: ts.seasonName,
        label: ts.label,
      }));
  }, [selectedInfo, selectedNodeEnrollments, teamSeasonsData, selectedSeasonId, selectedProgramType]);

  // ─── Actions Handlers ───────────────────────────────────────────────────────

  // Submit create brand-new league action
  const handleCreateLeagueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leagueFormName.trim()) return;

    setIsSavingLeague(true);
    try {
      const rulesWithMeta = {
        ...leagueFormRules,
        programType: leagueFormProgramType,
      };

      await createLeague({
        name: leagueFormName.trim(),
        ...(leagueFormAbbrev.trim() ? { abbreviation: leagueFormAbbrev.trim() } : {}),
        isTournament: leagueFormIsTournament ? "true" : "false",
        ...(leagueFormDescription.trim() ? { description: leagueFormDescription.trim() } : {}),
        matchRules: JSON.stringify(rulesWithMeta),
      });

      toast.success(`League "${leagueFormName}" created successfully!`);
      setIsAddLeagueOpen(false);
      setLeagueFormName("");
      setLeagueFormAbbrev("");
      setLeagueFormIsTournament(false);
      setLeagueFormProgramType("club");
      setLeagueFormDescription("");
      setLeagueFormRules(SYSTEM_DEFAULT_GAME_SETTINGS);
      setIsCustomizeLeagueRulesOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to create league.");
    } finally {
      setIsSavingLeague(false);
    }
  };

  // Helper to format options for parent node select dropdown with breadcrumb trail
  const getParentNodeOptions = (leagueId: number, excludeNodeId?: number) => {
    const league = leaguesData.find((l) => Number(l.value) === leagueId);
    const leagueName = league ? league.label : "League";

    const options: { value: string; label: string }[] = [
      {
        value: "",
        label: `None (Top-Level Parent Node in ${leagueName})`,
      },
    ];

    const nodesInLeague = leagueNodesRecords.filter(
      (n) => n.leagueId === leagueId && n.id !== excludeNodeId,
    );

    nodesInLeague.forEach((n) => {
      const crumbs = getBreadcrumbs(n.id);
      const pathLabel = crumbs.length > 1 ? crumbs.slice(1).join(" > ") : n.name;
      options.push({
        value: String(n.id),
        label: pathLabel,
      });
    });

    return options;
  };

  // Helper to handle parent node selection change
  const handleParentIdChange = (newParentId: string) => {
    setNodeFormParentId(newParentId);
    const pNodeId = newParentId ? Number(newParentId) : undefined;
    const resolved = resolveHierarchyGameSettings({
      nodeId: pNodeId,
      allNodes: leagueNodesRecords,
      leagueId: Number(nodeFormLeagueId || 0),
      allLeagues: leaguesRecords,
    });
    setNodeInheritedRules(resolved.resolvedRules);
    if (!nodeFormHasCustomRules) {
      setNodeFormRules(resolved.resolvedRules);
    }
    const parentNodeRecord = leagueNodesRecords.find((n) => n.id === pNodeId);
    setNodeInheritedSourceName(parentNodeRecord?.name || leaguesData.find((l) => Number(l.value) === Number(nodeFormLeagueId))?.label || "Parent");
  };

  // Open Add Top-Level Parent Node modal
  const handleOpenAddParentNode = (targetLeagueId?: number) => {
    const effectiveLeagueId =
      targetLeagueId ||
      selectedInfo?.leagueId ||
      (selectedInfo?.type === "league" ? selectedInfo.id : undefined) ||
      Number(leaguesData[0]?.value || 0);

    const league =
      leaguesData.find((l) => Number(l.value) === effectiveLeagueId) || leaguesData[0];

    const resolved = resolveHierarchyGameSettings({
      leagueId: effectiveLeagueId,
      allLeagues: leaguesRecords,
    });
    setNodeInheritedRules(resolved.resolvedRules);
    setNodeFormRules(resolved.resolvedRules);
    setNodeFormHasCustomRules(false);
    setNodeInheritedSourceName(league?.label || "League");

    setIsParentNodeCreation(true);
    setAddParentItem({
      id: `league-${league?.value}`,
      name: league?.label || "League",
      type: "league",
      leagueId: Number(league?.value || 0),
    });
    setNodeFormLeagueId(String(league?.value || ""));
    setNodeFormName("");
    setNodeFormType("conference");
    setNodeFormParentId("");
    setNodeFormOrder("");
    setIsAddNodeOpen(true);
  };

  // Open Add Sub-Node modal
  const handleOpenAddNode = (parent: typeof addParentItem) => {
    let effectiveParent = parent;
    if (!effectiveParent && leaguesData.length > 0) {
      const firstLeague = leaguesData[0];
      effectiveParent = {
        id: `league-${firstLeague.value}`,
        name: firstLeague.label,
        type: "league",
        leagueId: Number(firstLeague.value),
      };
    }

    const targetNodeId = effectiveParent?.type === "node" ? effectiveParent.nodeId : undefined;
    const targetLeagueId = effectiveParent?.leagueId;
    const resolved = resolveHierarchyGameSettings({
      nodeId: targetNodeId,
      allNodes: leagueNodesRecords,
      leagueId: targetLeagueId,
      allLeagues: leaguesRecords,
    });
    setNodeInheritedRules(resolved.resolvedRules);
    setNodeFormRules(resolved.resolvedRules);
    setNodeFormHasCustomRules(false);
    setNodeInheritedSourceName(effectiveParent?.name || "Parent");

    setIsParentNodeCreation(false);
    setAddParentItem(effectiveParent);
    setNodeFormLeagueId(
      String(effectiveParent?.leagueId || leaguesData[0]?.value || ""),
    );
    setNodeFormName("");
    setNodeFormType("conference");
    setNodeFormParentId(
      effectiveParent?.type === "node" ? String(effectiveParent.nodeId) : "",
    );
    setNodeFormOrder("");
    setIsAddNodeOpen(true);
  };

  // Submit create node action
  const handleCreateNodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nodeFormName.trim()) return;

    setIsSaving(true);
    try {
      const targetLeagueId =
        nodeFormLeagueId ||
        addParentItem?.leagueId ||
        leaguesData[0]?.value ||
        "";

      await createLeagueNode({
        ...(targetLeagueId ? { leagueId: String(targetLeagueId) } : {}),
        parentId: nodeFormParentId,
        name: nodeFormName.trim(),
        nodeType: nodeFormType,
        ...(nodeFormOrder.trim() ? { displayOrder: nodeFormOrder.trim() } : {}),
        ...(nodeFormHasCustomRules ? { matchRules: JSON.stringify(nodeFormRules) } : {}),
      });

      toast.success(`Node "${nodeFormName}" created successfully`);
      setIsAddNodeOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to create node.");
    } finally {
      setIsSaving(false);
    }
  };

  // Open Edit Node modal
  const handleOpenEditNode = (node: any) => {
    setEditItem(node);
    setNodeFormLeagueId(String(node.leagueId));
    setNodeFormName(node.name);
    setNodeFormType(node.nodeType);
    setNodeFormOrder(node.displayOrder ? String(node.displayOrder) : "");
    setNodeFormParentId(node.parentId ? String(node.parentId) : "");
    setIsEditNodeOpen(true);
  };

  // Submit edit node action
  const handleEditNodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nodeFormName.trim() || !editItem) return;

    setIsSaving(true);
    try {
      const targetLeagueId =
        nodeFormLeagueId || editItem.leagueId || leaguesData[0]?.value || "";

      await updateLeagueNode(editItem.id, {
        ...(targetLeagueId ? { leagueId: String(targetLeagueId) } : {}),
        parentId: nodeFormParentId,
        name: nodeFormName.trim(),
        nodeType: nodeFormType,
        ...(nodeFormOrder.trim() ? { displayOrder: nodeFormOrder.trim() } : {}),
      });

      toast.success(`Node updated successfully`);
      setIsEditNodeOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to update node.");
    } finally {
      setIsSaving(false);
    }
  };

  // Open Delete Node Dialog
  const handleOpenDeleteNode = (node: any) => {
    setDeleteItem(node);
    setIsDeleteNodeOpen(true);
  };

  // Submit delete node action
  const handleDeleteNodeConfirm = async () => {
    if (!deleteItem) return;

    try {
      await deleteLeagueNode(deleteItem.id);
      toast.success(
        `Node "${deleteItem.name}" and all its descendants removed.`,
      );
      setSelectedItemId(null);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete node.");
    }
  };

  // Submit Enroll Team action
  const handleEnrollTeamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollFormTeamSeasonId || selectedInfo?.type !== "node") return;

    setIsEnrolling(true);
    try {
      await createTeamEnrollment({
        teamSeasonId: enrollFormTeamSeasonId,
        seasonId: selectedSeasonId,
        leagueNodeId: String(selectedInfo.id),
        isActive: "true",
      });

      toast.success("Team successfully enrolled in this division.");
      setEnrollFormTeamSeasonId("");
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to enroll team.");
    } finally {
      setIsEnrolling(false);
    }
  };

  // Submit Unenroll Team action
  const handleUnenrollTeam = async (enrollmentId: number, teamName: string) => {
    try {
      await deleteTeamEnrollment(enrollmentId);
      toast.success(`Team "${teamName}" removed from division.`);
      if (selectedItemId === `enrollment-${enrollmentId}`) {
        setSelectedItemId(null);
      }
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to remove team enrollment.");
    }
  };

  // ─── Rendering Helper functions ─────────────────────────────────────────────

  // Recursively render tree node
  const renderTreeNode = (node: TreeNode, depth: number = 0) => {
    const isExpanded = !!expandedKeys[node.id];
    const isSelected = selectedItemId === node.id;
    const hasChildren = node.children.length > 0;

    // Find matching team enrollments
    const nodeTeams =
      node.type === "node"
        ? teamEnrollmentsRecords.filter(
            (e) =>
              e.leagueNodeId === node.nodeId &&
              e.seasonId === Number(selectedSeasonId),
          )
        : [];

    const showExpand = hasChildren || nodeTeams.length > 0;

    return (
      <div key={node.id} className='select-none'>
        {/* Node Label Row */}
        <div
          onClick={() => {
            setSelectedItemId(node.id);
            if (showExpand) {
              toggleExpand(node.id);
            }
          }}
          className={`group flex items-center justify-between py-2 px-3 my-0.5 rounded-lg cursor-pointer transition-all duration-150 ${
            isSelected
              ? "bg-primary/10 text-primary border border-primary/20 shadow-sm font-semibold"
              : "hover:bg-surface-hover border border-transparent text-text"
          }`}
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
        >
          <div className='flex items-center gap-2 min-w-0'>
            {showExpand ? (
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(node.id);
                }}
                className='text-muted hover:text-text p-0.5 rounded hover:bg-border/30 transition-transform'
                style={{
                  transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
                }}
              >
                <ChevronRight size={14} />
              </button>
            ) : (
              <div className='w-5' />
            )}

            {node.type === "league" ? (
              Boolean(node.record?.isTournament ?? node.record?.is_tournament) ? (
                <Trophy size={16} className='text-amber-500 shrink-0' />
              ) : (
                <Shield size={16} className='text-blue-500 shrink-0' />
              )
            ) : (
              <FolderTree size={16} className='text-blue-500 shrink-0' />
            )}

            <span className='text-sm truncate'>{node.name}</span>

            {node.type === "league" && (
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider scale-90 ${
                  Boolean(node.record?.isTournament ?? node.record?.is_tournament)
                    ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                    : "bg-blue-500/15 text-blue-400 border border-blue-500/30"
                }`}
              >
                {Boolean(node.record?.isTournament ?? node.record?.is_tournament)
                  ? "Tournament"
                  : "League"}
              </span>
            )}

            {node.type === "node" && node.nodeType && (
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider scale-90 ${
                  node.nodeType === "conference"
                    ? "bg-blue-500/15 text-blue-400 border border-blue-500/20"
                    : node.nodeType === "division"
                      ? "bg-purple-500/15 text-purple-400 border border-purple-500/20"
                      : node.nodeType === "age_group"
                        ? "bg-green-500/15 text-green-400 border border-green-500/20"
                        : "bg-gray-500/15 text-gray-400 border border-gray-500/20"
                }`}
              >
                {node.nodeType.replace("_", " ")}
              </span>
            )}
          </div>

          {/* Quick Hover Actions */}
          <div className='flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity'>
            {node.leagueId && (
              <Link
                href={`/leagues/${node.leagueId}`}
                target='_blank'
                rel='noopener noreferrer'
                onClick={(e) => e.stopPropagation()}
                title='View Standings & Schedule'
                className='p-1 hover:bg-amber-500/20 rounded text-amber-500 transition-colors'
              >
                <Trophy size={12} />
              </Link>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleOpenAddNode({
                  id: node.id,
                  name: node.name,
                  type: node.type,
                  leagueId: node.leagueId,
                  nodeId: node.nodeId,
                });
              }}
              title='Add sub-node'
              className='p-1 hover:bg-border/50 rounded text-muted hover:text-primary'
            >
              <Plus size={12} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (node.type === "league") {
                  handleOpenLeagueRules(node.leagueId);
                } else {
                  handleOpenNodeRules(node.record);
                }
              }}
              title={node.record?.matchRules ? "Match Rules (Custom Override)" : "Match Rules"}
              className={`p-1 hover:bg-border/50 rounded transition-colors ${
                node.record?.matchRules ? "text-amber-400 font-bold hover:text-amber-300" : "text-muted hover:text-primary"
              }`}
            >
              <Sliders size={12} />
            </button>
            {node.type === "node" && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenEditNode(node.record);
                  }}
                  title='Edit node'
                  className='p-1 hover:bg-border/50 rounded text-muted hover:text-primary'
                >
                  <Edit size={12} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenDeleteNode(node.record);
                  }}
                  title='Delete node'
                  className='p-1 hover:bg-border/50 rounded text-muted hover:text-danger'
                >
                  <Trash2 size={12} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Render child elements if expanded */}
        {isExpanded && (
          <div className='relative mt-0.5'>
            {/* Tree Branch Vertical Connector Line */}
            <div
              className='absolute top-0 bottom-2 w-px bg-border/40'
              style={{ left: `${depth * 14 + 19}px` }}
            />

            {/* Sub-nodes */}
            {node.children.map((child) => renderTreeNode(child, depth + 1))}

            {/* Enrolled Teams */}
            {nodeTeams.map((team) => {
              const isTeamSelected = selectedItemId === `enrollment-${team.id}`;
              return (
                <div
                  key={`enrollment-${team.id}`}
                  onClick={() => setSelectedItemId(`enrollment-${team.id}`)}
                  className={`group flex items-center justify-between py-1.5 px-3 my-0.5 rounded-lg cursor-pointer transition-all duration-150 ${
                    isTeamSelected
                      ? "bg-primary/15 text-primary border border-primary/20 font-semibold"
                      : "hover:bg-surface-hover border border-transparent text-muted hover:text-text"
                  }`}
                  style={{ paddingLeft: `${(depth + 1) * 14 + 20}px` }}
                >
                  <div className='flex items-center gap-2 min-w-0'>
                    <Shield size={14} className='text-emerald-500 shrink-0' />
                    <span className='text-xs truncate'>
                      {team.clubName} - {team.teamName}
                    </span>
                    <span className='text-[9px] px-1 bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/20 scale-90'>
                      TEAM
                    </span>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUnenrollTeam(team.id, team.teamName);
                    }}
                    title='Remove team enrollment'
                    className='opacity-0 group-hover:opacity-100 p-1 hover:bg-border/50 rounded text-muted hover:text-danger transition-opacity'
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className='space-y-6'>
      {/* Header Banner */}
      <div className='flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border/80 pb-4'>
        <div>
          <h1 className='text-3xl font-extrabold tracking-tight text-text'>
            Leagues & Structure
          </h1>
          <p className='text-muted text-sm mt-1'>
            Build and manage hierarchical league divisions, age groups, and
            assign team rosters dynamically.
          </p>
        </div>

        <div className='flex items-center gap-3 flex-wrap sm:flex-nowrap'>
          <Button
            variant='primary'
            size='sm'
            onClick={() => setIsAddLeagueOpen(true)}
            className='flex items-center gap-1.5 font-bold shadow-sm'
          >
            <Plus size={14} />
            <span>Create New League</span>
          </Button>

          <Link href='/leagues' target='_blank' rel='noopener noreferrer'>
            <Button
              variant='outline'
              size='sm'
              className='flex items-center gap-1.5 hover:border-amber-500/50 hover:text-amber-500 transition-colors'
            >
              <Trophy size={14} className='text-amber-500' />
              <span>Public Standings</span>
              <ExternalLink size={12} className='opacity-70' />
            </Button>
          </Link>

          {/* Program Type Selector Dropdown */}
          <div className='flex items-center gap-2 bg-surface/50 border border-border px-3 py-1.5 rounded-xl'>
            <Filter size={16} className='text-primary' />
            <span className='text-xs font-semibold text-muted'>
              Program:
            </span>
            <select
              value={selectedProgramType}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedProgramType(val);
                useAppModeStore.getState().setActiveMode(val);
                setSelectedItemId(null);
              }}
              className='bg-transparent text-sm font-bold text-text focus:outline-none cursor-pointer'
            >
              {PROGRAM_MODE_SHORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className='bg-surface text-text'>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Season Selector Dropdown */}
          <div className='flex items-center gap-2 bg-surface/50 border border-border px-3 py-1.5 rounded-xl'>
            <Calendar size={16} className='text-primary' />
            <span className='text-xs font-semibold text-muted'>
              Enrollments Season:
            </span>
            <select
              value={selectedSeasonId}
              onChange={(e) => {
                setSelectedSeasonId(e.target.value);
                setSelectedItemId(null); // Reset selection to reload context
              }}
              className='bg-transparent text-sm font-bold text-text focus:outline-none cursor-pointer'
            >
              {seasonsData.map((s) => (
                <option
                  key={s.value}
                  value={s.value}
                  className='bg-surface text-text'
                >
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Two Column Explorer Grid */}
      <div className='grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'>
        {/* LEFT COLUMN: Tree Explorer */}
        <div className='lg:col-span-5 bg-surface border border-border/80 rounded-xl p-4 shadow-sm flex flex-col gap-3.5 max-h-[75vh]'>
          <div className='flex items-center justify-between gap-2'>
            <div className='flex items-center gap-2'>
              <h3 className='font-bold text-sm text-text uppercase tracking-wider'>
                Hierarchy Explorer
              </h3>
              <span className='text-xs px-2 py-0.5 bg-border rounded-full text-muted font-bold'>
                {filteredTree.length} roots
              </span>
            </div>

            <div className='flex items-center gap-1.5'>
              <Button
                variant='primary'
                size='xs'
                className='flex items-center gap-1 font-bold'
                onClick={() => setIsAddLeagueOpen(true)}
                title='Create a brand-new League competition altogether'
              >
                <Plus size={12} />
                <span>New League</span>
              </Button>

              <Button
                variant='outline'
                size='xs'
                className='flex items-center gap-1'
                onClick={() => {
                  if (selectedInfo) {
                    handleOpenAddNode({
                      id: selectedItemId!,
                      name: selectedInfo.name,
                      type: selectedInfo.type === "enrollment" ? "node" : selectedInfo.type,
                      leagueId: selectedInfo.leagueId || (selectedInfo.record as any).leagueId,
                      nodeId: selectedInfo.type === "node" ? selectedInfo.id : undefined,
                    });
                  } else {
                    handleOpenAddNode(null);
                  }
                }}
                title='Add a division or sub-node under a league'
              >
                <Plus size={12} />
                <span>Add Sub-node</span>
              </Button>
            </div>
          </div>

          {/* Competition Type Filter Segmented Pills (All, Leagues, Tournaments) */}
          <div className='grid grid-cols-3 gap-1 bg-surface-hover/80 p-1 rounded-lg border border-border/70 text-xs font-semibold'>
            <button
              type='button'
              onClick={() => setCompetitionTypeFilter("all")}
              className={`py-1 px-2 rounded-md transition-all text-center flex items-center justify-center gap-1.5 ${
                competitionTypeFilter === "all"
                  ? "bg-primary text-white shadow-sm font-bold"
                  : "text-muted hover:text-text hover:bg-surface/60"
              }`}
            >
              <span>All</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  competitionTypeFilter === "all"
                    ? "bg-white/20 text-white"
                    : "bg-border text-muted"
                }`}
              >
                {competitionCounts.all}
              </span>
            </button>
            <button
              type='button'
              onClick={() => setCompetitionTypeFilter("leagues")}
              className={`py-1 px-2 rounded-md transition-all text-center flex items-center justify-center gap-1.5 ${
                competitionTypeFilter === "leagues"
                  ? "bg-primary text-white shadow-sm font-bold"
                  : "text-muted hover:text-text hover:bg-surface/60"
              }`}
            >
              <span>Leagues</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  competitionTypeFilter === "leagues"
                    ? "bg-white/20 text-white"
                    : "bg-border text-muted"
                }`}
              >
                {competitionCounts.leagues}
              </span>
            </button>
            <button
              type='button'
              onClick={() => setCompetitionTypeFilter("tournaments")}
              className={`py-1 px-2 rounded-md transition-all text-center flex items-center justify-center gap-1.5 ${
                competitionTypeFilter === "tournaments"
                  ? "bg-primary text-white shadow-sm font-bold"
                  : "text-muted hover:text-text hover:bg-surface/60"
              }`}
            >
              <span>Tournaments</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  competitionTypeFilter === "tournaments"
                    ? "bg-white/20 text-white"
                    : "bg-border text-muted"
                }`}
              >
                {competitionCounts.tournaments}
              </span>
            </button>
          </div>

          {/* Tree Search Box */}
          <div className='relative'>
            <Search className='absolute left-3 top-2.5 h-4 w-4 text-muted' />
            <input
              type='text'
              placeholder='Filter leagues, nodes, teams...'
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className='w-full bg-surface-hover hover:bg-border/30 border border-border focus:border-primary/60 px-9 py-2 rounded-lg text-sm text-text focus:outline-none transition-all'
            />
          </div>

          {/* Collapsible Tree Container */}
          <div className='flex-1 overflow-y-auto space-y-1 pr-1 custom-scrollbar min-h-[40vh]'>
            {filteredTree.length > 0 ? (
              filteredTree.map((root) => renderTreeNode(root, 0))
            ) : (
              <div className='text-center py-8 text-muted text-sm flex flex-col items-center gap-2'>
                <AlertCircle size={24} />
                <span>No results match your search.</span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: details and controls panel */}
        <div className='lg:col-span-7 flex flex-col gap-6'>
          {selectedInfo ? (
            <div className='bg-surface border border-border/80 rounded-xl p-6 shadow-sm space-y-6'>
              {/* Context Breadcrumbs */}
              {selectedInfo.breadcrumbs && (
                <div className='text-xs font-semibold text-muted/80 tracking-wide uppercase flex items-center gap-1.5 flex-wrap'>
                  {selectedInfo.breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={idx}>
                      <span>{crumb}</span>
                      {idx < selectedInfo.breadcrumbs!.length - 1 && (
                        <ArrowRight size={10} className='text-muted' />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              )}

              {/* Title & Core Controls */}
              <div className='flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border/60 pb-5'>
                <div>
                  <div className='flex items-center gap-3'>
                    <h2 className='text-2xl font-bold text-text tracking-tight'>
                      {selectedInfo.name}
                    </h2>
                    {selectedInfo.type === "node" && (
                      <span className='text-xs px-2.5 py-1 bg-primary/10 border border-primary/20 text-primary font-bold rounded-full uppercase'>
                        {selectedInfo.nodeType?.replace("_", " ")}
                      </span>
                    )}
                  </div>
                  <p className='text-muted text-xs mt-1'>
                    ID: {selectedInfo.type}-{selectedInfo.id}
                  </p>
                </div>

                {/* Operations Trigger Buttons */}
                <div className='flex gap-2 flex-wrap'>
                  {effectiveLeagueId && (
                    <>
                      <Link
                        href={`/leagues/${effectiveLeagueId}`}
                        target='_blank'
                        rel='noopener noreferrer'
                      >
                        <Button
                          variant='primary'
                          size='sm'
                          className='flex items-center gap-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white border-none shadow-sm'
                          title='View public standings & schedules'
                        >
                          <Trophy size={14} />
                          <span>View Standings</span>
                          <ExternalLink size={12} className='opacity-80' />
                        </Button>
                      </Link>

                      {selectedInfo.type === "league" && (
                        <>
                          <Button
                            variant='outline'
                            size='sm'
                            className={`flex items-center gap-1.5 font-bold ${
                              (selectedInfo.record as any)?.matchRules
                                ? "border-amber-500/50 text-amber-500 hover:bg-amber-500/10"
                                : "border-primary/40 text-primary hover:bg-primary/10"
                            }`}
                            onClick={() => handleOpenLeagueRules(selectedInfo.id)}
                            title='Configure default match settings for all matches in this competition'
                          >
                            <Sliders size={14} />
                            <span>League Default Rules</span>
                          </Button>
                          <Button
                            variant='outline'
                            size='sm'
                            className='flex items-center gap-1.5 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 font-bold'
                            onClick={() => handleOpenLeagueStandingsRules(selectedInfo.id)}
                            title='Configure standings point system and tiebreaker rules'
                          >
                            <Trophy size={14} />
                            <span>Standings & Tiebreakers</span>
                          </Button>
                        </>
                      )}
                    </>
                  )}

                  <Button
                    variant='outline'
                    size='sm'
                    className='flex items-center gap-1.5 border-primary/40 text-primary hover:bg-primary/10 font-bold'
                    onClick={() =>
                      handleOpenAddParentNode(
                        selectedInfo.leagueId ||
                          (selectedInfo.record as any)?.leagueId ||
                          (selectedInfo.type === "league"
                            ? selectedInfo.id
                            : undefined),
                      )
                    }
                    title='Add a top-level parent node under this league'
                  >
                    <Plus size={14} />
                    <span>Parent Node</span>
                  </Button>

                  <Button
                    variant='outline'
                    size='sm'
                    className='flex items-center gap-1.5'
                    onClick={() =>
                      handleOpenAddNode({
                        id: selectedItemId!,
                        name: selectedInfo.name,
                        type:
                          selectedInfo.type === "enrollment"
                            ? "node"
                            : selectedInfo.type,
                        leagueId:
                          selectedInfo.leagueId ||
                          (selectedInfo.record as any).leagueId,
                        nodeId:
                          selectedInfo.type === "node"
                            ? selectedInfo.id
                            : undefined,
                      })
                    }
                  >
                    <Plus size={14} />
                    <span>Sub-node</span>
                  </Button>

                  {selectedInfo.type === "node" && (
                    <>
                      <Button
                        variant='outline'
                        size='sm'
                        className={`flex items-center gap-1.5 font-bold ${
                          selectedInfo.record?.matchRules
                            ? "border-amber-500/50 text-amber-500 hover:bg-amber-500/10"
                            : "border-primary/40 text-primary hover:bg-primary/10"
                        }`}
                        onClick={() => handleOpenNodeRules(selectedInfo.record)}
                        title='Configure match rules for this specific node'
                      >
                        <Sliders size={14} />
                        <span>{selectedInfo.record?.matchRules ? "Node Rules (Custom)" : "Node Rules (Inherited)"}</span>
                      </Button>
                      <Button
                        variant='outline'
                        size='sm'
                        className='flex items-center gap-1.5 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 font-bold'
                        onClick={() => handleOpenNodeStandingsRules(selectedInfo.record)}
                        title='Configure division standings points and tiebreaker rules'
                      >
                        <Trophy size={14} />
                        <span>Division Standings Rules</span>
                      </Button>
                      <Button
                        variant='outline'
                        size='sm'
                        className='flex items-center gap-1.5'
                        onClick={() => handleOpenEditNode(selectedInfo.record)}
                      >
                        <Edit size={14} />
                        <span>Edit</span>
                      </Button>
                      <Button
                        variant='danger'
                        size='sm'
                        className='flex items-center gap-1.5'
                        onClick={() =>
                          handleOpenDeleteNode(selectedInfo.record)
                        }
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Sub-node details card section */}
              {selectedInfo.type === "node" && (
                <div className='space-y-4'>
                  <div className='grid grid-cols-2 gap-4 bg-surface-hover/40 border border-border/50 rounded-xl p-4 text-sm'>
                    <div>
                      <span className='text-muted block text-xs'>
                        Hierarchy level
                      </span>
                      <span className='font-bold text-text'>
                        {selectedInfo.level ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className='text-muted block text-xs'>
                        Display order index
                      </span>
                      <span className='font-bold text-text'>
                        {selectedInfo.displayOrder ?? 0}
                      </span>
                    </div>
                  </div>

                  {/* Active Match Rules Card */}
                  {(() => {
                    const nodeRulesResolved = resolveHierarchyGameSettings({
                      nodeId: selectedInfo.id,
                      allNodes: leagueNodesRecords,
                      leagueId: selectedInfo.leagueId,
                      allLeagues: leaguesRecords,
                    });
                    const r = nodeRulesResolved.resolvedRules;
                    const isCustom = nodeRulesResolved.hasCustomOverrides;

                    return (
                      <div className='bg-surface-hover/30 border border-border/70 rounded-xl p-4 space-y-3'>
                        <div className='flex items-center justify-between'>
                          <div className='flex items-center gap-2'>
                            <Sliders size={15} className='text-primary' />
                            <span className='text-xs font-bold uppercase tracking-wider text-text'>
                              Active Match Rules & Settings
                            </span>
                          </div>
                          <div className='flex items-center gap-2'>
                            <span
                              className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                                isCustom
                                  ? "bg-amber-500/15 border-amber-500/30 text-amber-500"
                                  : "bg-primary/10 border-primary/20 text-primary"
                              }`}
                            >
                              {isCustom ? "⚡ Custom Node Override" : `🔗 Inherited from ${nodeRulesResolved.inheritedFrom.name}`}
                            </span>
                            <Button
                              variant='outline'
                              size='xs'
                              onClick={() => handleOpenNodeRules(selectedInfo.record)}
                              className='text-xs font-bold'
                            >
                              {isCustom ? "Edit Override" : "Customize"}
                            </Button>
                          </div>
                        </div>

                        <div className='grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs'>
                          <div className='bg-surface/80 p-2.5 rounded-lg border border-border/50'>
                            <span className='text-[10px] text-muted uppercase font-bold block'>Format</span>
                            <span className='font-bold text-text'>{r.playersOnField}v{r.playersOnField} ({r.playersOnField} Starters)</span>
                          </div>
                          <div className='bg-surface/80 p-2.5 rounded-lg border border-border/50'>
                            <span className='text-[10px] text-muted uppercase font-bold block'>Periods</span>
                            <span className='font-bold text-text'>{r.periodCount} x {Math.round(r.periodDuration / 60)} min</span>
                          </div>
                          <div className='bg-surface/80 p-2.5 rounded-lg border border-border/50'>
                            <span className='text-[10px] text-muted uppercase font-bold block'>Tiebreaker</span>
                            <span className='font-bold text-text'>
                              {r.tiebreakerMode === "none"
                                ? "Regular Tie (No Shootout)"
                                : r.tiebreakerMode === "pk_only"
                                ? "Direct PK Shootout"
                                : `OT (${r.overtimePeriods || 2}x${Math.round((r.overtimeDuration || 600) / 60)}m) + PKs`}
                            </span>
                          </div>
                          <div className='bg-surface/80 p-2.5 rounded-lg border border-border/50'>
                            <span className='text-[10px] text-muted uppercase font-bold block'>Re-entry</span>
                            <span className='font-bold text-text capitalize'>{r.reentryRule.replace("_", " ")}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Sub-nodes list under Leagues/Nodes */}
              {(selectedInfo.type === "league" ||
                selectedInfo.type === "node") && (
                <div className='space-y-3'>
                  <h4 className='font-bold text-sm text-text uppercase tracking-wider'>
                    Direct Sub-divisions / Sub-nodes
                  </h4>

                  {/* Find children nodes */}
                  {(() => {
                    const childrenNodes = leagueNodesRecords.filter((n) =>
                      selectedInfo.type === "league"
                        ? n.leagueId === selectedInfo.id && !n.parentId
                        : n.parentId === selectedInfo.id,
                    );

                    if (childrenNodes.length === 0) {
                      return (
                        <div className='text-center py-6 border border-dashed border-border rounded-xl text-muted text-sm'>
                          No sub-nodes created under this node. Click "+
                          Sub-node" above to build your hierarchy.
                        </div>
                      );
                    }

                    return (
                      <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                        {childrenNodes.map((child) => (
                          <div
                            key={child.id}
                            onClick={() =>
                              setSelectedItemId(`node-${child.id}`)
                            }
                            className='bg-surface border border-border/80 hover:border-primary/40 hover:bg-surface-hover p-3.5 rounded-xl cursor-pointer transition-all flex items-center justify-between'
                          >
                            <div className='min-w-0'>
                              <span className='font-bold text-sm text-text block truncate'>
                                {child.name}
                              </span>
                              <span className='text-[10px] text-muted uppercase font-bold tracking-wider'>
                                {child.nodeType.replace("_", " ")}
                              </span>
                            </div>
                            <ArrowRight
                              size={14}
                              className='text-muted group-hover:text-primary'
                            />
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ENROLLMENTS CONTROL PANEL (only for League Nodes) */}
              {selectedInfo.type === "node" && (
                <div className='border-t border-border/60 pt-6 space-y-4'>
                  <div className='flex justify-between items-center'>
                    <div className='flex items-center gap-2'>
                      <h4 className='font-bold text-sm text-text uppercase tracking-wider'>
                        Enrolled Teams ({selectedNodeEnrollments.length})
                      </h4>
                      {selectedEnrollmentIds.length > 0 && (
                        <Button
                          type='button'
                          variant='primary'
                          size='xs'
                          onClick={handleOpenBatchMove}
                          className='text-xs font-bold'
                        >
                          Move Selected ({selectedEnrollmentIds.length}) to Division...
                        </Button>
                      )}
                    </div>
                    <span className='text-xs text-muted'>
                      Season:{" "}
                      {
                        seasonsData.find((s) => s.value === selectedSeasonId)
                          ?.label
                      }
                    </span>
                  </div>

                  {/* Enroll team form (Select Club first, then Team) */}
                  <form
                    onSubmit={handleEnrollTeamSubmit}
                    className='space-y-3 bg-surface-hover/30 border border-border/60 rounded-xl p-4'
                  >
                    <ClubTeamSelect
                      teamSeasons={availableTeamSeasonOptions}
                      value={enrollFormTeamSeasonId}
                      onChange={(val) => setEnrollFormTeamSeasonId(val)}
                      disabled={isEnrolling}
                      clubLabel="1. Select Club"
                      teamLabel="2. Select Team to Enroll"
                      layout="horizontal"
                    />
                    <div className='flex justify-end pt-1'>
                      <Button
                        type='submit'
                        disabled={isEnrolling || !enrollFormTeamSeasonId}
                        className='whitespace-nowrap flex items-center gap-2'
                      >
                        {isEnrolling ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Enrolling...</span>
                          </>
                        ) : (
                          <>
                            <Plus size={14} />
                            <span>Enroll Team in Division</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </form>

                  {/* Enrolled teams list */}
                  {selectedNodeEnrollments.length > 0 ? (
                    <div className='border border-border/80 rounded-xl divide-y divide-border/60 overflow-hidden bg-surface-hover/20'>
                      {selectedNodeEnrollments.map((team) => (
                        <div
                          key={team.id}
                          className='flex justify-between items-center p-3 hover:bg-surface-hover transition-colors'
                        >
                          <div className='flex items-center gap-3 min-w-0'>
                            <input
                              type='checkbox'
                              checked={selectedEnrollmentIds.includes(team.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedEnrollmentIds([...selectedEnrollmentIds, team.id]);
                                } else {
                                  setSelectedEnrollmentIds(selectedEnrollmentIds.filter((id) => id !== team.id));
                                }
                              }}
                              className='rounded border-border text-primary focus:ring-0 cursor-pointer'
                            />
                            <div className='min-w-0'>
                              <span className='font-bold text-sm text-text block truncate'>
                                {team.clubName} - {team.teamName}
                              </span>
                              <span className='text-[10px] text-muted'>
                                Roster registered under {team.seasonName}
                              </span>
                            </div>
                          </div>
                          <div className='flex items-center gap-2 shrink-0'>
                            <Button
                              type='button'
                              variant='outline'
                              size='xs'
                              className='text-primary hover:bg-primary/10 border-primary/30 text-xs font-semibold'
                              onClick={() => handleOpenMoveSingleTeam(team.id, `${team.clubName} - ${team.teamName}`)}
                            >
                              Move Division
                            </Button>
                            <Button
                              variant='outline'
                              size='xs'
                              className='text-danger hover:bg-danger/10 border-transparent hover:border-danger/20'
                              onClick={() =>
                                handleUnenrollTeam(team.id, team.teamName)
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className='text-center py-8 border border-dashed border-border rounded-xl text-muted text-sm'>
                      No teams enrolled in this division for the selected
                      season.
                    </div>
                  )}
                </div>
              )}

              {/* TEAM ENROLLMENT SPECIFIC VIEW */}
              {selectedInfo.type === "enrollment" && (
                <div className='space-y-6'>
                  <div className='bg-surface-hover/30 border border-border rounded-xl p-4 space-y-3'>
                    <div className='grid grid-cols-2 gap-4 text-sm'>
                      <div>
                        <span className='text-muted block text-xs'>
                          Club Organization
                        </span>
                        <span className='font-bold text-text'>
                          {(selectedInfo.record as any).clubName}
                        </span>
                      </div>
                      <div>
                        <span className='text-muted block text-xs'>
                          Roster Team Name
                        </span>
                        <span className='font-bold text-text'>
                          {(selectedInfo.record as any).teamName}
                        </span>
                      </div>
                      <div>
                        <span className='text-muted block text-xs'>
                          Competition Season
                        </span>
                        <span className='font-bold text-text'>
                          {(selectedInfo.record as any).seasonName}
                        </span>
                      </div>
                      <div>
                        <span className='text-muted block text-xs'>
                          Assigned Division / Node
                        </span>
                        <span className='font-bold text-text'>
                          {(selectedInfo.record as any).leagueNodeName}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className='flex justify-center border-t border-border pt-6'>
                    <Button
                      variant='danger'
                      className='w-full flex items-center justify-center gap-2'
                      onClick={() =>
                        handleUnenrollTeam(
                          selectedInfo.id,
                          selectedInfo.teamName!,
                        )
                      }
                    >
                      <Trash2 size={16} />
                      <span>Remove Team from Division Enrollment</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className='bg-surface border border-border/85 rounded-xl p-8 shadow-sm text-center py-16 flex flex-col items-center justify-center gap-4 text-muted'>
              <div className='h-16 w-16 rounded-full bg-surface-hover border border-border flex items-center justify-center text-primary'>
                <FolderOpen size={28} />
              </div>
              <div className='space-y-1 max-w-sm'>
                <h4 className='font-bold text-lg text-text'>
                  Select Hierarchy Node
                </h4>
                <p className='text-sm'>
                  Click a league, conference, or age division in the hierarchy
                  explorer list to edit details, append sub-levels, or enroll
                  team seasons.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: ADD NODE */}
      <Modal
        isOpen={isAddNodeOpen}
        onClose={() => setIsAddNodeOpen(false)}
        title={
          isParentNodeCreation || !nodeFormParentId
            ? `Create Top-Level Parent Node`
            : `Add Sub-node under "${addParentItem?.name}"`
        }
        size='lg'
      >
        <form onSubmit={handleCreateNodeSubmit} className='space-y-4'>
          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Target League</label>
            <Select
              value={nodeFormLeagueId}
              onChange={(e: any) => {
                const newLeagueId = e.target.value;
                setNodeFormLeagueId(newLeagueId);
                setNodeFormParentId("");
              }}
              options={leaguesData}
              showPlaceholder={false}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Parent Node</label>
            <Select
              value={nodeFormParentId}
              onChange={(e: any) => handleParentIdChange(e.target.value)}
              options={getParentNodeOptions(
                Number(nodeFormLeagueId || leaguesData[0]?.value || 0),
              )}
              showPlaceholder={false}
            />
            <p className='text-[11px] text-muted'>
              Select &quot;None (Top-Level Parent Node)&quot; to create a root hierarchy node for this league.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Node Name</label>
            <Input
              type='text'
              required
              placeholder='e.g. South Atlantic Conference, U15 Boys, Premier Division'
              value={nodeFormName}
              onChange={(e: any) => setNodeFormName(e.target.value)}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Node Type</label>
            <Select
              value={nodeFormType}
              onChange={(e: any) => setNodeFormType(e.target.value)}
              options={[
                { value: "league", label: "League" },
                { value: "conference", label: "Conference" },
                { value: "division", label: "Division" },
                { value: "group", label: "Group" },
                { value: "region", label: "Region" },
                { value: "district", label: "District" },
                { value: "classification", label: "Classification" },
                { value: "age_group", label: "Age Group" },
                { value: "gender", label: "Gender" },
              ]}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>
              Sort Order (Optional)
            </label>
            <Input
              type='number'
              placeholder='Auto-assigned if blank (e.g. 10, 20...)'
              value={nodeFormOrder}
              onChange={(e: any) => setNodeFormOrder(e.target.value)}
            />
          </div>

          {/* Match Rules Defaults & Overrides */}
          <div className='rounded-xl border border-border/80 bg-surface/60 p-4 space-y-3 mt-2'>
            <div className='flex items-center justify-between'>
              <span className='text-xs font-bold text-text flex items-center gap-1.5'>
                <Sliders size={14} className='text-primary' />
                <span>Default Match Settings for this Node</span>
              </span>
              <span className='text-[11px] font-semibold text-muted'>
                Inheriting from: <span className='text-text font-bold'>{nodeInheritedSourceName}</span>
              </span>
            </div>

            <div className='text-xs text-muted font-medium flex flex-wrap gap-x-4 gap-y-1.5 py-1 px-2.5 rounded-lg bg-background/50 border border-border/40'>
              <span>• <strong>{nodeFormRules.playersOnField}v{nodeFormRules.playersOnField}</strong></span>
              <span>• <strong>{nodeFormRules.periodCount} x {Math.round(nodeFormRules.periodDuration / 60)} min</strong></span>
              <span>• <strong>{nodeFormRules.tiebreakerMode === "none" ? "Regular Tie (No Shootout)" : nodeFormRules.tiebreakerMode === "pk_only" ? "Direct PK Shootout" : "Overtime then PKs"}</strong></span>
              <span>• Subs: <strong>{nodeFormRules.reentryRule}</strong></span>
            </div>

            {/* Smart detection suggestion */}
            {(() => {
              const inferred = inferRulesFromNodeName(nodeFormName);
              const hasSuggestion = Object.keys(inferred).length > 0 && (
                (inferred.playersOnField && inferred.playersOnField !== nodeInheritedRules.playersOnField) ||
                (inferred.periodDuration && inferred.periodDuration !== nodeInheritedRules.periodDuration)
              );
              if (!hasSuggestion || nodeFormHasCustomRules) return null;
              return (
                <div className='flex items-center justify-between p-2 rounded-lg bg-primary/10 border border-primary/20 text-xs'>
                  <span className='text-primary font-medium'>
                    💡 Detected format: {inferred.playersOnField ? `${inferred.playersOnField}v${inferred.playersOnField}` : ""} {inferred.periodDuration ? `${Math.round(inferred.periodDuration / 60)}m halves` : ""}:
                  </span>
                  <button
                    type='button'
                    onClick={() => {
                      setNodeFormHasCustomRules(true);
                      setNodeFormRules((prev) => ({ ...prev, ...inferred }));
                    }}
                    className='font-bold text-primary hover:underline text-xs cursor-pointer'
                  >
                    Apply Suggestion
                  </button>
                </div>
              );
            })()}

            <div className='pt-2 border-t border-border/40'>
              <Checkbox
                label='Customize / override match rules specifically for this node'
                checked={nodeFormHasCustomRules}
                onChange={(e: any) => setNodeFormHasCustomRules(e.target.checked)}
              />
            </div>

            {nodeFormHasCustomRules && (
              <div className='pt-2 space-y-2 border-t border-border/30 max-h-[45vh] overflow-y-auto pr-1'>
                <p className='text-[11px] text-muted'>
                  Matches in this division will use these specific settings (e.g. 9v9, 30 min halves) instead of parent competition rules:
                </p>
                <MatchSettingsAccordions
                  settings={nodeFormRules}
                  onChange={setNodeFormRules}
                  defaultExpandedAll={false}
                />
              </div>
            )}
          </div>

          <div className='flex justify-end gap-2 border-t border-border pt-4 mt-6'>
            <Button
              type='button'
              variant='outline'
              onClick={() => setIsAddNodeOpen(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type='submit' disabled={isSaving}>
              {isSaving ? "Saving..." : "Create Node"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: EDIT NODE */}
      <Modal
        isOpen={isEditNodeOpen}
        onClose={() => setIsEditNodeOpen(false)}
        title={`Edit Node "${editItem?.name}"`}
        size='md'
      >
        <form onSubmit={handleEditNodeSubmit} className='space-y-4'>
          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Target League</label>
            <Select
              value={nodeFormLeagueId}
              onChange={(e: any) => {
                const newLeagueId = e.target.value;
                setNodeFormLeagueId(newLeagueId);
                setNodeFormParentId("");
              }}
              options={leaguesData}
              showPlaceholder={false}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Parent Node</label>
            <Select
              value={nodeFormParentId}
              onChange={(e: any) => handleParentIdChange(e.target.value)}
              options={getParentNodeOptions(
                Number(
                  nodeFormLeagueId || editItem?.leagueId || leaguesData[0]?.value || 0,
                ),
                editItem?.id,
              )}
              showPlaceholder={false}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Node Name</label>
            <Input
              type='text'
              required
              value={nodeFormName}
              onChange={(e: any) => setNodeFormName(e.target.value)}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Node Type</label>
            <Select
              value={nodeFormType}
              onChange={(e: any) => setNodeFormType(e.target.value)}
              options={[
                { value: "league", label: "League" },
                { value: "conference", label: "Conference" },
                { value: "division", label: "Division" },
                { value: "group", label: "Group" },
                { value: "region", label: "Region" },
                { value: "district", label: "District" },
                { value: "classification", label: "Classification" },
                { value: "age_group", label: "Age Group" },
                { value: "gender", label: "Gender" },
              ]}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>
              Sort Order (Optional)
            </label>
            <Input
              type='number'
              placeholder='e.g. 10'
              value={nodeFormOrder}
              onChange={(e: any) => setNodeFormOrder(e.target.value)}
            />
          </div>

          <div className='flex justify-end gap-2 border-t border-border pt-4 mt-6'>
            <Button
              type='button'
              variant='outline'
              onClick={() => setIsEditNodeOpen(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type='submit' disabled={isSaving}>
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CREATE BRAND-NEW LEAGUE */}
      <Modal
        isOpen={isAddLeagueOpen}
        onClose={() => setIsAddLeagueOpen(false)}
        title='Create Brand-New League / Competition'
        size='lg'
      >
        <form onSubmit={handleCreateLeagueSubmit} className='space-y-4'>
          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>League / Competition Name</label>
            <Input
              type='text'
              required
              placeholder='e.g. MLS NEXT, ECNL Regional League, State Championship'
              value={leagueFormName}
              onChange={(e: any) => setLeagueFormName(e.target.value)}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Abbreviation (Optional)</label>
            <Input
              type='text'
              placeholder='e.g. ECNL-RL, MLSN'
              value={leagueFormAbbrev}
              onChange={(e: any) => setLeagueFormAbbrev(e.target.value)}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Organization / Program Type</label>
            <Select
              value={leagueFormProgramType}
              onChange={(e: any) => setLeagueFormProgramType(e.target.value)}
              options={[
                ...ORGANIZATION_TYPES.map((t) => ({ value: t.id, label: t.label })),
                { value: "all", label: "All / Open Tournament (Cross-Domain)" },
              ]}
              showPlaceholder={false}
            />
          </div>

          <div className='pt-1'>
            <Checkbox
              label='Is this competition a Tournament / Cup format?'
              checked={leagueFormIsTournament}
              onChange={(e: any) => setLeagueFormIsTournament(e.target.checked)}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-bold text-text'>Description / Notes (Optional)</label>
            <Input
              type='text'
              placeholder='e.g. Premier youth competition for U13-U19 divisions'
              value={leagueFormDescription}
              onChange={(e: any) => setLeagueFormDescription(e.target.value)}
            />
          </div>

          {/* Default Match Rules section */}
          <div className='rounded-xl border border-border/80 bg-surface/60 p-4 space-y-3 mt-2'>
            <div className='flex items-center justify-between'>
              <span className='text-xs font-bold text-text flex items-center gap-1.5'>
                <Sliders size={14} className='text-primary' />
                <span>Default Match Settings</span>
              </span>
              <span className='text-[11px] font-semibold text-muted'>Competition Baseline</span>
            </div>

            <div className='text-xs text-muted font-medium flex flex-wrap gap-x-4 gap-y-1.5 py-1 px-2.5 rounded-lg bg-background/50 border border-border/40'>
              <span>• <strong>{leagueFormRules.playersOnField}v{leagueFormRules.playersOnField}</strong></span>
              <span>• <strong>{leagueFormRules.periodCount} x {Math.round(leagueFormRules.periodDuration / 60)} min</strong></span>
              <span>• <strong>{leagueFormRules.tiebreakerMode === "none" ? "Regular Tie (No Shootout)" : leagueFormRules.tiebreakerMode === "pk_only" ? "Direct PK Shootout" : "Overtime then PKs"}</strong></span>
              <span>• Subs: <strong>{leagueFormRules.reentryRule}</strong></span>
            </div>

            <div className='pt-2 border-t border-border/40'>
              <Checkbox
                label='Customize default match rules for this competition now'
                checked={isCustomizeLeagueRulesOpen}
                onChange={(e: any) => setIsCustomizeLeagueRulesOpen(e.target.checked)}
              />
            </div>

            {isCustomizeLeagueRulesOpen && (
              <div className='pt-2 space-y-2 border-t border-border/30 max-h-[45vh] overflow-y-auto pr-1'>
                <p className='text-[11px] text-muted'>
                  Configure periods, duration, tiebreaker policy, and substitutions for all matches under this competition:
                </p>
                <MatchSettingsAccordions
                  settings={leagueFormRules}
                  onChange={setLeagueFormRules}
                  defaultExpandedAll={false}
                />
              </div>
            )}
          </div>

          <div className='flex justify-end gap-2 border-t border-border pt-4 mt-6'>
            <Button
              type='button'
              variant='outline'
              onClick={() => setIsAddLeagueOpen(false)}
              disabled={isSavingLeague}
            >
              Cancel
            </Button>
            <Button type='submit' disabled={isSavingLeague}>
              {isSavingLeague ? "Creating League..." : "Create League"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: MATCH RULES CONFIGURATION (LEAGUE OR NODE) */}
      <Modal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
        title={
          rulesTarget?.type === "league"
            ? `Default Match Rules — ${rulesTarget.name}`
            : `Node Match Rules — ${rulesTarget?.name}`
        }
        size='lg'
      >
        <div className='space-y-4 max-h-[75vh] overflow-y-auto p-1'>
          {rulesTarget?.type === "league" ? (
            <p className='text-xs text-muted'>
              Set competition-wide default period count, durations, tiebreaker rules, and substitutions. Sub-divisions (e.g. U11/U12 or knockout stages) will inherit these defaults unless specifically overridden.
            </p>
          ) : (
            <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
              rulesTarget?.hasCustomOverrides
                ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                : "bg-surface/80 border-border/80 text-muted"
            }`}>
              <div className='flex items-center justify-between'>
                <div className='flex items-center gap-2'>
                  <Sliders size={16} className={rulesTarget?.hasCustomOverrides ? "text-amber-500" : "text-primary"} />
                  <span className='font-bold text-text'>
                    {rulesTarget?.hasCustomOverrides
                      ? "Custom Rules Active for this Node"
                      : `Inheriting from ${rulesTarget?.inheritedFromName || "Competition"}`}
                  </span>
                </div>
                {rulesTarget?.hasCustomOverrides && (
                  <Button
                    type='button'
                    variant='outline'
                    size='xs'
                    onClick={handleResetNodeRulesToInherited}
                    disabled={isSavingRules}
                    className='text-xs font-bold border-amber-500/40 text-amber-500 hover:bg-amber-500/10'
                  >
                    Reset to Inherited Rules
                  </Button>
                )}
              </div>
              <p className='text-[11px] leading-relaxed'>
                {rulesTarget?.hasCustomOverrides
                  ? `Matches scheduled under "${rulesTarget?.name}" use the customized settings below rather than the parent rules.`
                  : `Currently adopting the rules from "${rulesTarget?.inheritedFromName}". Modifying and saving settings below will establish a custom override for matches in this node.`}
              </p>
            </div>
          )}

          <MatchSettingsAccordions
            settings={activeRules}
            onChange={setActiveRules}
            defaultExpandedAll={true}
          />

          <div className='flex justify-between items-center border-t border-border pt-4 mt-4'>
            <div>
              {rulesTarget?.type === "node" && rulesTarget.hasCustomOverrides && (
                <button
                  type='button'
                  onClick={() => setActiveRules(inheritedRulesBackup)}
                  className='text-xs text-muted hover:text-text underline cursor-pointer'
                >
                  Load Parent Values into Editor
                </button>
              )}
            </div>
            <div className='flex gap-2'>
              <Button
                type='button'
                variant='outline'
                onClick={() => setIsRulesModalOpen(false)}
                disabled={isSavingRules}
              >
                Cancel
              </Button>
              <Button
                type='button'
                onClick={handleSaveRules}
                disabled={isSavingRules}
              >
                {isSavingRules ? "Saving Rules..." : (rulesTarget?.type === "league" ? "Save Default Rules" : "Save Node Rules")}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* MODAL: STANDINGS & TIEBREAKER RULES */}
      <StandingsRulesModal
        isOpen={isStandingsModalOpen}
        onClose={() => setIsStandingsModalOpen(false)}
        target={standingsTarget}
        initialRuleset={activeStandingsRuleset}
        onSave={handleSaveStandingsRules}
        onApplyToAllSubnodes={standingsTarget?.type === "league" ? handleApplyStandingsRulesToAll : undefined}
      />

      {/* MODAL: MOVE TEAM TO DIVISION */}
      <Modal
        isOpen={isMoveTeamModalOpen}
        onClose={() => setIsMoveTeamModalOpen(false)}
        title={moveTargetTeam ? `Move Team: ${moveTargetTeam.name}` : `Move ${selectedEnrollmentIds.length} Teams to Division`}
        maxWidth='max-w-md'
      >
        <div className='space-y-4'>
          <p className='text-xs text-muted leading-relaxed'>
            Select the destination division within <strong className='text-text'>{activeLeagueName}</strong> to transfer {moveTargetTeam ? "this team" : "these teams"} into. All match records and schedule links will automatically update.
          </p>

          <div>
            <div className='flex items-center justify-between mb-1'>
              <label className='block text-xs font-bold text-text'>
                Destination Division in {activeLeagueName}
              </label>
              <span className='text-[10px] uppercase font-bold text-primary tracking-wider'>
                Scoped to Competition
              </span>
            </div>
            {scopedDestinationNodeOptions.length > 0 ? (
              <Select
                value={targetDestinationNodeId}
                onChange={(e: any) => setTargetDestinationNodeId(e.target.value)}
                options={[
                  { value: "", label: "-- Select Target Division --" },
                  ...scopedDestinationNodeOptions.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  })),
                ]}
              />
            ) : (
              <div className='p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-400 flex items-center gap-2'>
                <AlertCircle size={14} className='shrink-0' />
                <span>No other divisions exist in this competition yet. Please create a sub-node division first.</span>
              </div>
            )}
          </div>

          <div className='flex justify-end gap-2 pt-3 border-t border-border'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setIsMoveTeamModalOpen(false)}
              disabled={isMovingTeams}
            >
              Cancel
            </Button>
            <Button
              type='button'
              variant='primary'
              size='sm'
              onClick={handleExecuteMoveTeams}
              disabled={isMovingTeams || !targetDestinationNodeId || scopedDestinationNodeOptions.length === 0}
              isLoading={isMovingTeams}
            >
              {isMovingTeams ? "Moving..." : "Confirm Move"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* DIALOG: DELETE NODE CONFIRM */}
      <Dialog
        isOpen={isDeleteNodeOpen}
        onClose={() => setIsDeleteNodeOpen(false)}
        title='Confirm Node Deletion'
        message={`Are you sure you want to delete "${deleteItem?.name}"?\nThis action will also delete all sub-divisions/descendant nodes and team enrollments under it. This cannot be undone.`}
        type='warning'
        confirmText='Delete Node'
        cancelText='Cancel'
        onConfirm={handleDeleteNodeConfirm}
      />
    </div>
  );
}
