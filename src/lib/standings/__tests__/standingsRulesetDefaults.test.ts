import { describe, it, expect } from "vitest";
import { STANDINGS_PRESETS } from "@/lib/types/standings";
import { resolveStandingsRuleset } from "../resolveStandingsRuleset";

describe("Standings Ruleset Defaults & Advancement", () => {
  it("defaults to 3 points for win, 1 point for tie/draw, then H2H, then GD", () => {
    const ruleset = STANDINGS_PRESETS.STANDARD_DEFAULT;

    // Check point system: 3 for win, 1 for tie, 0 for loss
    expect(ruleset.pointSystem.winPoints).toBe(3);
    expect(ruleset.pointSystem.drawPoints).toBe(1);
    expect(ruleset.pointSystem.lossPoints).toBe(0);

    // Check tiebreaker order: Head-to-Head first, then Goal Differential
    expect(ruleset.tieBreakerPipeline[0].criterion).toBe("HEAD_TO_HEAD_POINTS");
    expect(ruleset.tieBreakerPipeline[1].criterion).toBe("GOAL_DIFFERENTIAL");
    expect(ruleset.tieBreakerPipeline[2].criterion).toBe("GOALS_FOR");
  });

  it("configures direct qualifiers and advancement zones by default", () => {
    const ruleset = STANDINGS_PRESETS.STANDARD_DEFAULT;

    expect(ruleset.directQualifiersPerGroup).toBe(1);
    expect(ruleset.advancementZones).toBeDefined();
    expect(ruleset.advancementZones?.length).toBeGreaterThan(0);
    expect(ruleset.advancementZones?.[0].startRank).toBe(1);
    expect(ruleset.advancementZones?.[0].endRank).toBe(1);
  });

  it("resolveStandingsRuleset returns standard default with 3-1-0 and H2H when unconfigured", async () => {
    const ruleset = await resolveStandingsRuleset(null, null);

    expect(ruleset.pointSystem.winPoints).toBe(3);
    expect(ruleset.pointSystem.drawPoints).toBe(1);
    expect(ruleset.tieBreakerPipeline[0].criterion).toBe("HEAD_TO_HEAD_POINTS");
    expect(ruleset.tieBreakerPipeline[1].criterion).toBe("GOAL_DIFFERENTIAL");
  });
});

