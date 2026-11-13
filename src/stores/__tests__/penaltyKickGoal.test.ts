import { describe, it, expect, beforeEach } from "vitest";
import useGameStore from "../gameStore";

describe("Penalty Kick Goal Handling in gameStore", () => {
  beforeEach(() => {
    useGameStore.setState({
      game: {
        id: 100,
        game_id: 100,
        isHome: true,
        home_team_season_id: 10,
        away_team_season_id: 20,
        goalsFor: 0,
        goalsAgainst: 0,
        gameEventsPenalties: [],
        gameEventsMajor: [],
        gameEventsGoals: [],
        playerActions: [],
        currentPeriodIndex: 0,
      } as any,
    });
  });

  it("correctly adds penalty kick goal optimistically and increments score", () => {
    const tempPkId = "temp_pk_123";
    const tempMajorId = "temp_major_123";
    const tempGoalId = "temp_goal_123";

    useGameStore.getState().addPenaltyEvent(
      {
        id: tempPkId,
        major_event_id: tempMajorId,
        team_season_id: 10,
        shooter_player_game_id: 5,
        outcome: "goal",
      } as any,
      {
        id: tempMajorId,
        game_id: 100,
        period: 1,
        event_type: "penalty",
        game_time: 300,
        clock_should_run: 1,
        details: "Penalty Kick (GOAL)",
      } as any,
      {
        id: tempGoalId,
        major_event_id: tempMajorId,
        team_season_id: 10,
        scorer_player_game_id: 5,
        goal_types: JSON.stringify(["penalty_kick"]),
        game_time: 300,
        period: 1,
      } as any
    );

    const game = useGameStore.getState().game;
    expect(game?.goalsFor).toBe(1);
    expect(game?.goalsAgainst).toBe(0);
    expect(game?.gameEventsPenalties.length).toBe(1);
    expect(game?.gameEventsMajor.length).toBe(1);
    expect(game?.gameEventsGoals.length).toBe(1);
    expect(game?.gameEventsGoals[0].id).toBe(tempGoalId);
  });

  it("replaces optimistic PK goal and major IDs with real database IDs", () => {
    const tempPkId = "temp_pk_123";
    const tempMajorId = "temp_major_123";
    const tempGoalId = "temp_goal_123";

    useGameStore.getState().addPenaltyEvent(
      {
        id: tempPkId,
        major_event_id: tempMajorId,
        team_season_id: 10,
        shooter_player_game_id: 5,
        outcome: "goal",
      } as any,
      {
        id: tempMajorId,
        game_id: 100,
        period: 1,
        event_type: "penalty",
        game_time: 300,
        clock_should_run: 1,
        details: "Penalty Kick (GOAL)",
      } as any,
      {
        id: tempGoalId,
        major_event_id: tempMajorId,
        team_season_id: 10,
        scorer_player_game_id: 5,
        goal_types: JSON.stringify(["penalty_kick"]),
        game_time: 300,
        period: 1,
      } as any
    );

    useGameStore.getState().replacePenaltyEvent(
      tempPkId,
      {
        id: 501,
        penalty_id: 501,
        major_event_id: 801,
        team_season_id: 10,
        shooter_player_game_id: 5,
        outcome: "goal",
        goal_id: 601,
      } as any,
      tempMajorId,
      {
        id: 801,
        game_id: 100,
        period: 1,
        event_type: "penalty",
        game_time: 300,
        clock_should_run: 1,
        details: "Penalty Kick (GOAL)",
      } as any,
      tempGoalId,
      {
        id: 601,
        goal_id: 601,
        major_event_id: 801,
        team_season_id: 10,
        scorer_player_game_id: 5,
        goal_types: JSON.stringify(["penalty_kick"]),
      } as any
    );

    const updatedGame = useGameStore.getState().game;
    expect(updatedGame?.gameEventsPenalties[0].id).toBe(501);
    expect(updatedGame?.gameEventsPenalties[0].goal_id).toBe(601);
    expect(updatedGame?.gameEventsMajor[0].id).toBe(801);
    expect(updatedGame?.gameEventsGoals[0].id).toBe(601);
    expect(updatedGame?.gameEventsGoals[0].game_time).toBe(300);
    expect(updatedGame?.gameEventsGoals[0].period).toBe(1);
    expect(updatedGame?.goalsFor).toBe(1);
  });

  it("removes PK event and associated goal, decrementing score", () => {
    useGameStore.setState({
      game: {
        id: 100,
        game_id: 100,
        isHome: true,
        home_team_season_id: 10,
        away_team_season_id: 20,
        goalsFor: 1,
        goalsAgainst: 0,
        gameEventsPenalties: [
          { id: 501, major_event_id: 801, team_season_id: 10, goal_id: 601 } as any,
        ],
        gameEventsMajor: [
          { id: 801, game_id: 100, event_type: "penalty" } as any,
        ],
        gameEventsGoals: [
          { id: 601, major_event_id: 801, team_season_id: 10 } as any,
        ],
      } as any,
    });

    useGameStore.getState().removePenaltyEvent(501, 801, 601);

    const game = useGameStore.getState().game;
    expect(game?.gameEventsPenalties.length).toBe(0);
    expect(game?.gameEventsMajor.length).toBe(0);
    expect(game?.gameEventsGoals.length).toBe(0);
    expect(game?.goalsFor).toBe(0);
  });
});
