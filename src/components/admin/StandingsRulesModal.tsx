"use client";

import React, { useState, useEffect } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Checkbox from "@/components/ui/Checkbox";
import {
  StandingsRuleset,
  TieBreakerRuleConfig,
  TieBreakerCriterionType,
  STANDINGS_PRESETS,
  ThreePlusTeamH2HPolicy,
  MultiTeamResolutionMode,
  AdvancementZoneConfig,
} from "@/lib/types/standings";
import {
  Trophy,
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  Sparkles,
  ShieldAlert,
  HelpCircle,
  Copy,
} from "lucide-react";

interface StandingsRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: {
    type: "league" | "node";
    id: number;
    name: string;
    leagueId?: number;
    inheritedFromName?: string;
  } | null;
  initialRuleset?: StandingsRuleset | null;
  onSave: (ruleset: StandingsRuleset) => Promise<void>;
  onApplyToAllSubnodes?: (ruleset: StandingsRuleset) => Promise<void>;
}

const CRITERION_OPTIONS: { value: TieBreakerCriterionType; label: string }[] = [
  { value: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
  { value: "HEAD_TO_HEAD_GD", label: "Head-to-Head Goal Difference" },
  { value: "HEAD_TO_HEAD_GOALS_FOR", label: "Head-to-Head Goals Scored" },
  { value: "HEAD_TO_HEAD_AWAY_GOALS", label: "Head-to-Head Away Goals" },
  { value: "COMMON_OPPONENTS_GD", label: "Goal Difference vs Common Opponents" },
  { value: "COMMON_OPPONENTS_POINTS", label: "Points vs Common Opponents" },
  { value: "COMMON_OPPONENTS_GOALS_FOR", label: "Goals Scored vs Common Opponents" },
  { value: "GOAL_DIFFERENTIAL", label: "Goal Differential (GD)" },
  { value: "GOALS_FOR", label: "Goals Scored (GF)" },
  { value: "FEWEST_GOALS_AGAINST", label: "Fewest Goals Conceded (GA)" },
  { value: "TOTAL_WINS", label: "Total Wins (All Match Types)" },
  { value: "REGULATION_WINS", label: "Regulation Wins Only" },
  { value: "POINTS_PER_GAME", label: "Points Per Game (PPG Ratio)" },
  { value: "DISCIPLINARY_POINTS", label: "Fair Play / Fewest Card Points" },
  { value: "COIN_TOSS_OR_DRAW", label: "Random Draw / Coin Toss" },
];

export default function StandingsRulesModal({
  isOpen,
  onClose,
  target,
  initialRuleset,
  onSave,
  onApplyToAllSubnodes,
}: StandingsRulesModalProps) {
  const [ruleset, setRuleset] = useState<StandingsRuleset>(
    initialRuleset || STANDINGS_PRESETS.STANDARD_DEFAULT || STANDINGS_PRESETS.FIFA_STANDARD,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isApplyingAll, setIsApplyingAll] = useState(false);
  const [newCriterion, setNewCriterion] = useState<TieBreakerCriterionType>("GOAL_DIFFERENTIAL");

  useEffect(() => {
    if (initialRuleset) {
      setRuleset(initialRuleset);
    } else {
      setRuleset(STANDINGS_PRESETS.STANDARD_DEFAULT || STANDINGS_PRESETS.FIFA_STANDARD);
    }
  }, [initialRuleset, isOpen]);

  if (!isOpen || !target) return null;

  const handleLoadPreset = (presetKey: string) => {
    const selected = STANDINGS_PRESETS[presetKey];
    if (selected) {
      setRuleset(JSON.parse(JSON.stringify(selected)));
    }
  };

  const handleMoveRule = (index: number, direction: "up" | "down") => {
    const pipeline = [...ruleset.tieBreakerPipeline];
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= pipeline.length) return;

    const temp = pipeline[index];
    pipeline[index] = pipeline[targetIdx];
    pipeline[targetIdx] = temp;

    setRuleset({ ...ruleset, tieBreakerPipeline: pipeline });
  };

  const handleRemoveRule = (index: number) => {
    const pipeline = ruleset.tieBreakerPipeline.filter((_, i) => i !== index);
    setRuleset({ ...ruleset, tieBreakerPipeline: pipeline });
  };

  const handleAddRule = () => {
    const option = CRITERION_OPTIONS.find((o) => o.value === newCriterion);
    const newRule: TieBreakerRuleConfig = {
      id: `tb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      criterion: newCriterion,
      label: option?.label || newCriterion,
      maxPerGame: null,
      scope: "ALL_MATCHES",
    };
    setRuleset({
      ...ruleset,
      tieBreakerPipeline: [...ruleset.tieBreakerPipeline, newRule],
    });
  };

  const handleRuleChange = (index: number, updates: Partial<TieBreakerRuleConfig>) => {
    const pipeline = [...ruleset.tieBreakerPipeline];
    pipeline[index] = { ...pipeline[index], ...updates };
    setRuleset({ ...ruleset, tieBreakerPipeline: pipeline });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      await onSave(ruleset);
      onClose();
    } catch (err) {
      console.error("Failed to save standings ruleset:", err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyToAll = async () => {
    if (!onApplyToAllSubnodes) return;
    try {
      setIsApplyingAll(true);
      await onApplyToAllSubnodes(ruleset);
      onClose();
    } catch (err) {
      console.error("Failed to apply standings ruleset to all divisions:", err);
    } finally {
      setIsApplyingAll(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Standings & Tiebreaker Rules: ${target.name}`}
      maxWidth="max-w-4xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6 max-h-[80vh] overflow-y-auto px-1 pr-2">
        {/* Preset Loader */}
        <div className="bg-surface/50 border border-border/80 rounded-lg p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Sparkles size={14} />
              <span>Load Preset Template</span>
            </span>
            <span className="text-[11px] text-muted">Overwrites current configuration with standard rules</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => handleLoadPreset("STANDARD_DEFAULT")}
              className="text-xs bg-primary/10 border-primary/40 text-primary hover:bg-primary/20"
            >
              Standard Default (3-1-0, H2H, GD)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => handleLoadPreset("FIFA_STANDARD")}
              className="text-xs hover:border-primary"
            >
              FIFA Standard (3-1-0)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => handleLoadPreset("US_YOUTH_10_POINT")}
              className="text-xs hover:border-primary"
            >
              US Youth 10-Point Tournament
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => handleLoadPreset("HIGH_SCHOOL_NFHS")}
              className="text-xs hover:border-primary"
            >
              High School (NFHS) District
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => handleLoadPreset("PRO_SHOOTOUT")}
              className="text-xs hover:border-primary"
            >
              Shootout (MLS/College 3-2-1-0)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => handleLoadPreset("POINTS_PER_GAME_UNBALANCED")}
              className="text-xs hover:border-primary"
            >
              Points Per Game (PPG)
            </Button>
          </div>
        </div>

        {/* Section 1: Points System */}
        <div className="border border-border/80 rounded-lg p-4 bg-background/50 space-y-4">
          <h3 className="text-sm font-bold text-text uppercase tracking-wider flex items-center gap-2">
            <Trophy size={16} className="text-primary" />
            <span>Match Point Values & Bonuses</span>
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Input
              type="number"
              label="Win Points"
              value={ruleset.pointSystem.winPoints}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: { ...ruleset.pointSystem, winPoints: Number(e.target.value) || 0 },
                })
              }
            />
            <Input
              type="number"
              label="Draw / Tie Points"
              value={ruleset.pointSystem.drawPoints}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: { ...ruleset.pointSystem, drawPoints: Number(e.target.value) || 0 },
                })
              }
            />
            <Input
              type="number"
              label="Loss Points"
              value={ruleset.pointSystem.lossPoints}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: { ...ruleset.pointSystem, lossPoints: Number(e.target.value) || 0 },
                })
              }
            />
            <Select
              label="Primary Rank Metric"
              value={ruleset.rankingMethod}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                setRuleset({
                  ...ruleset,
                  rankingMethod: e.target.value as "TOTAL_POINTS" | "POINTS_PER_GAME",
                })
              }
              options={[
                { value: "TOTAL_POINTS", label: "Total Points" },
                { value: "POINTS_PER_GAME", label: "Points Per Game (PPG)" },
              ]}
            />
          </div>

          {/* Overtime & PK Points */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/40">
            <Input
              type="number"
              label="PK Win Points"
              placeholder="e.g. 2"
              value={ruleset.pointSystem.pkWinPoints ?? ""}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: {
                    ...ruleset.pointSystem,
                    pkWinPoints: e.target.value ? Number(e.target.value) : null,
                  },
                })
              }
            />
            <Input
              type="number"
              label="PK Loss Points"
              placeholder="e.g. 1"
              value={ruleset.pointSystem.pkLossPoints ?? ""}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: {
                    ...ruleset.pointSystem,
                    pkLossPoints: e.target.value ? Number(e.target.value) : null,
                  },
                })
              }
            />
            <Input
              type="number"
              label="OT Win Points"
              placeholder="e.g. 3"
              value={ruleset.pointSystem.otWinPoints ?? ""}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: {
                    ...ruleset.pointSystem,
                    otWinPoints: e.target.value ? Number(e.target.value) : null,
                  },
                })
              }
            />
            <Input
              type="number"
              label="OT Loss Points"
              placeholder="e.g. 0"
              value={ruleset.pointSystem.otLossPoints ?? ""}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: {
                    ...ruleset.pointSystem,
                    otLossPoints: e.target.value ? Number(e.target.value) : null,
                  },
                })
              }
            />
          </div>

          {/* Bonus Points */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/40 items-end">
            <Input
              type="number"
              label="Bonus Pts Per Goal"
              placeholder="e.g. 1"
              value={ruleset.pointSystem.goalBonusPerGoal ?? 0}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: {
                    ...ruleset.pointSystem,
                    goalBonusPerGoal: Number(e.target.value) || 0,
                  },
                })
              }
            />
            <Input
              type="number"
              label="Max Goal Bonus / Game"
              placeholder="e.g. 3"
              value={ruleset.pointSystem.maxGoalBonusPerGame ?? ""}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  pointSystem: {
                    ...ruleset.pointSystem,
                    maxGoalBonusPerGame: e.target.value ? Number(e.target.value) : null,
                  },
                })
              }
            />
            <div className="space-y-1.5">
              <Input
                type="number"
                label="Shutout Bonus Pts"
                placeholder="e.g. 1"
                value={ruleset.pointSystem.shutoutBonusPoints ?? 0}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRuleset({
                    ...ruleset,
                    pointSystem: {
                      ...ruleset.pointSystem,
                      shutoutBonusPoints: Number(e.target.value) || 0,
                    },
                  })
                }
              />
              <div className="pt-1">
                <Checkbox
                  id="requireWinForShutout"
                  label="Only on Shutout Wins (no 0-0)"
                  checked={Boolean(ruleset.pointSystem.requireWinForShutout)}
                  onChange={(checked: boolean) =>
                    setRuleset({
                      ...ruleset,
                      pointSystem: {
                        ...ruleset.pointSystem,
                        requireWinForShutout: checked,
                      },
                    })
                  }
                />
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Multi-Team 3+ Tiebreaker Policy */}
        <div className="border border-border/80 rounded-lg p-4 bg-background/50 space-y-4">
          <h3 className="text-sm font-bold text-text uppercase tracking-wider flex items-center gap-2">
            <HelpCircle size={16} className="text-primary" />
            <span>Multi-Team (3+ Teams) Tie Resolution Policies</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Select
                label="Head-to-Head when 3+ Teams Tied"
                value={ruleset.threePlusTeamH2H}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setRuleset({
                    ...ruleset,
                    threePlusTeamH2H: e.target.value as ThreePlusTeamH2HPolicy,
                  })
                }
                options={[
                  {
                    value: "REQUIRE_COMPLETE_ROUND_ROBIN",
                    label: "Require Complete Round Robin (Skip if not all played)",
                  },
                  {
                    value: "COMPLETELY_ELIMINATE_H2H",
                    label: "Completely Eliminate H2H (Proceed directly to GD/GA)",
                  },
                  {
                    value: "USE_AVAILABLE_GAMES",
                    label: "Use Any Available Head-to-Head Games",
                  },
                ]}
              />
              <p className="text-[11px] text-muted mt-1 leading-relaxed">
                Some tournaments strictly discard Head-to-Head as soon as 3 or more teams are tied on points.
              </p>
            </div>

            <div>
              <Select
                label="Procedure After Separation Occurs"
                value={ruleset.multiTeamResolution}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setRuleset({
                    ...ruleset,
                    multiTeamResolution: e.target.value as MultiTeamResolutionMode,
                  })
                }
                options={[
                  {
                    value: "CASCADE_AND_RESTART",
                    label: "Restart from Rule 1 for Remaining Tied Teams",
                  },
                  {
                    value: "CONTINUOUS_PIPELINE",
                    label: "Continuous Pipeline (Never restart earlier rules)",
                  },
                ]}
              />
              <p className="text-[11px] text-muted mt-1 leading-relaxed">
                US Youth & High School restart from H2H once a team breaks out; FIFA/UEFA proceed continuously down the pipeline.
              </p>
            </div>
          </div>
        </div>

        {/* Section 3: Ordered Tie-Breaker Pipeline */}
        <div className="border border-border/80 rounded-lg p-4 bg-background/50 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-text uppercase tracking-wider flex items-center gap-2">
              <ShieldAlert size={16} className="text-primary" />
              <span>Configurable Tie-Breaker Priority Pipeline</span>
            </h3>
            <span className="text-xs text-muted font-semibold">
              {ruleset.tieBreakerPipeline.length} Criteria Configured
            </span>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Evaluated strictly in order from top to bottom. Each individual criterion can independently specify its own per-game cap (e.g. capped at +4 early, uncapped later).
          </p>

          <div className="space-y-2">
            {ruleset.tieBreakerPipeline.map((rule, index) => (
              <div
                key={rule.id}
                className="flex items-center gap-2 bg-surface/70 border border-border/70 rounded-md p-2.5 text-xs transition-colors hover:border-primary/40"
              >
                {/* Priority Badge */}
                <span className="w-6 h-6 flex items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-xs shrink-0">
                  {index + 1}
                </span>

                {/* Criterion Name */}
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-text truncate">
                    {rule.label || rule.criterion}
                  </div>
                  <div className="text-[10px] text-muted flex items-center gap-2 mt-0.5">
                    <span>Scope: {rule.scope || "ALL_MATCHES"}</span>
                    {rule.maxPerGame ? (
                      <span className="text-primary font-semibold">Capped at max +{rule.maxPerGame}/game</span>
                    ) : (
                      <span>Uncapped</span>
                    )}
                  </div>
                </div>

                {/* Per-Game Cap Input */}
                <div className="w-24 shrink-0">
                  <Input
                    type="number"
                    placeholder="Cap (e.g. 4)"
                    size="sm"
                    value={rule.maxPerGame ?? ""}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      handleRuleChange(index, {
                        maxPerGame: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>

                {/* Scope Selector */}
                <div className="w-32 shrink-0">
                  <Select
                    size="sm"
                    value={rule.scope || "ALL_MATCHES"}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                      handleRuleChange(index, {
                        scope: e.target.value as "ALL_MATCHES" | "DIVISION_ONLY" | "COMMON_OPPONENTS_ONLY",
                      })
                    }
                    options={[
                      { value: "ALL_MATCHES", label: "All Games" },
                      { value: "DIVISION_ONLY", label: "Division Only" },
                      { value: "COMMON_OPPONENTS_ONLY", label: "Common Opponents" },
                    ]}
                  />
                </div>

                {/* Up/Down buttons */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMoveRule(index, "up")}
                    disabled={index === 0}
                    className="p-1 text-muted hover:text-text disabled:opacity-30 rounded hover:bg-background/50 cursor-pointer"
                    title="Move Up"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveRule(index, "down")}
                    disabled={index === ruleset.tieBreakerPipeline.length - 1}
                    className="p-1 text-muted hover:text-text disabled:opacity-30 rounded hover:bg-background/50 cursor-pointer"
                    title="Move Down"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveRule(index)}
                    className="p-1 text-danger/80 hover:text-danger rounded hover:bg-background/50 cursor-pointer ml-1"
                    title="Delete Rule"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Add Rule Form */}
          <div className="flex items-center gap-2 pt-2 border-t border-border/40">
            <div className="flex-1">
              <Select
                value={newCriterion}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setNewCriterion(e.target.value as TieBreakerCriterionType)
                }
                options={CRITERION_OPTIONS}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddRule}
              className="inline-flex items-center gap-1 text-xs"
            >
              <Plus size={14} />
              <span>Add Criterion</span>
            </Button>
          </div>
        </div>

        {/* Section 4: Advancement & Playoff Qualification */}
        <div className="border border-border/80 rounded-lg p-4 bg-background/50 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-text uppercase tracking-wider flex items-center gap-2">
              <Trophy size={16} className="text-emerald-400" />
              <span>Advancement & Playoff Qualification</span>
            </h3>
            <span className="text-[11px] text-muted">Controls who advances to finals, playoffs, or next stage</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <Input
              type="number"
              label="Direct Qualifiers (Advancing Spots)"
              placeholder="e.g. 1 or 2"
              value={ruleset.directQualifiersPerGroup ?? 1}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setRuleset({
                  ...ruleset,
                  directQualifiersPerGroup: Math.max(1, Number(e.target.value) || 1),
                })
              }
            />

            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-semibold text-muted block">Quick Advancement Presets</label>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setRuleset({
                      ...ruleset,
                      directQualifiersPerGroup: 1,
                      advancementZones: [
                        { id: "zone_adv_1", name: "Advances to Final / Championship", color: "emerald", startRank: 1, endRank: 1, type: "DIRECT_QUALIFICATION" }
                      ]
                    });
                  }}
                  className="text-xs"
                >
                  Top 1 Advances (Finals)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setRuleset({
                      ...ruleset,
                      directQualifiersPerGroup: 2,
                      advancementZones: [
                        { id: "zone_adv_1", name: "Advances to Playoff / Semis", color: "emerald", startRank: 1, endRank: 2, type: "DIRECT_QUALIFICATION" }
                      ]
                    });
                  }}
                  className="text-xs"
                >
                  Top 2 Advance (Playoffs)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setRuleset({
                      ...ruleset,
                      directQualifiersPerGroup: 1,
                      advancementZones: [
                        { id: "zone_adv_1", name: "Championship Final", color: "emerald", startRank: 1, endRank: 1, type: "DIRECT_QUALIFICATION" },
                        { id: "zone_adv_2", name: "3rd Place Match", color: "blue", startRank: 2, endRank: 2, type: "WILDCARD" }
                      ]
                    });
                  }}
                  className="text-xs"
                >
                  1st Final, 2nd 3rd-Place
                </Button>
              </div>
            </div>
          </div>

          {/* Advancement Zones List */}
          <div className="space-y-2 pt-2 border-t border-border/40">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-text uppercase tracking-wider">Custom Advancement Zones</span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  const zones = ruleset.advancementZones ? [...ruleset.advancementZones] : [];
                  const nextRank = zones.length > 0 ? zones[zones.length - 1].endRank + 1 : 1;
                  zones.push({
                    id: `zone_${Date.now()}`,
                    name: `Stage ${zones.length + 1}`,
                    color: "emerald",
                    startRank: nextRank,
                    endRank: nextRank,
                    type: "DIRECT_QUALIFICATION",
                  });
                  setRuleset({ ...ruleset, advancementZones: zones });
                }}
                className="text-xs inline-flex items-center gap-1"
              >
                <Plus size={12} />
                <span>Add Zone</span>
              </Button>
            </div>

            {(!ruleset.advancementZones || ruleset.advancementZones.length === 0) ? (
              <p className="text-xs text-muted py-2 text-center bg-surface/30 rounded border border-border/50">
                Top {ruleset.directQualifiersPerGroup ?? 1} team(s) advance directly. Add custom zones for multi-flight or consolation playoffs.
              </p>
            ) : (
              <div className="space-y-1.5">
                {ruleset.advancementZones.map((zone, zIdx) => (
                  <div key={zone.id || zIdx} className="flex flex-wrap items-center gap-2 p-2 rounded bg-surface/40 border border-border/60 text-xs">
                    <span className="font-bold text-muted w-12 shrink-0">Rank</span>
                    <input
                      type="number"
                      min={1}
                      value={zone.startRank}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        const zones = [...(ruleset.advancementZones || [])];
                        zones[zIdx] = { ...zones[zIdx], startRank: val };
                        setRuleset({ ...ruleset, advancementZones: zones });
                      }}
                      className="w-14 px-2 py-1 bg-background border border-border rounded text-center text-xs font-bold"
                    />
                    <span className="text-muted">to</span>
                    <input
                      type="number"
                      min={1}
                      value={zone.endRank}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        const zones = [...(ruleset.advancementZones || [])];
                        zones[zIdx] = { ...zones[zIdx], endRank: val };
                        setRuleset({ ...ruleset, advancementZones: zones });
                      }}
                      className="w-14 px-2 py-1 bg-background border border-border rounded text-center text-xs font-bold"
                    />

                    <input
                      type="text"
                      placeholder="Zone name (e.g. Championship)"
                      value={zone.name}
                      onChange={(e) => {
                        const zones = [...(ruleset.advancementZones || [])];
                        zones[zIdx] = { ...zones[zIdx], name: e.target.value };
                        setRuleset({ ...ruleset, advancementZones: zones });
                      }}
                      className="flex-1 min-w-[120px] px-2 py-1 bg-background border border-border rounded text-xs"
                    />

                    <select
                      value={zone.color}
                      onChange={(e) => {
                        const zones = [...(ruleset.advancementZones || [])];
                        zones[zIdx] = { ...zones[zIdx], color: e.target.value as any };
                        setRuleset({ ...ruleset, advancementZones: zones });
                      }}
                      className="px-2 py-1 bg-background border border-border rounded text-xs font-semibold"
                    >
                      <option value="emerald">Green (Qualify)</option>
                      <option value="blue">Blue (Playoffs)</option>
                      <option value="amber">Amber (Consolation)</option>
                      <option value="rose">Rose (Relegation)</option>
                      <option value="purple">Purple (Special)</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        const zones = (ruleset.advancementZones || []).filter((_, i) => i !== zIdx);
                        setRuleset({ ...ruleset, advancementZones: zones });
                      }}
                      className="p-1 text-danger hover:bg-danger/10 rounded"
                      title="Remove Zone"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-border/80">
          <div>
            {target.type === "league" && onApplyToAllSubnodes && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplyToAll}
                disabled={isSaving || isApplyingAll}
                className="text-xs border-amber-500/40 text-amber-500 hover:bg-amber-500/10 inline-flex items-center gap-1.5"
              >
                <Copy size={13} />
                <span>{isApplyingAll ? "Applying..." : "Apply to All Divisions in League"}</span>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSaving || isApplyingAll}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSaving || isApplyingAll}
              isLoading={isSaving}
            >
              {isSaving ? "Saving..." : "Save Standings Rules"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
