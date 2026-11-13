import { describe, it, expect } from "vitest";
import {
  normalizeOrganizationType,
  matchesOrganizationType,
  getOrganizationTypeConfig,
  ORGANIZATION_TYPES,
} from "../organization";

describe("Organization & Program Domain Support", () => {
  it("normalizes organization types across various aliases", () => {
    // High school
    expect(normalizeOrganizationType("high_school")).toBe("high_school");
    expect(normalizeOrganizationType("hs")).toBe("high_school");
    expect(normalizeOrganizationType("High School")).toBe("high_school");
    expect(normalizeOrganizationType("interscholastic")).toBe("high_school");

    // College
    expect(normalizeOrganizationType("college")).toBe("college");
    expect(normalizeOrganizationType("University")).toBe("college");
    expect(normalizeOrganizationType("ncaa")).toBe("college");
    expect(normalizeOrganizationType("naia")).toBe("college");

    // Professional
    expect(normalizeOrganizationType("pro")).toBe("professional");
    expect(normalizeOrganizationType("Professional")).toBe("professional");
    expect(normalizeOrganizationType("mls")).toBe("professional");
    expect(normalizeOrganizationType("nwsl")).toBe("professional");

    // International
    expect(normalizeOrganizationType("international")).toBe("international");
    expect(normalizeOrganizationType("world_cup")).toBe("international");
    expect(normalizeOrganizationType("FIFA")).toBe("international");
    expect(normalizeOrganizationType("national_team")).toBe("international");

    // Amateur
    expect(normalizeOrganizationType("amateur")).toBe("amateur");
    expect(normalizeOrganizationType("rec")).toBe("amateur");
    expect(normalizeOrganizationType("adult")).toBe("amateur");
    expect(normalizeOrganizationType("upsl")).toBe("amateur");

    // Default Club
    expect(normalizeOrganizationType("club")).toBe("club");
    expect(normalizeOrganizationType(null)).toBe("club");
    expect(normalizeOrganizationType(undefined)).toBe("club");
    expect(normalizeOrganizationType("")).toBe("club");
  });

  it("evaluates organization type matching correctly", () => {
    // When targetMode is empty or null, all types match
    expect(matchesOrganizationType("club", "")).toBe(true);
    expect(matchesOrganizationType("high_school", "")).toBe(true);
    expect(matchesOrganizationType("professional", null)).toBe(true);

    // Exact matches
    expect(matchesOrganizationType("club", "club")).toBe(true);
    expect(matchesOrganizationType("high_school", "high_school")).toBe(true);
    expect(matchesOrganizationType("college", "college")).toBe(true);
    expect(matchesOrganizationType("professional", "professional")).toBe(true);
    expect(matchesOrganizationType("international", "international")).toBe(true);
    expect(matchesOrganizationType("amateur", "amateur")).toBe(true);

    // Cross-domain mismatches
    expect(matchesOrganizationType("club", "high_school")).toBe(false);
    expect(matchesOrganizationType("high_school", "club")).toBe(false);
    expect(matchesOrganizationType("professional", "international")).toBe(false);
    expect(matchesOrganizationType("college", "professional")).toBe(false);
  });

  it("retrieves valid organization config and styling badge", () => {
    const proConfig = getOrganizationTypeConfig("professional");
    expect(proConfig.id).toBe("professional");
    expect(proConfig.shortLabel).toBe("Professional");
    expect(proConfig.badgeClass).toContain("amber");

    const intlConfig = getOrganizationTypeConfig("international");
    expect(intlConfig.id).toBe("international");
    expect(intlConfig.shortLabel).toBe("International");
    expect(intlConfig.badgeClass).toContain("rose");

    const allIds = ORGANIZATION_TYPES.map((t) => t.id);
    expect(allIds).toContain("club");
    expect(allIds).toContain("high_school");
    expect(allIds).toContain("college");
    expect(allIds).toContain("professional");
    expect(allIds).toContain("international");
    expect(allIds).toContain("amateur");
  });
});

