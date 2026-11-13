/**
 * Utility to discern venue (location) and sublocation (field/pitch)
 * from combined or separate location & sublocation string inputs.
 */

export interface DiscernedLocation {
  venueName: string;
  sublocationName?: string;
}

export function discernVenueAndField(rawLoc?: string, rawSub?: string): DiscernedLocation {
  const loc = (rawLoc || "").trim();
  const sub = (rawSub || "").trim();

  // If location indicates no venue (e.g. "-" or "TBD" or "TBA")
  if (!loc || loc === "-" || loc === "--" || loc.toLowerCase() === "tbd" || loc.toLowerCase() === "tba") {
    if (sub && sub !== "-" && sub !== "--" && sub.toLowerCase() !== "tbd" && sub.toLowerCase() !== "tba") {
      return { venueName: sub, sublocationName: undefined };
    }
    return { venueName: "", sublocationName: undefined };
  }

  // If both venue and sublocation are provided
  if (loc && sub) {
    // Check if venue string itself contains embedded field suffix (e.g. loc="Piedmont Park - Field 1", sub="Field 1")
    const match = loc.match(/^(.+?)\s*[\-–:\,]\s*(.+)$/i);
    if (match && match[2].trim().toLowerCase() === sub.toLowerCase()) {
      return { venueName: match[1].trim(), sublocationName: sub };
    }
    return { venueName: loc, sublocationName: sub };
  }

  // If only loc is provided, check if it contains a combined venue + field
  if (loc && !sub) {
    // 1) Delimited with dash, en-dash, or colon (e.g. "Lexington Sporting Club Youth Complex - field 3", "Seven Hills School - Lower Field", "Grand Park - Field 1")
    const delimMatch = loc.match(/^(.+?)\s*[\-–:]\s*(.+)$/i);
    if (delimMatch) {
      const vCandidate = delimMatch[1].trim();
      let fCandidate = delimMatch[2].trim();
      // Handle cases like "Stadium - Stadium" or duplicate field names
      if (fCandidate.includes(" - ")) {
        const subParts = fCandidate.split(/\s*-\s*/);
        if (subParts.length >= 2 && subParts[0].toLowerCase() === subParts[1].toLowerCase()) {
          fCandidate = subParts[0];
        }
      }
      return { venueName: vCandidate, sublocationName: fCandidate || undefined };
    }

    // 2) Delimited with comma: "Piedmont Park, Field 1"
    const commaMatch = loc.match(/^(.+?)\s*,\s*(.+)$/i);
    if (commaMatch && /field|pitch|turf|court|diamond|stadium|#|\d+/i.test(commaMatch[2])) {
      return { venueName: commaMatch[1].trim(), sublocationName: commaMatch[2].trim() };
    }

    // 3) Embedded words: "Piedmont Park Field 1" or "GSA Complex Pitch A"
    const wordMatch = loc.match(/^(.+?)\s+(Field\s*\S+|Pitch\s*\S+|Turf\s*\S+|Court\s*\S+|Diamond\s*\S+|#\S+)$/i);
    if (wordMatch) {
      return { venueName: wordMatch[1].trim(), sublocationName: wordMatch[2].trim() };
    }

    // 4) Complex / Facility / Park keywords: "Sansom Sports Complex Hackney Hackney B" -> "Sansom Sports Complex", "Hackney B"
    const complexMatch = loc.match(/^(.+?\s*(?:Sports Complex|Soccer Complex|Complex|Park|Facility|Center|Centre|Stadium))\s+(.+)$/i);
    if (complexMatch) {
      const vName = complexMatch[1].trim();
      let fName = complexMatch[2].trim();
      fName = fName.replace(/\b(\w+)\s+\1\b/gi, "$1");
      return { venueName: vName, sublocationName: fName };
    }

    return { venueName: loc, sublocationName: undefined };
  }

  // If only sub is provided
  if (!loc && sub) {
    return discernVenueAndField(sub, undefined);
  }

  return { venueName: "", sublocationName: undefined };
}

export interface DiscernedClubAndTeam {
  clubName: string;
  teamName: string;
}

/**
 * Known team aliases mapping variants to canonical team names
 */
const KNOWN_TEAM_ALIASES: Record<string, string> = {
  "wny flash ecnl rl g2013/14": "WNY ECNL RL G2013/14",
  "wny flash ecnl rl g2013": "WNY ECNL RL G2013/14",
  "wny flash g2013/14": "WNY ECNL RL G2013/14",
  "wny flash academy ecnl rl g2013/14": "WNY ECNL RL G2013/14",
};

export function normalizeTeamName(rawTeam?: string): string {
  if (!rawTeam) return "";
  const clean = rawTeam.trim().replace(/^[\[\(\{]+/, "").replace(/[\]\)\}]+$/, "").trim();
  const lower = clean.toLowerCase();
  if (KNOWN_TEAM_ALIASES[lower]) {
    return KNOWN_TEAM_ALIASES[lower];
  }
  return clean;
}

/**
 * Utility to discern club name and team name from combined or separate string inputs.
 */
export function discernClubAndTeam(rawTeam?: string, rawClub?: string): DiscernedClubAndTeam {
  const normalizedTeam = normalizeTeamName(rawTeam);
  const teamStr = normalizedTeam.trim();
  const clubStr = (rawClub || "").trim();

  // 1. If club is provided explicitly
  if (clubStr) {
    if (teamStr.toLowerCase().startsWith(clubStr.toLowerCase() + " - ")) {
      const cleanTeam = teamStr.slice(clubStr.length + 3).trim();
      return { clubName: clubStr, teamName: cleanTeam || teamStr };
    }
    if (teamStr.toLowerCase().startsWith(clubStr.toLowerCase() + " : ")) {
      const cleanTeam = teamStr.slice(clubStr.length + 3).trim();
      return { clubName: clubStr, teamName: cleanTeam || teamStr };
    }
    if (teamStr.toLowerCase().startsWith(clubStr.toLowerCase() + " ")) {
      const cleanTeam = teamStr.slice(clubStr.length + 1).trim();
      return { clubName: clubStr, teamName: cleanTeam || teamStr };
    }
    return { clubName: clubStr, teamName: teamStr || clubStr };
  }

  // 2. If no club provided, check if team string contains a delimiter (e.g. "Club Name - Team Name")
  if (teamStr) {
    const match = teamStr.match(/^(.+?)\s*[\-–:|]\s*(.+)$/);
    if (match) {
      const maybeClub = match[1].trim();
      const maybeTeam = match[2].trim();
      if (maybeClub && maybeTeam) {
        return { clubName: maybeClub, teamName: maybeTeam };
      }
    }

    // 3. If no delimiter, check if team string ends with standard league or age/year suffix
    // e.g. "Tennessee SC ECNL RL G2013/14", "Mercury ECNL RL G2013/14", "Ohio Elite SA 2013G"
    const leagueAgeMatch = teamStr.match(
      /^(.+?)\s+(?:(?:ECNL[-\s]?RL|ECNL|MLS[-\s]?NEXT|NPL|GA|DPL|USYS|TSL|SCCL|NAL|EDP|SCSL)\s+)?(?:[GBU]|GU|BU)?\s*(?:\d{2,4}(?:\/\d{2,4})?|\d{1,2}U|\d{1,2})(?:\s+(?:Boys|Girls|White|Blue|Red|Black|Gold|Navy|Premier|Elite|Academy|I|II|1|2))?$/i
    );
    if (leagueAgeMatch && leagueAgeMatch[1]?.trim()) {
      const maybeClub = leagueAgeMatch[1].trim();
      return { clubName: maybeClub, teamName: teamStr };
    }

    return { clubName: teamStr, teamName: teamStr };
  }

  return { clubName: "", teamName: "" };
}

/**
 * Utility to check if a team string represents a TBD placeholder or playoff seed
 */
export function isTbdOrSeedTeam(teamName?: string): boolean {
  if (!teamName || !teamName.trim()) return false;
  const t = teamName.toLowerCase().trim();
  if (
    t === "tbd" ||
    t === "t.b.d." ||
    t === "tba" ||
    t === "-" ||
    t === "byes" ||
    t === "bye" ||
    t.includes("seed") ||
    t.includes("[") ||
    t.includes("]") ||
    t.includes("winner of") ||
    t.includes("loser of") ||
    t.includes("winner #") ||
    t.includes("loser #") ||
    t.includes("winner game") ||
    t.includes("loser game") ||
    /group\s+[a-z]\s*(#\d+|\d+|winner|runner|seed)/i.test(t) ||
    /pool\s+[a-z]\s*(#\d+|\d+|winner|runner|seed)/i.test(t) ||
    /bracket\s+[a-z]?\s*(#\d+|\d+|winner|runner|seed)/i.test(t)
  ) {
    return true;
  }
  return false;
}
