import { describe, it, expect } from "vitest";
import {
  calculateStandingsProjections,
  formatOrdinal,
  formatFinishRange,
} from "../standingsProjector";

describe("Standings Projector & Clinch Engine", () => {
  describe("formatOrdinal & formatFinishRange", () => {
    it("formats ordinal numbers correctly", () => {
      expect(formatOrdinal(1)).toBe("1st");
      expect(formatOrdinal(2)).toBe("2nd");
      expect(formatOrdinal(3)).toBe("3rd");
      expect(formatOrdinal(4)).toBe("4th");
      expect(formatOrdinal(11)).toBe("11th");
      expect(formatOrdinal(12)).toBe("12th");
      expect(formatOrdinal(13)).toBe("13th");
      expect(formatOrdinal(21)).toBe("21st");
      expect(formatOrdinal(22)).toBe("22nd");
      expect(formatOrdinal(23)).toBe("23rd");
    });

    it("formats finish ranges correctly", () => {
      expect(formatFinishRange(1, 1)).toBe("1st");
      expect(formatFinishRange(1, 3)).toBe("1st - 3rd");
      expect(formatFinishRange(2, 4)).toBe("2nd - 4th");
    });
  });

  describe("calculateStandingsProjections", () => {
    it("computes bounds accurately in an active 4-team division", () => {
      const standings = [
        { teamSeasonId: 101, teamName: "Team A", points: 15, gamesPlayed: 5, rank: 1 },
        { teamSeasonId: 102, teamName: "Team B", points: 12, gamesPlayed: 5, rank: 2 },
        { teamSeasonId: 103, teamName: "Team C", points: 6, gamesPlayed: 5, rank: 3 },
        { teamSeasonId: 104, teamName: "Team D", points: 0, gamesPlayed: 5, rank: 4 },
      ];

      // 1 game remaining for each team
      const unplayed = [
        { id: 1, homeTeamSeasonId: 101, awayTeamSeasonId: 102, status: "scheduled" },
        { id: 2, homeTeamSeasonId: 103, awayTeamSeasonId: 104, status: "scheduled" },
      ];

      const projections = calculateStandingsProjections(standings, unplayed);

      // Team A: 15 pts + 3 = max 18, min 15
      const a = projections.get(101)!;
      expect(a.gamesRemaining).toBe(1);
      expect(a.maxPossiblePoints).toBe(18);
      expect(a.minPossiblePoints).toBe(15);
      expect(a.highestPossibleFinish).toBe(1);
      expect(a.lowestPossibleFinish).toBe(2);
      expect(a.finishRange).toBe("1st - 2nd");
      expect(a.clinchBadge).toBeNull();
      // Magic number vs Team B (max 15): 15 - 15 + 1 = 1 point needed
      expect(a.magicNumber).toBe(1);

      // Team B: 12 pts + 3 = max 15, min 12
      const b = projections.get(102)!;
      expect(b.maxPossiblePoints).toBe(15);
      expect(b.minPossiblePoints).toBe(12);
      expect(b.highestPossibleFinish).toBe(1);
      expect(b.lowestPossibleFinish).toBe(2);
      expect(b.finishRange).toBe("1st - 2nd");

      // Team C: 6 pts + 3 = max 9, min 6
      const c = projections.get(103)!;
      expect(c.maxPossiblePoints).toBe(9);
      expect(c.minPossiblePoints).toBe(6);
      expect(c.highestPossibleFinish).toBe(3); // Teams A (15) and B (12) already exceed 9
      expect(c.lowestPossibleFinish).toBe(3); // Team D max is 3, cannot catch 6
      expect(c.finishRange).toBe("3rd");
      expect(c.clinchBadge).toBe("e"); // Eliminated from 1st place

      // Team D: 0 pts + 3 = max 3, min 0
      const d = projections.get(104)!;
      expect(d.maxPossiblePoints).toBe(3);
      expect(d.highestPossibleFinish).toBe(4);
      expect(d.lowestPossibleFinish).toBe(4);
      expect(d.finishRange).toBe("4th");
      expect(d.clinchBadge).toBe("e");
    });

    it("correctly marks clinched division title when leader cannot be caught", () => {
      const standings = [
        { teamSeasonId: 101, teamName: "Leader", points: 21, gamesPlayed: 7, rank: 1 },
        { teamSeasonId: 102, teamName: "Chaser", points: 12, gamesPlayed: 6, rank: 2 },
        { teamSeasonId: 103, teamName: "Third", points: 9, gamesPlayed: 7, rank: 3 },
      ];

      // Chaser has 2 games remaining (max 18 points, which cannot reach 21)
      const unplayed = [
        { id: 1, homeTeamSeasonId: 102, awayTeamSeasonId: 105, status: "scheduled" },
        { id: 2, homeTeamSeasonId: 102, awayTeamSeasonId: 106, status: "scheduled" },
      ];

      const projections = calculateStandingsProjections(standings, unplayed);
      const leader = projections.get(101)!;

      expect(leader.lowestPossibleFinish).toBe(1);
      expect(leader.clinchStatus).toBe("clinched_title");
      expect(leader.clinchBadge).toBe("c-div");
      expect(leader.magicNumber).toBe(0);
      expect(leader.finishRange).toBe("1st");
    });

    it("evaluates playoff qualification when playoffSpots is specified", () => {
      const standings = [
        { teamSeasonId: 101, teamName: "Team 1", points: 18, gamesPlayed: 6, rank: 1 },
        { teamSeasonId: 102, teamName: "Team 2", points: 15, gamesPlayed: 6, rank: 2 },
        { teamSeasonId: 103, teamName: "Team 3", points: 6, gamesPlayed: 6, rank: 3 },
        { teamSeasonId: 104, teamName: "Team 4", points: 3, gamesPlayed: 6, rank: 4 },
      ];

      // 1 game left for all teams (max gain +3)
      const unplayed = [
        { id: 1, homeTeamSeasonId: 101, awayTeamSeasonId: 102, status: "scheduled" },
        { id: 2, homeTeamSeasonId: 103, awayTeamSeasonId: 104, status: "scheduled" },
      ];

      // Top 2 advance to playoffs
      const projections = calculateStandingsProjections(standings, unplayed, null, {
        playoffSpots: 2,
      });

      // Team 2: 15 pts, min 15. Teams 3 and 4 max are 9 and 6 (cannot catch 15).
      // Lowest finish for Team 2 is 2nd (<= 2) -> Clinched Playoff!
      const team2 = projections.get(102)!;
      expect(team2.lowestPossibleFinish).toBe(2);
      expect(team2.clinchBadge).toBe("c-playoff");
      expect(team2.clinchStatus).toBe("clinched_playoff");

      // Team 3: 6 pts, max 9. Cannot reach Team 2's current 15 pts.
      // Highest finish for Team 3 is 3rd (> 2) -> Eliminated from Playoffs!
      const team3 = projections.get(103)!;
      expect(team3.highestPossibleFinish).toBe(3);
      expect(team3.clinchBadge).toBe("e-playoff");
      expect(team3.clinchStatus).toBe("eliminated_playoff");
    });

    it("excludes cancelled and postponed matches from gamesRemaining", () => {
      const standings = [
        { teamSeasonId: 101, teamName: "Team A", points: 9, gamesPlayed: 3, rank: 1 },
        { teamSeasonId: 102, teamName: "Team B", points: 6, gamesPlayed: 3, rank: 2 },
      ];

      const unplayed = [
        { id: 1, homeTeamSeasonId: 101, awayTeamSeasonId: 102, status: "scheduled" },
        { id: 2, homeTeamSeasonId: 101, awayTeamSeasonId: 102, status: "cancelled" },
        { id: 3, homeTeamSeasonId: 101, awayTeamSeasonId: 102, status: "postponed" },
        { id: 4, homeTeamSeasonId: 101, awayTeamSeasonId: 102, status: "in_progress" },
      ];

      const projections = calculateStandingsProjections(standings, unplayed);
      expect(projections.get(101)!.gamesRemaining).toBe(2);
      expect(projections.get(102)!.gamesRemaining).toBe(2);
    });

    it("resolves head-to-head point collision so leader clinches Top 2 when chasers play each other", () => {
      // Team A has 15 pts (0 games left). Teams B and C each have 12 pts (1 game left, against EACH OTHER).
      // Naive math thinks both B and C can reach 15 pts -> Team A lowestFinish = 3rd.
      // Collision math knows at most ONE of B or C can reach 15 pts -> Team A lowestFinish = 2nd -> clinched Top 2!
      const standings = [
        { teamSeasonId: 101, teamName: "Team A", points: 15, gamesPlayed: 6, rank: 1 },
        { teamSeasonId: 102, teamName: "Team B", points: 12, gamesPlayed: 5, rank: 2 },
        { teamSeasonId: 103, teamName: "Team C", points: 12, gamesPlayed: 5, rank: 3 },
      ];

      const unplayed = [
        { id: 1, homeTeamSeasonId: 102, awayTeamSeasonId: 103, status: "scheduled" },
      ];

      const projections = calculateStandingsProjections(standings, unplayed, null, {
        playoffSpots: 2,
      });

      const a = projections.get(101)!;
      expect(a.lowestPossibleFinish).toBe(2);
      expect(a.finishRange).toBe("1st - 2nd");
      expect(a.clinchBadge).toBe("c-playoff");
      expect(a.clinchStatus).toBe("clinched_playoff");
    });
  });
});

