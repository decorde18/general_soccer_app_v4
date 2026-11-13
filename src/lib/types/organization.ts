/**
 * Universal Organization & Program Domain Definitions
 * Supports Youth Club/Academy, High School, College, Professional Domestic, International, and Amateur/Rec.
 */

export type OrganizationType =
  | "club"
  | "high_school"
  | "college"
  | "professional"
  | "international"
  | "amateur";

export interface OrganizationTypeConfig {
  id: OrganizationType;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const ORGANIZATION_TYPES: readonly OrganizationTypeConfig[] = [
  {
    id: "club",
    label: "Youth Club / Academy",
    shortLabel: "Youth Club",
    description: "Competitive youth club soccer and academies (e.g. ECNL, USYS, Girls Academy, MLS Next)",
    badgeClass: "bg-blue-500/10 text-blue-500 border-blue-500/20",
  },
  {
    id: "high_school",
    label: "High School (Interscholastic)",
    shortLabel: "High School",
    description: "Scholastic state athletic associations (e.g. NFHS, TSSAA, Varsity, JV)",
    badgeClass: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
  },
  {
    id: "college",
    label: "College / University",
    shortLabel: "College",
    description: "Intercollegiate athletics (e.g. NCAA D1/D2/D3, NAIA, NJCAA)",
    badgeClass: "bg-purple-500/10 text-purple-500 border-purple-500/20",
  },
  {
    id: "professional",
    label: "Professional Domestic",
    shortLabel: "Professional",
    description: "Senior professional domestic leagues (e.g. MLS, NWSL, USL Championship, Premier League)",
    badgeClass: "bg-amber-500/10 text-amber-500 border-amber-500/20",
  },
  {
    id: "international",
    label: "International / National Teams",
    shortLabel: "International",
    description: "National federations & confederations (e.g. FIFA World Cup, UEFA Euros, Concacaf)",
    badgeClass: "bg-rose-500/10 text-rose-500 border-rose-500/20",
  },
  {
    id: "amateur",
    label: "Amateur / Adult Rec",
    shortLabel: "Amateur / Rec",
    description: "Adult semi-pro and recreation leagues (e.g. UPSL, NPSL, Sunday Leagues)",
    badgeClass: "bg-slate-500/10 text-slate-400 border-slate-500/20",
  },
] as const;

export const PROGRAM_MODE_OPTIONS = [
  { value: "", label: "All Organization Types" },
  ...ORGANIZATION_TYPES.map((t) => ({ value: t.id, label: t.label })),
];

export const PROGRAM_MODE_SHORT_OPTIONS = [
  { value: "", label: "All Types" },
  ...ORGANIZATION_TYPES.map((t) => ({ value: t.id, label: t.shortLabel })),
];

/**
 * Normalizes user input, string imports, or database values into a valid OrganizationType
 */
export function normalizeOrganizationType(input?: string | null): OrganizationType {
  if (!input) return "club";
  const cleaned = String(input).trim().toLowerCase().replace(/[-\s]+/g, "_");

  if (cleaned === "high_school" || cleaned === "hs" || cleaned === "highschool" || cleaned === "interscholastic") {
    return "high_school";
  }
  if (cleaned === "college" || cleaned === "university" || cleaned === "ncaa" || cleaned === "naia" || cleaned === "njcaa") {
    return "college";
  }
  if (cleaned === "pro" || cleaned === "professional" || cleaned === "mls" || cleaned === "nwsl" || cleaned === "epl") {
    return "professional";
  }
  if (cleaned === "international" || cleaned === "national_team" || cleaned === "fifa" || cleaned === "federation" || cleaned === "world_cup") {
    return "international";
  }
  if (cleaned === "amateur" || cleaned === "rec" || cleaned === "adult" || cleaned === "semi_pro" || cleaned === "upsl") {
    return "amateur";
  }
  return "club";
}

/**
 * Get display config and badge style for an organization type
 */
export function getOrganizationTypeConfig(input?: string | null): OrganizationTypeConfig {
  const normalized = normalizeOrganizationType(input);
  return (
    ORGANIZATION_TYPES.find((t) => t.id === normalized) ||
    ORGANIZATION_TYPES[0]
  );
}

/**
 * Evaluates whether an entity's organization type matches the target active mode.
 * If targetMode is empty ("") or null, it matches all types.
 */
export function matchesOrganizationType(
  entityType?: string | null,
  targetMode?: string | null
): boolean {
  if (!targetMode) return true;
  const entityNorm = normalizeOrganizationType(entityType);
  return entityNorm === targetMode;
}

