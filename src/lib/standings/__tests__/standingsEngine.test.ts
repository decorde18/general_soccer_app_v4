import { describe, it, expect } from "vitest";
import { calculateStandings } from "../standingsEngine";
import {
  StandingsTeamInput,
  StandingsGameInput,
  StandingsRuleset,
  STANDINGS_PRESETS,
} from "@/lib/types/standings";

describe("Standings Engine - Core Calculations & Tiebreakers", () => {
  const teams: StandingsTeamInput[] = [
    { teamId: 1, teamName: "Arsenal", clubName: "North London" },
    { teamId: 2, teamName: "Chelsea", clubName: "West London" },
    { teamId: 3, teamName: "Liverpool", clubName: "Merseyside" },
    { teamId: 4, teamName: "Tottenham", clubName: "North London" },
  ];

  it("calculates basic 3-1-0 standings with no ties correctly", () => {
    const games: StandingsGameInput[] = [
      { id: 101, homeTeamId: 1, awayTeamId: 2, homeScore: 2, awayScore: 0, status: "completed" }, // Arsenal 3pts, Chelsea 0
      { id: 102, homeTeamId: 3, awayTeamId: 4, homeScore: 1, awayScore: 1, status: "completed" }, // Liverpool 1pt, Spurs 1pt
    ];

    const result = calculateStandings(teams, games, STANDINGS_PRESETS.FIFA_STANDARD);

    expect(result.rows[0].teamName).toBe("Arsenal");
    expect(result.rows[0].points).toBe(3);
    expect(result.rows[0].wins).toBe(1);
    expect(result.rows[0].goalsFor).toBe(2);
    expect(result.rows[0].goalsAgainst).toBe(0);
    expect(result.rows[0].goalDifference).toBe(2);

    expect(result.rows[1].points).toBe(1);
    expect(result.rows[2].points).toBe(1);
    expect(result.rows[3].points).toBe(0);
  });

  it("resolves direct 2-team head-to-head tiebreaker", () => {
    // Team 1 and Team 2 both have 3 points.
    // Team 1 beat Team 2 directly (2-1).
    // Team 1 lost to Team 3 (0-1).
    // Team 2 beat Team 3 (3-0).
    // Notice Team 2 has a better GD (+2 vs 0), but ruleset prioritizes Head-to-Head!
    const customH2HFirst: StandingsRuleset = {
      ...STANDINGS_PRESETS.FIFA_STANDARD,
      tieBreakerPipeline: [
        { id: "tb_h2h", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
        { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Difference" },
      ],
    };

    const games: StandingsGameInput[] = [
      { id: 1, homeTeamId: 1, awayTeamId: 2, homeScore: 2, awayScore: 1, status: "completed" }, // 1 beats 2
      { id: 2, homeTeamId: 3, awayTeamId: 1, homeScore: 1, awayScore: 0, status: "completed" }, // 3 beats 1
      { id: 3, homeTeamId: 2, awayTeamId: 3, homeScore: 3, awayScore: 0, status: "completed" }, // 2 beats 3
    ];

    const result = calculateStandings([teams[0], teams[1], teams[2]], games, customH2HFirst);

    // All 3 teams have 3 points (1 win, 1 loss each)
    // Between the 3, it's circular: 1 beat 2, 2 beat 3, 3 beat 1.
    // In complete round robin with circular H2H (each has 3 H2H points), it moves to GD:
    // Team 2 GD = +2 (4 GF, 2 GA)
    // Team 1 GD = 0 (2 GF, 2 GA)
    // Team 3 GD = -2 (1 GF, 3 GA)
    expect(result.rows[0].teamName).toBe("Chelsea");
    expect(result.rows[1].teamName).toBe("Arsenal");
    expect(result.rows[2].teamName).toBe("Liverpool");
  });

  it("resolves 3-team circular tie with CASCADE_AND_RESTART", () => {
    // 3 teams: A (1), B (2), C (3) all tied on 6 points (2 wins, 1 loss each)
    // Between A, B, C:
    //   A beat B (1-0)
    //   B beat C (1-0)
    //   C beat A (1-0)
    //   -> Head-to-Head is circular (1 win, 1 loss, 0 GD, 1 GF each).
    // Against outside team D (4):
    //   B beat D 3-0 (Chelsea overall GD = +3) -> Seed #1!
    //   A beat D 1-0 (Arsenal overall GD = +1)
    //   C beat D 1-0 (Liverpool overall GD = +1)
    // Chelsea separates into Seed #1 via Goal Difference (+3).
    // Remaining tied group is Arsenal and Liverpool (both have 6 pts and +1 GD).
    // Under CASCADE_AND_RESTART:
    // The tie between Arsenal and Liverpool RESTARTS from Criterion 1 (Head-to-Head):
    // Between Liverpool and Arsenal, Liverpool beat Arsenal (1-0)!
    // Therefore, Liverpool wins direct H2H over Arsenal and claims Seed #2, with Arsenal #3!
    const cascadeRuleset: StandingsRuleset = {
      ...STANDINGS_PRESETS.FIFA_STANDARD,
      multiTeamResolution: "CASCADE_AND_RESTART",
      threePlusTeamH2H: "REQUIRE_COMPLETE_ROUND_ROBIN",
      tieBreakerPipeline: [
        { id: "tb_h2h", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
        { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential" },
      ],
    };

    const games: StandingsGameInput[] = [
      { id: 1, homeTeamId: 1, awayTeamId: 2, homeScore: 1, awayScore: 0, status: "completed" }, // A beats B
      { id: 2, homeTeamId: 2, awayTeamId: 3, homeScore: 1, awayScore: 0, status: "completed" }, // B beats C
      { id: 3, homeTeamId: 3, awayTeamId: 1, homeScore: 1, awayScore: 0, status: "completed" }, // C beats A
      { id: 4, homeTeamId: 2, awayTeamId: 4, homeScore: 3, awayScore: 0, status: "completed" }, // B beats D 3-0
      { id: 5, homeTeamId: 1, awayTeamId: 4, homeScore: 1, awayScore: 0, status: "completed" }, // A beats D 1-0
      { id: 6, homeTeamId: 3, awayTeamId: 4, homeScore: 1, awayScore: 0, status: "completed" }, // C beats D 1-0
    ];

    const result = calculateStandings([teams[0], teams[1], teams[2]], games, cascadeRuleset);

    expect(result.rows[0].teamName).toBe("Chelsea"); // #1 via Goal Diff (+3)
    expect(result.rows[1].teamName).toBe("Liverpool"); // #2 via restarted H2H (Liverpool beat Arsenal 1-0)
    expect(result.rows[2].teamName).toBe("Arsenal"); // #3
    expect(result.rows[1].tiebreakerReason).toContain("Head-to-Head Points");
  });

  it("completely eliminates Head-to-Head when 3+ teams are tied if configured", () => {
    // 3 teams: A (1), B (2), C (3)
    // Rule policy: COMPLETELY_ELIMINATE_H2H
    // Criterion 1 is H2H, but should be bypassed immediately because 3 teams are tied!
    // Criterion 2 is Goal Differential:
    //   A has +5 GD
    //   B has +3 GD
    //   C has +1 GD
    const eliminateH2HRuleset: StandingsRuleset = {
      ...STANDINGS_PRESETS.FIFA_STANDARD,
      threePlusTeamH2H: "COMPLETELY_ELIMINATE_H2H",
      tieBreakerPipeline: [
        { id: "tb_h2h", criterion: "HEAD_TO_HEAD_POINTS", label: "Head-to-Head Points" },
        { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential" },
      ],
    };

    const games: StandingsGameInput[] = [
      { id: 1, homeTeamId: 1, awayTeamId: 4, homeScore: 6, awayScore: 1, status: "completed" }, // A +5 GD
      { id: 2, homeTeamId: 2, awayTeamId: 4, homeScore: 4, awayScore: 1, status: "completed" }, // B +3 GD
      { id: 3, homeTeamId: 3, awayTeamId: 4, homeScore: 2, awayScore: 1, status: "completed" }, // C +1 GD
    ];

    const result = calculateStandings([teams[0], teams[1], teams[2]], games, eliminateH2HRuleset);

    expect(result.rows[0].teamName).toBe("Arsenal");
    expect(result.rows[1].teamName).toBe("Chelsea");
    expect(result.rows[2].teamName).toBe("Liverpool");

    // Verify audit trail confirms H2H was bypassed
    const auditNotes = result.auditTrail.map((a) => a.notes).join(" ");
    expect(auditNotes).toContain("COMPLETELY_ELIMINATE_H2H");
  });

  it("supports the 10-point youth tournament scoring system with capped GD", () => {
    // US Youth 10-Point rules:
    // Win = 6 pts
    // Tie = 3 pts
    // Goal bonus = 1 pt per goal (max 3 per game)
    // Shutout win = 1 pt (0-0 draw does NOT get shutout point)
    // Max GD cap = +4 per game
    const ruleset = STANDINGS_PRESETS.US_YOUTH_10_POINT;

    const games: StandingsGameInput[] = [
      // Match 1: Arsenal wins 5-0 vs Chelsea (Clean sheet win)
      // Points: 6 (win) + 3 (capped 3 goals) + 1 (shutout win) = 10 points!
      { id: 1, homeTeamId: 1, awayTeamId: 2, homeScore: 5, awayScore: 0, status: "completed" },

      // Match 2: Liverpool ties 0-0 vs Spurs
      // Points: 3 (tie) + 0 (goals) + 0 (shutout not awarded on 0-0) = 3 points!
      { id: 2, homeTeamId: 3, awayTeamId: 4, homeScore: 0, awayScore: 0, status: "completed" },
    ];

    const result = calculateStandings(teams, games, ruleset);

    const arsenal = result.rows.find((r) => r.teamName === "Arsenal")!;
    expect(arsenal.points).toBe(10);
    expect(arsenal.bonusPoints).toBe(4); // 3 goal bonus + 1 shutout bonus
    expect(arsenal.shutouts).toBe(1);

    const liverpool = result.rows.find((r) => r.teamName === "Liverpool")!;
    expect(liverpool.points).toBe(3);
    expect(liverpool.bonusPoints).toBe(0);
    expect(liverpool.shutouts).toBe(0);
  });

  it("handles capped goal differential early and uncapped later in the pipeline", () => {
    // Team 1 wins 10-1 against Team 4 (raw diff = +9, capped +4 diff = +4)
    // Team 2 wins 4-0 against Team 4 (raw diff = +4, capped +4 diff = +4)
    // Under capped GD (max +4), both Team 1 and Team 2 have +4 GD (tied!).
    // Next tiebreaker is FEWEST_GOALS_AGAINST:
    // Team 2 allowed 0 goals, Team 1 allowed 1 goal.
    // Team 2 wins on fewest goals against!
    const cappedRuleset: StandingsRuleset = {
      ...STANDINGS_PRESETS.FIFA_STANDARD,
      tieBreakerPipeline: [
        { id: "tb_gd_cap", criterion: "GOAL_DIFFERENTIAL", label: "Capped GD", maxPerGame: 4 },
        { id: "tb_ga", criterion: "FEWEST_GOALS_AGAINST", label: "Fewest GA" },
        { id: "tb_gd_uncap", criterion: "GOAL_DIFFERENTIAL", label: "Uncapped GD", maxPerGame: null },
      ],
    };

    const games: StandingsGameInput[] = [
      { id: 1, homeTeamId: 1, awayTeamId: 4, homeScore: 10, awayScore: 1, status: "completed" },
      { id: 2, homeTeamId: 2, awayTeamId: 4, homeScore: 4, awayScore: 0, status: "completed" },
    ];

    const result = calculateStandings([teams[0], teams[1]], games, cappedRuleset);

    // Both have 3 points and +4 capped GD, but Chelsea allowed 0 goals vs Arsenal 1 goal
    expect(result.rows[0].teamName).toBe("Chelsea");
    expect(result.rows[1].teamName).toBe("Arsenal");
    expect(result.rows[0].tiebreakerReason).toContain("Fewest Goals Against (0)");
  });

  it("handles shootout points (regulation win 3, PK win 2, PK loss 1, reg loss 0)", () => {
    const ruleset = STANDINGS_PRESETS.PRO_SHOOTOUT;

    const games: StandingsGameInput[] = [
      // Arsenal vs Chelsea ends in shootout (2-2 reg, 4-3 PK for Arsenal)
      {
        id: 1,
        homeTeamId: 1,
        awayTeamId: 2,
        homeScore: 2,
        awayScore: 2,
        isShootout: true,
        shootoutHomeScore: 4,
        shootoutAwayScore: 3,
        status: "completed",
      },
    ];

    const result = calculateStandings([teams[0], teams[1]], games, ruleset);

    const arsenal = result.rows.find((r) => r.teamName === "Arsenal")!;
    const chelsea = result.rows.find((r) => r.teamName === "Chelsea")!;

    expect(arsenal.points).toBe(2); // PK Win = 2 pts
    expect(arsenal.pkWins).toBe(1);

    expect(chelsea.points).toBe(1); // PK Loss = 1 pt
    expect(chelsea.pkLosses).toBe(1);
  });

  it("breaks ties using common opponents for unbalanced schedules", () => {
    // Team 1 and Team 2 are tied on 3 points.
    // Team 1 played Team 3 and Team 4.
    // Team 2 played Team 3 only.
    // Common opponent is Team 3!
    // Team 1 beat Team 3 (3-0).
    // Team 2 beat Team 3 (1-0).
    // Under COMMON_OPPONENTS_GD, Team 1 (+3) beats Team 2 (+1)!
    const commonOppRuleset: StandingsRuleset = {
      ...STANDINGS_PRESETS.FIFA_STANDARD,
      tieBreakerPipeline: [
        { id: "tb_comm", criterion: "COMMON_OPPONENTS_GD", label: "Common Opponents GD", maxPerGame: 4 },
        { id: "tb_gd", criterion: "GOAL_DIFFERENTIAL", label: "Goal Differential" },
      ],
    };

    const games: StandingsGameInput[] = [
      { id: 1, homeTeamId: 1, awayTeamId: 3, homeScore: 3, awayScore: 0, status: "completed" }, // Team 1 vs Team 3: +3
      { id: 2, homeTeamId: 2, awayTeamId: 3, homeScore: 1, awayScore: 0, status: "completed" }, // Team 2 vs Team 3: +1
      { id: 3, homeTeamId: 1, awayTeamId: 4, homeScore: 0, awayScore: 2, status: "completed" }, // Team 1 vs outside team
    ];

    const result = calculateStandings([teams[0], teams[1]], games, commonOppRuleset);

    expect(result.rows[0].teamName).toBe("Arsenal");
    expect(result.rows[1].teamName).toBe("Chelsea");
    expect(result.rows[0].tiebreakerReason).toContain("Common Opponents Goal Diff (+3)");
  });
});
