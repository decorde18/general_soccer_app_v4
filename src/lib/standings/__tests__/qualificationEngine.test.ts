import { describe, it, expect } from "vitest";
import { evaluateMultiGroupQualification } from "../qualificationEngine";
import { DEFAULT_PLAYOFF_PRESETS, PlayoffRuleset } from "@/lib/types/qualification";
import { StandingsRowOutput, StandingsGameInput } from "@/lib/types/standings";

function makeRow(
  teamId: number,
  teamName: string,
  rank: number,
  points: number,
  gp: number,
  gd: number,
  gf: number,
): StandingsRowOutput {
  return {
    rank,
    teamId,
    teamName,
    clubName: "Test Club",
    gamesPlayed: gp,
    wins: Math.floor(points / 3),
    losses: 0,
    draws: points % 3,
    regWins: 0,
    regLosses: 0,
    otWins: 0,
    otLosses: 0,
    pkWins: 0,
    pkLosses: 0,
    goalsFor: gf,
    goalsAgainst: gf - gd,
    goalDifference: gd,
    points,
    pointsPerGame: points / gp,
    bonusPoints: 0,
    shutouts: 0,
    yellowCards: 0,
    redCards: 0,
    disciplinaryPoints: 0,
  };
}

describe("Postseason Qualification & Playoff Seeding Engine", () => {
  it("resolves direct Top 2 qualifiers from Group A and Group B", () => {
    const groupA: StandingsRowOutput[] = [
      makeRow(101, "Alpha", 1, 9, 3, +5, 6),
      makeRow(102, "Beta", 2, 6, 3, +2, 4),
      makeRow(103, "Gamma", 3, 3, 3, -2, 2),
      makeRow(104, "Delta", 4, 0, 3, -5, 0),
    ];

    const groupB: StandingsRowOutput[] = [
      makeRow(201, "Epsilon", 1, 9, 3, +6, 7),
      makeRow(202, "Zeta", 2, 4, 3, 0, 3),
      makeRow(203, "Eta", 3, 3, 3, -1, 3),
      makeRow(204, "Theta", 4, 1, 3, -5, 1),
    ];

    const result = evaluateMultiGroupQualification(
      [
        { groupId: 1, groupName: "Group A", standings: groupA, games: [] },
        { groupId: 2, groupName: "Group B", standings: groupB, games: [] },
      ],
      DEFAULT_PLAYOFF_PRESETS.TOP_2_ADVANCE_CROSSOVER,
    );

    expect(result.directQualifiers).toHaveLength(4);
    expect(result.directQualifiers.map((t) => t.teamName)).toEqual([
      "Epsilon", // Overall Seed 1 (9 pts, +6 GD)
      "Alpha",   // Overall Seed 2 (9 pts, +5 GD)
      "Beta",    // Overall Seed 3 (6 pts)
      "Zeta",    // Overall Seed 4 (4 pts)
    ]);
  });

  it("normalizes unequal group sizes by dropping results against the last-place team", () => {
    // Group A has 3 teams (2 games played each)
    const groupA: StandingsRowOutput[] = [
      makeRow(101, "Team A1", 1, 6, 2, +4, 5),
      makeRow(102, "Team A2", 2, 3, 2, 0, 2),
      makeRow(103, "Team A3", 3, 0, 2, -4, 1),
    ];

    // Group B has 4 teams (3 games played each - 1 extra match)
    // Team B2 has 6 points total (beat Team B3 and beat last-place Team B4 5-0)
    const groupB: StandingsRowOutput[] = [
      makeRow(201, "Team B1", 1, 9, 3, +8, 10),
      makeRow(202, "Team B2", 2, 6, 3, +4, 7),
      makeRow(203, "Team B3", 3, 3, 3, -2, 3),
      makeRow(204, "Team B4", 4, 0, 3, -10, 0), // Last place team
    ];

    // Games for Group B
    const groupBGames: StandingsGameInput[] = [
      { id: 1, homeTeamId: 201, awayTeamId: 202, homeScore: 3, awayScore: 1, status: "completed" },
      { id: 2, homeTeamId: 202, awayTeamId: 203, homeScore: 1, awayScore: 0, status: "completed" },
      // Team B2 beat B4 (last place) 5-0
      { id: 3, homeTeamId: 202, awayTeamId: 204, homeScore: 5, awayScore: 0, status: "completed" },
    ];

    // Ruleset: Winners advance directly (1 per group), best 2nd place advances as Wildcard with DROP_LOWEST_TEAM_RESULTS
    const ruleset: PlayoffRuleset = {
      name: "Wildcard Test",
      directQualifiersPerGroup: 1,
      wildcardRule: {
        totalWildcards: 1,
        eligibleGroupRanks: [2],
        normalization: "DROP_LOWEST_TEAM_RESULTS",
        crossGroupTieBreakers: ["TOTAL_POINTS", "GOAL_DIFFERENTIAL", "GOALS_FOR"],
      },
      zones: [],
      crossoverPattern: "STANDARD_CROSSOVER",
    };

    const result = evaluateMultiGroupQualification(
      [
        { groupId: 1, groupName: "Group A", standings: groupA, games: [] },
        { groupId: 2, groupName: "Group B", standings: groupB, games: groupBGames },
      ],
      ruleset,
    );

    // Direct qualifiers are Group A1 and Group B1
    expect(result.directQualifiers.map((t) => t.teamName)).toEqual(["Team B1", "Team A1"]);

    // Wildcard comparison:
    // Team A2 has 3 points, GD 0 (2 games)
    // Team B2 had 6 points in 3 games, but dropping match vs B4 leaves:
    // Loss to B1 (1-3) and Win vs B3 (1-0) -> 3 points, GD -1 (2 games)
    // Comparing A2 (3 pts, GD 0) vs B2 (3 pts, GD -1): Team A2 wins the wildcard!
    expect(result.wildcards).toHaveLength(1);
    expect(result.wildcards[0].teamName).toBe("Team A2");
    expect(result.wildcardLeaderboard[0].teamName).toBe("Team A2");
    expect(result.wildcardLeaderboard[1].teamName).toBe("Team B2");
    expect(result.wildcardLeaderboard[1].normalizedPoints).toBe(3);
    expect(result.wildcardLeaderboard[1].normalizedGD).toBe(-1);
  });

  it("resolves bracket placeholders into advancing teams", () => {
    const groupA: StandingsRowOutput[] = [
      makeRow(101, "Arsenal", 1, 9, 3, +5, 6),
      makeRow(102, "Chelsea", 2, 6, 3, +2, 4),
    ];
    const groupB: StandingsRowOutput[] = [
      makeRow(201, "Real Madrid", 1, 9, 3, +7, 8),
      makeRow(202, "Barcelona", 2, 6, 3, +3, 5),
    ];

    const knockoutGames = [
      { id: 10, homePlaceholder: "Group A #1", awayPlaceholder: "Group B #2" },
      { id: 11, homePlaceholder: "1st Group B", awayPlaceholder: "2nd Group A" },
    ];

    const result = evaluateMultiGroupQualification(
      [
        { groupId: 1, groupName: "Group A", standings: groupA, games: [] },
        { groupId: 2, groupName: "Group B", standings: groupB, games: [] },
      ],
      DEFAULT_PLAYOFF_PRESETS.TOP_2_ADVANCE_CROSSOVER,
      knockoutGames,
    );

    expect(result.bracketResolutions).toHaveLength(2);

    // Game 10: Group A #1 (Arsenal) vs Group B #2 (Barcelona)
    expect(result.bracketResolutions![0].status).toBe("FULLY_RESOLVED");
    expect(result.bracketResolutions![0].resolvedHomeTeam?.teamName).toBe("Arsenal");
    expect(result.bracketResolutions![0].resolvedAwayTeam?.teamName).toBe("Barcelona");

    // Game 11: 1st Group B (Real Madrid) vs 2nd Group A (Chelsea)
    expect(result.bracketResolutions![1].status).toBe("FULLY_RESOLVED");
    expect(result.bracketResolutions![1].resolvedHomeTeam?.teamName).toBe("Real Madrid");
    expect(result.bracketResolutions![1].resolvedAwayTeam?.teamName).toBe("Chelsea");
  });
});

