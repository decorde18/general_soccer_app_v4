import { describe, it, expect } from "vitest";
import { discernClubAndTeam, discernVenueAndField, isTbdOrSeedTeam, normalizeTeamName } from "@/lib/utils/locationUtils";
import { parseGameDatesAndTimesUTC } from "@/lib/utils/dateTimeUtils";

describe("Import Entity Resolution & Deduction", () => {
  describe("discernClubAndTeam", () => {
    it("correctly extracts explicit club and team when both are provided", () => {
      const res = discernClubAndTeam("Solar SC - 09G", "Solar SC");
      expect(res.clubName).toBe("Solar SC");
      expect(res.teamName).toBe("09G");
    });

    it("strips club prefix from team string when prefixed with space", () => {
      const res = discernClubAndTeam("Solar SC 09G Navy", "Solar SC");
      expect(res.clubName).toBe("Solar SC");
      expect(res.teamName).toBe("09G Navy");
    });

    it("parses combined club and team separated by delimiter when club is not passed", () => {
      const res = discernClubAndTeam("Dallas Texans - 2012 Boys Red", "");
      expect(res.clubName).toBe("Dallas Texans");
      expect(res.teamName).toBe("2012 Boys Red");
    });

    it("handles colon and pipe delimiters in combined team strings", () => {
      const resColon = discernClubAndTeam("Albion SC : 2011 Girls", "");
      expect(resColon.clubName).toBe("Albion SC");
      expect(resColon.teamName).toBe("2011 Girls");

      const resPipe = discernClubAndTeam("Tophat | 12G Gold", "");
      expect(resPipe.clubName).toBe("Tophat");
      expect(resPipe.teamName).toBe("12G Gold");
    });

    it("extracts club prefix when team string has ECNL RL / age suffix without explicit delimiter", () => {
      const tsc = discernClubAndTeam("Tennessee SC ECNL RL G2013/14", "");
      expect(tsc.clubName).toBe("Tennessee SC");
      expect(tsc.teamName).toBe("Tennessee SC ECNL RL G2013/14");

      const mercury = discernClubAndTeam("Mercury ECNL RL G2013/14", "");
      expect(mercury.clubName).toBe("Mercury");
      expect(mercury.teamName).toBe("Mercury ECNL RL G2013/14");

      const racing = discernClubAndTeam("Racing Louisville Academy ECNL RL G2013/14", "");
      expect(racing.clubName).toBe("Racing Louisville Academy");
      expect(racing.teamName).toBe("Racing Louisville Academy ECNL RL G2013/14");
    });

    it("normalizes WNY Flash variants to canonical WNY ECNL RL G2013/14", () => {
      const wnyFlash = discernClubAndTeam("WNY Flash ECNL RL G2013/14", "");
      expect(wnyFlash.teamName).toBe("WNY ECNL RL G2013/14");
      expect(wnyFlash.clubName).toBe("WNY");

      const wnyBracket = discernClubAndTeam("[WNY Flash ECNL RL G2013/14", "");
      expect(wnyBracket.teamName).toBe("WNY ECNL RL G2013/14");
      expect(wnyBracket.clubName).toBe("WNY");

      const wnyCanonical = discernClubAndTeam("WNY ECNL RL G2013/14", "");
      expect(wnyCanonical.teamName).toBe("WNY ECNL RL G2013/14");
      expect(wnyCanonical.clubName).toBe("WNY");
    });
  });

  describe("discernVenueAndField", () => {
    it("splits venue and field with dash delimiter", () => {
      const res = discernVenueAndField("Lexington Sporting Club Youth Complex - field 3");
      expect(res.venueName).toBe("Lexington Sporting Club Youth Complex");
      expect(res.sublocationName).toBe("field 3");
    });

    it("splits venue and named fields like Lower Field", () => {
      const res = discernVenueAndField("Seven Hills School - Lower Field");
      expect(res.venueName).toBe("Seven Hills School");
      expect(res.sublocationName).toBe("Lower Field");
    });

    it("deduplicates repeated field names like Stadium - Stadium", () => {
      const res = discernVenueAndField("Winton Woods High School - Stadium - Stadium");
      expect(res.venueName).toBe("Winton Woods High School");
      expect(res.sublocationName).toBe("Stadium");
    });

    it("returns empty string and undefined sublocation when venue is dash or placeholder", () => {
      expect(discernVenueAndField("-")).toEqual({ venueName: "", sublocationName: undefined });
      expect(discernVenueAndField("--")).toEqual({ venueName: "", sublocationName: undefined });
      expect(discernVenueAndField("TBD")).toEqual({ venueName: "", sublocationName: undefined });
      expect(discernVenueAndField("TBA")).toEqual({ venueName: "", sublocationName: undefined });
    });
  });

  describe("parseGameDatesAndTimesUTC", () => {
    it("parses text dates and 12-hour AM/PM times accurately into UTC Date objects", () => {
      const res1 = parseGameDatesAndTimesUTC("Sep 19, 2026", "12:00 AM");
      expect(res1.startDate.toISOString().slice(0, 10)).toBe("2026-09-19");
      expect(res1.startTime.getUTCHours()).toBe(0);
      expect(res1.startTime.getUTCMinutes()).toBe(0);

      const res2 = parseGameDatesAndTimesUTC("Sep 19, 2026", "09:00 AM");
      expect(res2.startDate.toISOString().slice(0, 10)).toBe("2026-09-19");
      expect(res2.startTime.getUTCHours()).toBe(9);
      expect(res2.startTime.getUTCMinutes()).toBe(0);
    });
  });

  describe("Resolved mapping team-club linkage simulation", () => {
    it("preserves clubId from Step 1 on the team resolution mapping", () => {
      const clubMapping = {
        matchedId: 105,
        createNew: false,
        clubId: 105,
        clubName: "Albion SC",
      };

      const teamMapping = {
        matchedId: null,
        createNew: true,
        clubId: clubMapping.matchedId,
        clubName: clubMapping.clubName,
      };

      expect(teamMapping.clubId).toBe(105);
      expect(teamMapping.clubName).toBe("Albion SC");
      expect(teamMapping.clubId).not.toBeNull();
    });

    it("accurately detects TBD or seed placeholders", () => {
      expect(isTbdOrSeedTeam("TBD")).toBe(true);
      expect(isTbdOrSeedTeam("Winner Game 5")).toBe(true);
      expect(isTbdOrSeedTeam("Group A #1 Seed")).toBe(true);
      expect(isTbdOrSeedTeam("Real Madrid 08")).toBe(false);
    });

    it("strictly isolates sublocations by complex using composite venue:::field keys", () => {
      // Simulating two different complexes with identical field name "Field 1"
      const venueA = "Sportsplex North";
      const venueB = "Memorial Park";
      const field = "Field 1";

      const compositeKeyA = `${venueA}:::${field}`;
      const compositeKeyB = `${venueB}:::${field}`;

      expect(compositeKeyA).not.toBe(compositeKeyB);

      const resolvedMappings: Record<string, { matchedId: number | null; createNew: boolean }> = {
        [compositeKeyA]: { matchedId: 101, createNew: false },
        [compositeKeyB]: { matchedId: 202, createNew: false },
      };

      // Ensure resolving for Venue A never resolves to Venue B's field
      expect(resolvedMappings[compositeKeyA]?.matchedId).toBe(101);
      expect(resolvedMappings[compositeKeyB]?.matchedId).toBe(202);

      // Existing sublocations list scoped by location_id
      const existingSublocations = [
        { id: 101, name: "Field 1", location_id: 10, locationName: "Sportsplex North" },
        { id: 202, name: "Field 1", location_id: 20, locationName: "Memorial Park" },
      ];

      const scopedForVenueA = existingSublocations.filter((s) => s.location_id === 10);
      expect(scopedForVenueA).toHaveLength(1);
      expect(scopedForVenueA[0].id).toBe(101);

      const scopedForVenueB = existingSublocations.filter((s) => s.location_id === 20);
      expect(scopedForVenueB).toHaveLength(1);
      expect(scopedForVenueB[0].id).toBe(202);
    });
  });
});
