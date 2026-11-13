import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import TeamCompetitions, { TeamCompetitionSummary } from "../TeamCompetitions";

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null }),
}));

describe("TeamCompetitions", () => {
  const mockCompetitions: TeamCompetitionSummary[] = [
    {
      leagueId: 42,
      leagueName: "ECNL Girls Regional League",
      leagueNodeId: 105,
      leagueNodeName: "Ohio Valley U14",
      leagueNodeSeasonId: 210,
      isTournament: false,
      record: {
        wins: 6,
        losses: 1,
        draws: 2,
        points: 20,
      },
      position: 2,
    },
    {
      leagueId: 88,
      leagueName: "State Cup Championship",
      leagueNodeId: 301,
      leagueNodeName: "Group B",
      leagueNodeSeasonId: 402,
      isTournament: true,
      record: {
        wins: 3,
        losses: 0,
        draws: 0,
        points: 9,
      },
      position: 1,
    },
  ];

  it("renders competition cards with query strings linking to standings", () => {
    render(<TeamCompetitions competitions={mockCompetitions} teamSeasonId={999} />);

    // Check league competition card
    expect(screen.getByText("ECNL Girls Regional League")).toBeDefined();
    expect(screen.getByText("#2")).toBeDefined();
    expect(screen.getByText("6-1-2")).toBeDefined();
    expect(screen.getByText("20 pts")).toBeDefined();

    // Check link contains query strings for divisionId, nodeId, and teamSeasonId
    const links = screen.getAllByRole("link");
    const ecnlLink = links.find((l) =>
      l.getAttribute("href")?.includes("/leagues/42"),
    );
    expect(ecnlLink).toBeDefined();
    const href = ecnlLink?.getAttribute("href") || "";
    expect(href).toContain("/leagues/42");
    expect(href).toContain("divisionId=210");
    expect(href).toContain("nodeId=105");
    expect(href).toContain("teamSeasonId=999");

    // Check tournament competition card
    const tournamentLink = links.find((l) =>
      l.getAttribute("href")?.includes("/leagues/88"),
    );
    expect(tournamentLink).toBeDefined();
    const tournamentHref = tournamentLink?.getAttribute("href") || "";
    expect(tournamentHref).toContain("/leagues/88");
    expect(tournamentHref).toContain("divisionId=402");
    expect(tournamentHref).toContain("nodeId=301");
    expect(tournamentHref).toContain("teamSeasonId=999");
  });
});

