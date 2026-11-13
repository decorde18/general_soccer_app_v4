# Soccer App v4 — Master Todo

> Cross-referenced with [blueprint.md](file:///c:/Users/decor/Development/general_soccer_app_v4/blueprint.md)

---

## Step 1: Foundational Stability & Core Bugfixes

[x] On public page. Select Team Season needs to show more than the team name as many teams may have the same name. Will need club etc.
[x] The Select League should only show any league that team is in. If the team is not selected, show all available leagues.
[x] Add a filter for club, high school, etc.
[x] I am going to start adding more teams like FIFA, or MLS — will need to be sure the schema allows for it
[x] The game results card should show a different color for a loss vs a win
[x] In team overview, the winning percentage should be wins + 1/2(draws) / total games. If the game is not completed, it should not count in the stats
[x] In league nodes, I need the ability to add nodes or rearrange nodes. There may be nodes for gender/age, division, subdivision(s)
[x] Add guest player management page allowing bulk assignments, filtering roster players by club/team/age/search, date-range filtering games, and safe removal
[x] In Locations admin, I need to be able to add/crud sublocations
[x] In clubs, I need to be able to crud teams
[x] Restructure routes: move Clubs & Teams CRUD to /admin/clubs and Staff Assignments/Roles CRUD to /admin/club-staff, updating links and actions
[x] In standings, we need filters we can send in the url showing specific division etc. Page should reflect those filters on load
[x] When creating games, we need settings for period length, overtime rules, shootout rules — defaulting from age group/league/tournament with per-game overrides
[x] In the game management page, we need to be able to change the settings of that game
[x] Fix 500 error on POST for player*games when navigating to a game stats page with no stats yet (duplicate key handling + route.ts error catching)
[x] Redirection integrity: preserve original navigation targets when prompting users to log in (callback URL tracking in middleware) *(blueprint §5.1)\_

[x] **1.1 Table Label Display Mismatch** _(blueprint §5.2)_ — When editing an entity's `select` fields, the data table incorrectly shows the raw FK id (e.g. `2`) instead of the human-readable label (e.g. "TSSA"). Fix: merge `displayPatch` (containing display labels) into the table's active state in [EntityPage.tsx](file:///c:/Users/decor/Development/general_soccer_app_v4/src/components/entities/EntityPage.tsx) instead of raw `formData`.

[x] **1.2 Homepage → Dashboard Smart-Redirect** — Unauthenticated guests see the public match center at `/`; authenticated users are auto-redirected to `/dashboard`. Fix: add session check to [page.tsx](<file:///c:/Users/decor/Development/general_soccer_app_v4/src/app/(mainAppLayout)/page.tsx>).

[x] **1.3 Dev & Admin Role Selector Persistence** _(blueprint §2.2, §5.3)_ — Active view-switching cookies should dynamically update navigation menus and filter DB queries based on the simulated role. Specifically: `getServerAuthSession` must resolve override cookie configs to modify active permissions so Admins/Club Admins can view the app as Coach/Team Admin/Player/Parent.

[x] **1.4 Standings Page Infinite Render Bug** — Standings page is currently stuck in an infinite render loop. Investigate and fix render cycle.

---

---

[x] On roster view in team page, default to table layout instead of cards
[x] Add player avatar/photo placeholder on roster cards view
[x] Chronological schedule sorting (oldest at top -> recent -> upcoming), divider line for upcoming games, and grayed out cards for past matches (excluding today's matches)

## Step 2: Public View — Teams, Schedules & Standings

[x] **2.1 Public Leagues & Standings Pages** _(blueprint §4, route: Public Standings & Game Details)_

- Create `/leagues` view listing active leagues/divisions
- Create dynamic route `/leagues/[leagueId]` rendering the division standings table
- Write Prisma query helper in [queries.ts](file:///c:/Users/decor/Development/general_soccer_app_v4/src/lib/data/queries.ts) to calculate standings dynamically: W (3 pts), D (1 pt), L (0 pts), GF, GA, GD
- Respect `game_standings_inclusions` flag — only count games where this flag is set _(blueprint §1.3)_

[x] **2.2 Public Team Detail Pages** ([teams/[teamSeasonId]/page.tsx](<file:///c:/Users/decor/Development/general_soccer_app_v4/src/app/(mainAppLayout)/teams/[teamSeasonId]/page.tsx>))

- Render full team rosters (jersey numbers, player names)
- Show detailed schedules (past results and future fixtures)
- Display player stats tables (Goals, Assists, Cards, Clean Sheets)

## Step 3: Player & Parent Dashboards (Assigned Access Only)

_(blueprint §2.1 — roles: PLAYER, PARENT)_

[x] **3.1 Restricted Dashboard Rendering**

- Limit query results in `/dashboard` based on resolved JWT token lists (`roles.playerTeamIds`, `roles.parentTeamIds`)
- Personalized calendar showing upcoming matches and practice events
- Player view: own performance metrics and match results

[x] **3.2 Parent Dashboard** _(blueprint §1.2 — `player_relationships`)_

- Use `player_relationships` table to link parent users to their child players
- Parent view shows child player roster stats, schedule, and staff contacts
- Ensure `player_relationships` CRUD exists in admin (Parent/Guardian mapping to players)

---

## Step 4: Coach & Team Admin Controls

_(blueprint §2.1 — roles: COACH, TEAM_ADMIN, CLUB_ADMIN)_

[x] **4.1 Team Roster Adjustments** _(blueprint §4, route: Roster & Staff Management)_

- Add players to a team roster (`player_teams`)
- Edit player jersey numbers & positions
- Add/remove team staff (head coach, assistant, stats keeper)
- Location: `/dashboard/roster` or integrated into `TeamPageClient` for authorized coach roles

[x] **4.2 Game Scheduling & Venue Booking**

- Add new matches with date, time, opponent, location, and sublocation
- Prevent double-booking warning indicators on fields/venues
- Location: server actions + scheduling modals

[x] **4.3 Team Name Formatting & Display Hook** _(promoted from future considerations / blueprint)_

- Reusable hook/utility to construct standardized team display names (e.g. Club Name + Team Name in long vs. short abbreviation formats across all tables/cards)

[x] **4.4 Quick Score Entry & Standings Inclusions Toggle** _(promoted from future considerations)_

- Simple score entry page/modal for quick match results (home/away score, status update to completed)
- Toggle UI for `game_standings_inclusions` per game to control if match counts in league standings

---

## Game Scheduling

[x] It currently assumes the team scheduling is home. that is wrong, we need to be able to select the opponent then select if the team scheduling is home or away (toggle component).

[x] It currently assumes the team scheduling is home. that is wrong, we need to be able to select the opponent then select if the team scheduling is home or away (toggle component).

[x] It currently assumes the team scheduling is home. that is wrong, we need to be able to select the opponent then select if the team scheduling is home or away (toggle component).
[x] if the game is a league, we need to know which league it is, this is missing from the game details. The game could count for more than one (for instance a tournament game counts as a tournament but also a separate league game)
[x] if the league is not listed, we need to either assign the team to the league or create a new league if needed.
[x] if the league is not listed, we need to either assign the team to the league or create a new league if needed.
[x] if the league is not listed, we need to either assign the team to the league or create a new league if needed.
[x] the same for the tournament
[x] if the game is a playoff, we still need to know which league/tournament (Playoff games default to not counting in standings, with toggle to override).
[x] opponent should allow for new team (allows selecting Club -> Team with inline modal to add new Club or Team if needed).
[x] same for Location if not listed (+ Add Location inline modal).
[x] same for the field (+ Add Field inline modal).
[x] time should allow for different time zones (EST, CST, MST, PST, UTC timezone selector).
[x] the game should also have settings. (Game Rules & Duration Overrides tab for periods, period length, overtime, and shootout rules).
[x] Multi-tab wizard UI utilizing TabbedPanel to step through Teams, Competitions, Schedule & Venue, and Game Rules.
[x] Component consistency audit: replaced all browser native confirm() calls with custom Dialog component; standardized DateSelect (MM/DD/YYYY) and 12-hour AM/PM time formatting across modals.
[x] On guest player assignment, players already assigned as guests for selected games are badged with an "Assigned Guest" pill badge, and roster players are filtered.
[x] Fixed foreign key constraint violation in recordQuickScore when upserting game_standings_inclusions by resolving league_node_seasons.league_node_id.
[x] Created Teams & Schedule Batch Importer (/admin/importer) allowing batch CSV/text imports for teams, clubs, and match schedules with automatic deduplication.

---

## Step 5: Advanced Live Match Operations & Offline Engine

_(blueprint §1.4, §4, §5.5 — intense tracking module)_

[x] **5.1 Match Statistics Logger (Live Game Tracker)**: Built live game tracker at `/gamestats/[teamSeasonId]/[id]/live` featuring period clock controls, quick action bar (+GOAL, SUB IN/OUT, CARD, CORNER, OFFSIDE, +GUEST), on-field vs bench rosters, micro-player stats (shots, saves, fouls), and team events.
[x] **5.2 Offline-Capable Logging & Synchronization Engine**: Implemented `src/lib/offline/offlineSync.ts` with LocalStorage/IndexedDB action queueing, offline status badge indicator, and automatic background flush on network reconnection (`window.addEventListener("online")`).
[x] **5.3 Guest Player In-Game Assignment**: Support for adding guest players directly within the live match tracker with temporary jersey numbers.
[x] **Design System Overhaul**: Redesigned Game Menu dashboard, Game Status Card, Match Config Card, and Game Action Cards to match app design system (`Card`, `Button`, `Modal`, `Select`, `Input`, `Checkbox`, `Dialog`, CSS design tokens).

## Step 5.4: Live Match Tracker Refinement & Tablet Optimization

We will overhaul the live tracking workspace at `/gamestats/[teamSeasonId]/[id]/live` utilizing core logic from `liveOld` and our new design system:

- [x] **Tablet Vertical-First Layout**: Redesign the live match layout to optimize vertical screen real-estate on tablets (using tight grids/panels, avoiding layout overflow, and supporting collapsible stats panels).
- [x] **Real-Time Playing Times & Action Stats**:
  - Integrate `useGamePlayerTimeStore` to display live playing time (total minutes played and current shift/bench time) next to each player.
  - Display derived match action summaries (shots, saves, goals, assists, yellow/red cards, plus/minus) dynamically on the on-field/bench cards.
- [x] **Roster & Lineup Validation**: Add gatekeeping checks on loading the live tracker; redirect to `/lineup` if the count of starters/goalkeepers doesn't match rules settings, or redirect to `/summary` if the game is already ended.
- [x] **Stoppage Clocks & Automatic Stops**: Implement auto-stoppage triggers when recording key actions that pause/resume the game periods and track stoppage duration.
- [x] **Quick Action Subscriptions & UI Auditing**: Convert modals, event logs, dialogs, and loaders to use standard UI system components with proper input validation.
- [x] **Vertical-Friendly Click-to-Sub Panel**: Replace complex drag-and-drop actions with a streamlined double-tap/click workflow to swap bench players onto the field quickly.
- [x] **No Scroll Screen Layout**: Tighten layout elements to fit entire dashboard screen on tablets without scrolling.
- [x] **Colored Broadcast Scoreboard**: Styled the header with a dark indigo premium gradient, placed larger scores on either side of a large match game clock, and added contextual controls.
- [x] **Wide Split Column Layout (Left-Right Split)**:
  - Left Column (70%): Wide, comfortable layout displaying stacked tables for Goalkeepers, Field Players, and Game Changers (Bench Reserves) to prevent clipping.
  - Right Column (30%): Stacked sidebar panel containing Team Counters, Recent Events feed, and the Upcoming Substitutions queue.
- [x] **Goalkeeper Separation**: Separated the goalkeeper into their own table section displaying goalie-specific stats: Saves (Sv) and Goals Against (GA).
- [x] **Tailored Stat Columns**:
  - Removed the position column across all tables.
  - Field Players track: Shots, Goals, Assists, +/-, total time, shift time.
  - Goalkeepers track: Saves, GA, +/-, total time, shift time.
  - Bench Reserves track: Shots, Goals, Assists, +/-, total time, bench time.
- [x] **Enlarged Touch Targets**: Enlarged all row actions (Sub In/Out, SHOT, SAVE) to larger standard buttons for touch-friendly tablet coaching.
- [x] **Unified Event Modal**: Consolidated Goal, Card, and Stoppage events into a single "Record Major Event" modal.
- [x] **Pending Sub Queue Routing**: Configured row clicks and Sub buttons to route swaps to the upcoming sub queue.
- [x] **Card Visual Badges**: Renders small visual yellow/red rectangle indicators next to player names for active cards.
- [x] **Red Card Enforcement**: Grayed out sent-off players (red carded or 2 yellow cards) and disabled their micro-action / sub buttons, showing an explicit "SENT OFF" status.
- [x] **Dynamic Panel Heights**: Configured the On-Field players table to size naturally (`shrink-0`) to fit all rows with no scrolling, moving the Game Changers (Bench) table down cleanly and allowing it to occupy the remaining vertical height with scroll support.
- [x] **Score Neutral Colors**: Removed colors from the score digits, leaving them as plain high-contrast bold white.
- [x] **Player Row Alignment**: Placed player name and jersey number columns level/vertically aligned.
- [x] **Instant Upcoming Queue (No Lag)**: Configured in-memory state updates for pending subs so they appear in the queue instantly without forcing a screen refresh.
- [x] **Single-Line Queue Formats**: Configured pending substitutions to display on a single line showing player names (`Out: [Player] 🔄 In: [Player]`).
- [x] **Event Deletion Feed Controls**: Added delete buttons next to entries in the Recent Events feed, requiring an inline confirmation ("Yes/No") block to delete.
- [x] **Card Visual Badges**: Fixed type conversion in ID filters to display yellow and red card badges next to player names.
- [x] **Action Refresh Prevention**: Modified loader to prevent background data syncs from unmounting the page and flashing a loading screen.
- [x] **Expanded Team Counters**: Increased height of Team Counters card to `165px` to fit all three rows.
- [x] **Scrollable Reserves**: Verified and tested the reserve scrollbars to function correctly under long bench lists.
- [x] **Sidebar Stacking Refinement**: Stacked Upcoming Subs as the primary flex container (`flex-1`) and capped Recent Events to a shorter `160px` card.
- [x] **Duplicate Sub Mitigation**: Added synchronous selections cleanup inside the queueing effect to prevent duplicate database writes during concurrent React updates.
- [x] **Break Live Game Page into Components**: Extracted 8 modular subcomponents (LineupValidationBanner, BroadcastScoreboard, OnFieldPlayersPanel, BenchReservesPanel, TeamCountersPanel, UpcomingSubsPanel, RecentEventsPanel, MajorEventModal) into `src/components/game/live/` with dedicated Vitest unit tests for each component.
- [x] **Unified Live Player Table**: Created shared `LivePlayerTable` for Goalkeepers, Field Players, and Bench Reserves with compact `py-0.5 px-1.5` padding, fixed row heights, and instant pending sub colors.
- [x] **Collapsible Operations Sidebar**: Added hamburger button to `BroadcastScoreboard` header that opens `LiveNavigationDrawer` for quick access to Lineup Roster (`/lineup`), Game Rules (`/settings`), Management (`/manage`), and Summary (`/summary`).
- [x] **Pending Sub Editing & Multi-line Cards**: Added Edit button & modal to `UpcomingSubsPanel` and formatted pending sub items into 2 lines so player names are never cut off.
- [x] **Disappearing Player Sub Bug Fix**: Modified `calculateFieldStatus` in `gamePlayersStore` so pending subs do not alter `fieldStatus` to `subbingIn`/`subbingOut`. Players remain in their respective table until confirmed.
- [x] **Team Counter 500 Null Fix**: Resolved `Column 'team_season_id' cannot be null` error by deriving `ourId` and `oppId` from route params and fallback game properties with NaN guards.
- [x] **Eligible Player Game Roster Filtering**: Filtered On-Field and Bench tables to only include eligible active players (`starter`, `goalkeeper`, `dressed`), excluding non-playing statuses (`injured`, `not_dressed`, `suspended`, `unavailable`).
- [x] **User Dashboard Team Navigation**: Added direct links and primary "Go to Team Dashboard" action buttons to active team cards and dropdowns on the User Dashboard (`/dashboard`).
- [x] **Enhanced Major Event Recording Modal**:
  - **Immediate Pop-up & Icon Buttons**: Instant modal tabs for `Goal ⚽`, `Card 🟨`, `PK 🎯`, `Injury 🚑`, `Weather ⚡`, `VAR 📺`, `Other Stoppage ⏸️`.
  - **Auto Clock Pause & Live Time Header**: `autoStopClockOnMajorEvent` game setting (High School rules) with live clock header (`12:34`) and instant Pause/Resume clock control.
  - **Strict On-Field Scoping**: Scorer, Assist, and PK Taker dropdowns for "Our Team" strictly list on-field players only and bi-directionally exclude selecting the same player for Scorer and Assister.
  - **Goal Methods & Opponent Jersey Inputs**: Method checkboxes (`Corner`, `Direct Free Kick`, `Indirect Free Kick`, `Throw-In`, `Header`, `Volley`, `Open Play`), `Own Goal` toggle, and optional jersey number inputs for opponent goals/cards.
  - **Penalty Kick Workflow & Rebound Stoppage**: PK taker on-field filtering, outcome buttons (`Goal`, `Saved`, `Missed`, `Hit Post`), rebound goal follow-up option, and automatic transition to kickoff stoppage.

- [x] **Complete Multi-Table Cascade Event Deletion**:
  - Enhanced `deleteEvent` in `gameStore` to find and delete ALL linked parent and child records (`game_events_major`, `game_events_goals`, `game_events_discipline`, `game_events_penalties`) across database tables and Zustand state simultaneously.
  - Canceling or deleting any major event or stoppage removes all traces of it as if it never happened.
  - Filtered linked major events out of `RecentEventsPanel` to eliminate duplicate stoppage feed entries for logged goals and cards.
- [x] **In-Event Substitutions, Immediate Execution & Exhausted Filtering**:
  - Rendered substitution widget across all major event tabs (`Goal`, `Card`, `PK`, `Injury`, `Weather`, `VAR`, `Stoppage`).
  - Added dual actions for selected players: `[Enter Sub Now ⚡]` (executes sub immediately during stoppage) and `[Queue for Restart]` (queues sub for restart).
  - Added per-item `[Execute Now ⚡]` and `[Delete 🗑️]` buttons to queued pending subs list.
  - Enforced exhausted player filtering on `Player IN` dropdown (excludes players who reached re-entry limit under active sub rules) with an optional `"Include Exhausted Players (Override)"` checkbox.
- [x] **Match Administration In-Game Adjustments & Multi-Select Deletion**:
  - Added full event editing for Goals, Substitutions, and Disciplinary Cards with modal pre-population and `PUT` persistence.
  - Added checkboxes on every event item, "Select All" header toggles, section-level "Delete Selected (N)" buttons, and a floating bulk deletion banner.
- [x] **Active Playing Time Calculation & Timezone Fix**:
  - **Active Period Mapping**: Built `calculateActivePlayerTimeOnField` in `dateTimeUtils.ts` and integrated into `gamePlayerTimeStore.ts` and `queries.ts`. On-field player intervals are mapped strictly to active period bounds, automatically excluding halftime, inter-period breaks, and stopped-clock stoppages.
  - **Game 899 Correction**: Clamped Game 899 Period 1 sub timestamps to period end boundaries (1800s). Recalculated player minutes: GK Avery Harring corrected to 60m (30:00 in P1 + 30:05 in P2) across the 2-period match.
- [x] **Optimistic Sidebar Team Selector & Loading State**:
  - Enhanced `Select.tsx` to support `isLoading` prop with an animated `Loader2` spinner and `disabled` state during pending transitions.
  - Implemented optimistic selection in `NavBar.tsx` and `SidebarTeamSelector.tsx` using React `useTransition`.
  - Changing team in the sidebar dropdown instantly updates the select label (0ms lag) and renders an inline spinning loader while background router navigation completes.

## Step 6: Verification & Automated Tests

[x] Run automated Next.js build compilation and fix any type/compile errors
[x] Verify navigation redirects and role switches work correctly
[x] Verify all 6 role types (Admin, Club Admin, Team Admin, Coach, Parent, Player) render correct data scopes _(blueprint §2.1)_

---

## Step 7: Seasons Lifecycle & Age Group Associations

- [x] **7.1 Seasons & Age Group Association (Admin Lifecycle)**
  - [x] View associated age groups on season list/detail page in admin
  - [x] On Season Create: automatically borrow/check previous season's age groups by default with checkboxes to select/unselect all available age groups
  - [x] On Season Edit: view and update age group associations for the season
  - [x] Backend API / Prisma query updates to persist season-age group links

## Step 8: Season-Specific Clubs, Teams & Player Rollover Engine

- [x] **8.1 Team Archiving & Season Context**
  - [x] Season completion handler: archive team season records (rosters, schedules, staff assignments) while maintaining historical stat integrity
  - [x] Ensure season selector in header switches context to past archived seasons seamlessly
- [x] **8.2 Player Rollover & Transfer Tool**
  - [x] Create next-season team initialization workflow (blank roster & schedule)
  - [x] Build player rollover UI allowing bulk selection and migration of roster players from past season teams to new season teams

- [x] **8.3 Season Completion & Automated Next-Season Setup Prompt**
  - [x] When marking a season as completed in Admin, prompt to activate the upcoming season
  - [x] Automatically archive completed season's team records (`is_active = false`)
  - [x] Create blank new `team_seasons` for the new active season based on the age groups associated with the season
  - [x] Provide direct link/redirect to the Player Rollover Tool to populate new teams

## Step 9: Player Profile Season Stats Integration

- [x] **9.1 Player Profile Season Filtered Stats**
  - [x] Update player profile stats queries to filter goals, assists, cards, clean sheets, and minutes played strictly by active/selected season
  - [x] Display historical career stats breakdown per season

## Step 10: Season-Aware Data Importer & Schema Mapping

- [x] **10.1 Importer Target Season Selector**
  - [x] Add season selection dropdown to `/admin/importer` to scope all imports
- [x] **10.2 Robust CSV Entity Mapping & Field Validation**
  - [x] Build field mapping preview for Teams, Clubs, Roster Players, and Games with explicit Required vs Optional badges
  - [x] Handle target table/column insertion and error reporting for invalid/missing rows

- [x] **8.4 Rollover Source & Target Season Scoping & Multi-Source Merging**
  - [x] Scope source team selection to previous/completed season teams
  - [x] Scope target team selection to new/active season teams
  - [x] Allow multi-source selection to merge rosters from multiple past teams into target team
- [x] **10.3 Target Team Selection for Roster Import & Strict Deduplication**
  - [x] Allow selecting target team first from dropdown to simplify CSV parsing (First Name, Last Name...)
  - [x] Strict player & roster deduplication (skip existing enrolled players)
- [x] **10.4 Schedule Import Game Play Type Prompt**
  - [x] Prompt for game play type (League Play, Tournament Play, Friendly, Playoff) during schedule import
- [x] **10.5 Top Target Team Selector & CSV File Upload Support**
  - [x] Prominently display Target Team dropdown at top header before import (enforcing Club/Team columns in CSV if unselected)
  - [x] Support native `.csv` file upload (`<input type="file">` & FileReader) alongside paste text
- [x] **10.6 Interactive CSV Column Mapper Tool & Skip Unused Columns**
  - [x] Visual column mapping tool allowing user to assign CSV columns to target database fields or set to `(None / Skip Field)`
  - [x] Smart heuristic auto-detection for First Name, Last Name, Email, Jersey #, Position, Grade, Club, Team, Location
- [x] **10.7 Dual Player & Parent Relationship Import System**
  - [x] Auto-map Player (`player_first_name`, `player_last_name`, `gender` [Required], `number` [Jersey #], `position`, `grade`, `birth_date`)
  - [x] Auto-map Optional Parent 1 & Parent 2 (`parent1_first_name`, `parent1_last_name`, `parent1_email`, `parent1_mobile_number`, `parent2_*`)
  - [x] Create parent `people` records and link to players via `player_relationships` model (`relationship: Parent`)
- [x] **11. Dynamic Match Format (5v5, 7v7, 8v8, 9v9, 11v11) & Starter Max Limit Engine**
  - [x] Configure Match Format / Players on Field (`playersOnField` e.g. 5v5, 7v7, 8v8, 9v9, 11v11) in Game Settings
  - [x] Dynamic Lineup Manager STARTER limit set to `playersOnField` max (e.g. 9 for 9v9, 7 for 7v7, 11 for 11v11)
  - [x] Dynamically calculate required field players and goalkeeper requirements in lineup footer and status sections
- [x] **11.4 Sublocation & Field Complex Display on Schedule Cards**
  - [x] Render sublocation name alongside location (e.g. `Harpeth Hall (Field #2)`) on team schedule cards
  - [x] Fix sublocation initialization & persistence in Edit Game Modal
- [x] **11.5 Fix 404 Route & Netlify App Router Configuration for `/gamestats/[teamSeasonId]/[id]`**
  - [x] Resolve invalid fallback route redirect (`/games` -> `/teams/${teamSeasonId}`) in `GameProvider.tsx`
  - [x] Remove static `publish = ".next"` override in `netlify.toml` and configure `@netlify/plugin-nextjs` for dynamic App Router routes
- [x] **11.6 Detailed Post-Game Match Event Logger & Stat Scoping Engine**
  - [x] Quick Score modal toggle between Simple Score and Detailed Match Event Logger
  - [x] Goal Logger: Scorer, Assist, Goalkeeper Conceded On, Minute, PK flag, Own Goal, Event Comment
  - [x] Discipline Logger: Card type (Yellow/Red), Player, Minute, Reason/Comment
  - [x] Team Totals: Shots, Saves, Corner Kicks, Fouls, Offsides for Home & Away teams
  - [x] Stat Scoping: Games without full lineup details exclude unplayed `minutesPlayed` and `plusMinus` while including logged goal/assist/card events in player season totals
- [x] **11.7 Period Duration Presets, Manual Entry & Mobile Input Fix**
  - [x] Preset duration buttons (25m, 30m, 35m, 40m, 45m; removed 20m & 60m) across Match Settings, New Game & Edit Game Modals
  - [x] Custom Manual Entry input field for any period duration in minutes
  - [x] Removed "4 Quarters" from period count options
  - [x] Fixed mobile input deletion bug where clearing digits forced immediate fallback and concatenated typed values (e.g. `435`)
- [x] **11.8 Workspace File & Dump Cleanup**
  - [x] Removed obsolete root database dump (`u676616277_stats_app (4).sql`) and unused root `proxy.ts` file

## Step 12: Upcoming Enhancements & Bug Fixes

- [x] **12.1 Lineup Missing / Duplicate Jersey Number Resolution Modal**
  - [x] Built `LineupJerseyCheckModal.tsx` and integrated with `LineupFooter.tsx`: detects missing or duplicate jersey numbers among starting field players and goalkeepers when confirming a lineup, allowing coaches to enter/edit jersey numbers inline, optionally persist to team season roster via `updateLineupPlayerJerseys`, or skip and proceed.

## Step 13: Live Match Reliability, Offline-First Engine & Coaching Workflow Upgrades

- [x] **13.1 Offline-First Game State Caching & Network Resilience**
  - [x] Cache game data, rosters, settings, and player times in `localStorage`/`IndexedDB` on initial load so page refresh or opening `/gamestats/...` with zero cell reception renders full tracker cleanly without 404/blank screen.
  - [x] Build offline testing mode toggle (simulates 0kbps no-internet environment for local testing).
- [x] **13.2 Instant Optimistic UI & Non-Blocking Goal/Stoppage Modal Save & Cancel**
  - [x] Update local state and close Goal/Major Event modal synchronously (0ms UI lag) on Save or Cancel, queueing server writes in background without hanging or blocking modal closure.
  - [x] Disable action buttons immediately upon tap + show instant visual loading state to prevent double-clicks.
- [x] **13.3 Flexible Goalkeeper & On-Field Position Swap Engine**
  - [x] Support complex GK substitutions: allow any bench or field player to move into Goalkeeper, with outgoing GK moving to field or subbing off to bench.
  - [x] Flexible player dropdown selector for position/role swaps on field.
- [x] **13.4 Live Action Playing Time vs. Stopped Clock & Inter-Period Pause Logic**
  - [x] Scope player minutes played strictly to live active clock seconds (`clockIsRunning === true`).
  - [x] Freeze playing time accumulation for both field and bench players during inter-period breaks, paused clock states, and major event stoppages.
- [x] **13.5 Hydration Break Stoppage & NFHS vs. USSF Clock Rule Profiles**
  - [x] Add Hydration Break 💧 tab to Major Event modal with duration tracker to calculate stoppage time at end of half.
  - [x] Differentiate NFHS (High School stopped clock on major events/goals) vs USSF (Club continuous running clock with added stoppage time calculation).

## Step 14: Match Stage Workflows (Pregame, Inter-Period Breaks & Postgame)

- [x] **14.1 Pregame & Inter-Period Simplified Workspaces**
  - [x] Restrict live match action buttons (Shot, Save, Corner, Foul, Offside, Record Major Event) strictly to active periods (`during_period`).
  - [x] Simplify pregame and between-period views to show game details, lineups, and game stats while preserving pending substitution management.
- [x] **14.2 Automatic Final Stage Navigation & Game End Workflow**
  - [x] Configure game stage manager to know the total scheduled periods (e.g. 2 halves + OT).
  - [x] Automatically navigate to the final game stats & summary page upon completing the final period.
- [x] **14.3 Period Transition Clock & Period Number Integrity**
  - [x] Ensure timed match clock remains stopped between periods.
  - [x] Fix period number tracking on period restart so starting the next period correctly increments the period number (e.g., Period 2 after Halftime instead of resetting to Period 1).

## Step 15: Event Recording & Live Tracker Polish

- [x] **15.1 Automatic Shot Creation on Goal**: Automatically log an accompanying `shot` action for the scoring player whenever a goal is recorded.
- [x] **15.2 Pending Sub Confirmation Prompt on Event Entry**: Prompt user whether to confirm pending substitutions when recording/saving major events.
- [x] **15.3 Optional Assister Selection & Clean Default Labels**: Remove explicit "Unassisted" selection options (making assister optional by default) and remove redundant "Select an Option" items from Scorer and Assister dropdowns.
- [x] **15.4 Instant Period Start Pending Sub Sync**: Apply pending substitutions synchronously on period start without waiting for database responses.
- [x] **15.5 Injury Stoppage Recording & Concurrent Sub Reliability**: Fix injury stoppage recording when substitutions are executed or queued concurrently during the stoppage event.
- [x] **15.6 Global Notification Audit (Error-Only Toasts)**: Remove non-error toasts for lineup changes, game/period starts, and general tracking actions, retaining toasts strictly for error alerts.
- [x] **15.7 Team Page 500 Route Error Fix (`/teams/122`)**: Resolve "Something went wrong" crash on public team page (`/teams/[teamSeasonId]`).
- [x] **15.8 Dev-Only Offline Test Mode**: Restrict offline testing toggle UI to development environment (`process.env.NODE_ENV === 'development'`).

## Step 16: League & Tournament Match Format & Standings Configurations

- [x] **16.1 League & Tournament Rules / Match Format Metadata**
  - [x] Store match format options (11v11, 9v9, 7v7, 5v5), period duration (e.g. 35m vs 40m), tiebreaker rules, and advancement criteria (group winner, top X teams) as JSON/text in `leagues`.
  - [x] Build configuration interface in Admin League Management (`/admin/leagues`).
- [x] **16.2 Standings Calculation & Seeding Engine Roadmap**
  - [x] Design future standings engine rules (points per win/draw/loss, shutout bonuses, max goal differential caps, group tiebreakers, and seeding).

## Step 17: Comprehensive Game Schedule Importer & Hierarchy Mapper

- [x] **17.1 Host Team Scoping (Default Team vs Neutral Schedule Imports)**
  - [x] Support importing game schedules assigned to a default host team OR importing neutral schedule batches across leagues/tournaments.
- [x] **17.2 Gender-First League Node Hierarchy Alignment**
  - [x] Enforce sub-node tree hierarchy order: **Gender** level above **Age Group** level above **Division / Group**.
  - [x] Migration script: Automatically reorganize existing node trees in DB to place Gender above Age Group across existing leagues & tournaments.
- [x] **17.3 Interactive Step-by-Step Entity Matching Wizard (Clubs, Teams, Locations, Sublocations)**
  - [x] Evaluate incoming schedule rows against DB clubs, teams, locations, and sublocations (fields).
  - [x] Build an Interactive Step-by-Step Wizard modal showing candidate matches with single-click mapping or "Create New Entity" buttons.
- [x] **17.4 Timezone Resolution & Header Auto-Detection**
  - [x] Prompt for default Time Zone in import header whenever timezone column is missing from import rows.
  - [x] Support mapping standard CSV/TSV headers (`Game#`, `Date`, `Time`, `Division`, `Field`, `Home`, `H Score`, `Away`, `A Score`, `Game Type`).

## Step 18: Summary Page Stats Polish & Keeper Time-in-Goal Fix

- [x] **18.1 Summary Player Minutes Played & +/- Display**
  - [x] Include `minutesPlayed` and `plusMinus` (+/-) on post-game summary player statistics tables.
- [x] **18.2 Separate Goalkeeper Stats & Time-in-Goal Calculation Integrity**
  - [x] Separate goalkeeper stats into a dedicated summary table (tracking shots faced, saves, clean sheets, and exact `timeInGoal`).
  - [x] Fix Game 877 issue where starting GK received zero/incorrect time in goal despite no goalkeeper substitutions being logged.

- [x] ON league/tournament schedule, let's use the grid/table option we use for rosters and schedule. Let's set default to table.
- [x] on the time clock, we need a button/toggle to show clock up clock down (scoreboard clock counts up like ifab or counts down like NFHS/NCAA). It also needs a button/toggle, for period time vs game time, remember these are scoreboard times, not actual. The default should be period, so we always know how much time is in/left in any period based on its start time.

## Step 19: Tournament Rules, Multi-Season Lifecycle & Season Navigation

- [x] **19.1 Tournament Rules Modal Options on Batch Importer (Superseded & No Longer Needed)**
  - [x] Superseded by Step 28.1 & 28.2: Competition rules, period durations, points per result, and tiebreakers are now centralized on hierarchical competition nodes (`LeagueNodeSettingsModal.tsx`, `schema.prisma`), and batch-imported games automatically inherit all rules from their linked terminal league nodes without duplicate entry.
- [x] **19.2 Multi-Season League Lifecycle & Previous Season Team Import**
  - [x] Support rollover of Leagues/Tournaments across seasons (`league_node_seasons`) and player roster rollover with automatic grade advancement (`/admin/rollover`, `PlayerRolloverClient.tsx`).
- [x] **19.3 Knockout Placeholder Team Resolution Engine**
  - [x] Added `resolveKnockoutPlaceholders` action in `league-actions.ts` to calculate group rankings (pts, GD, GF) and parse placeholders (`Group A #1`, `Group B Winner`, etc.).
  - [x] Added `[⚡ Resolve Seedings]` button on tournament schedule views (`TournamentScheduleView.tsx`) to auto-populate knockout fixtures when group play completes.
- [x] **19.4 Dynamic Season Navigation Context Sync**
  - [x] Implemented global `SidebarSeasonSelector.tsx` and `NavBar.tsx` dynamic context sync, filtering accessible teams and clubs by season and updating navigation routes.

## Step 21: Match Management Sub Editing & Box Score Cleanups

- [x] **21.1 NASA Tophat Tournament Record Cleanup**
  - [x] Verified database state and ensured single active NASA Tophat tournament record (`ID 7`).
- [x] **21.2 Match Edit Sub Player Resolution & Stale Pending Sub Cleanup (Game 881)**
  - [x] Converted player ID matching in `GameManageClient.tsx` sub rows & dropdowns to loose string comparisons (`String(playerGameId) === String(s.in_player_id)`) to fix "Unknown" player labels.
  - [x] Added automated pending sub status cleanup and store re-initialization on sub save/update to prevent phantom 12th player on field.
- [x] **21.3 Match Final/Summary Page Navigation Link**
  - [x] Added `[Edit Match Details & Clocks]` button to post-game summary header banner (`GameSummaryClient.tsx`) directing to `/gamestats/[teamSeasonId]/[id]/manage`.
- [x] **21.4 Box Score SOG Column Removal**
  - [x] Removed Shots On Goal (SOG) header and cell data from player box score summary tables.
- [x] **21.5 Schedule Location Cell Font & Sublocation Display**
  - [x] Refined location cell styling in `TournamentScheduleView.tsx` (`text-[11px] font-normal hover:underline`) and added sublocation formatting (`Location Name (Sublocation)`).

- [x] **22.4 Unplayed Games Exclusions & Actual Minutes Played Calculation**
  - [x] Implemented `calculatePlayerGameMinutes()` helper in `queries.ts` to strictly ignore unplayed games (`scheduled`, `cancelled`, `postponed`) from player stats (`gamesPlayed`, `gamesStarted`, `minutesPlayed`).
  - [x] Corrected minutes played calculation to compute exact on-field interval times based on actual match period durations instead of hardcoded defaults or counting future unplayed games.

- [x] **22.1 Master Score Reporting Filters & Season Default**
  - [x] Added Season selector (defaulting to current active season) and specific Tournament / League dropdown filter in `MasterScoreEntryClient.tsx`.
- [x] **22.2 Inline Batch Score Entry Mode**
  - [x] Added **`[⚡ Batch Quick Edit Scores]`** toggle to `MasterScoreEntryClient.tsx` allowing inline editing of scores with immediate UI state updates and a single **`[Save All Scores]`** batch action.
- [x] **22.3 Tournament Crossover Standings Calculation**
  - [x] Updated `getTeamSeasonRecords` in `queries.ts` so crossover matches against teams in other group nodes count towards enrolled teams' group standings.
- [x] **22.4 Major Event Modal & Select Dropdown UI Cleanups**
  - [x] Removed duplicate inline clock pause checkbox from `MajorEventModal.tsx`.
  - [x] Updated `Select.tsx` to automatically suppress generic `-- Select an option --` when customized placeholder options exist.
- [x] **22.6 Team Perspective Score Formatting**
  - [x] Updated `TeamOverview.tsx` Recent Form and `TeamSchedule.tsx` game cards so all scores display from the active team's perspective (`teamScore - oppScore`).
  - [x] Fixed away match wins (e.g., `@ Rush Union`) displaying as `3 - 0` (W) instead of `0 - 3`.

## Step 23: Universal Entity Links & Component Standardization System

- [x] **23.1 Universal Interactive Location Link & Modal Provider**
  - [x] Created `EntityModalProvider.tsx` mounted at root layout level to handle global entity modal triggers (`openLocationModal`).
  - [x] Created `LocationLink.tsx` component supporting compact/abbreviated names in dense tables and full names in expanded card views.
  - [x] Integrated `LocationLink` across team schedules, tournament schedules, match summary headers, and master score entry tables so clicking a location opens the interactive map modal everywhere.
- [x] **23.2 Universal Interactive Club & Team Links & Detail Modals**
  - [x] Created `ClubLink.tsx` supporting short (abbreviated) vs long club names and logo badges.
  - [x] Built `ClubDetailsModal.tsx` showing club overview, enrolled team seasons, primary venue, and staff contacts.
  - [x] Integrated `ClubLink` and `TeamLink` with `EntityModalProvider.tsx` across standings tables, leaderboards, match scoreboards, and roster views.
- [x] **23.4 League Structure Sub-Node Parent Select & Breadcrumb Enhancement**
  - [x] Updated `LeaguesStructureClient.tsx` so top-level nodes directly under a League explicitly display `[League Name] (League Root)` in the Parent Node select bar instead of empty/disabled `Root Level (No Parent)`.
  - [x] Enhanced parent node select options to render full hierarchical breadcrumb paths (e.g. `Girls > U15 > Premier`).
  - [x] Added automatic hierarchy level re-calculation when changing parent node selection in the modal.
  - [x] Added dedicated `+ Add Node` button to Hierarchy Explorer header bar.

## Step 24: Application-Wide Quality, UI/UX System & Codebase Audit

- [x] **24.7 League Details SSR & Game Summary Sortable Table Standardization**
  - [x] **`/leagues/[leagueId]` SSR Deployment Fix**: Resolved Next.js App Router deployment error in `LeaguePageClient.tsx` by replacing `useEffect` `searchParams` sync loop with direct event handlers and adding null guards for division properties.
  - [x] **Game Summary Sortable Generic Table Integration**: Updated `GenericTable.tsx` and `types.ts` to support `renderCell`, column alignments (`left`, `center`, `right`), and optional pagination toggles. Converted Field Players and Goalkeepers box scores in `GameSummaryClient.tsx` to use `<GenericTable>` with sortable stat columns.
- [x] **24.8 Team 125 Concorde Fire Enrollment Cleanup, Substitution Matching & Spinner Overlay**
  - [x] **Team 125 Concorde Fire Errant Enrollment Cleanup**: Removed erroneous dual-enrollment link on Game 899 pointing to Node 26 (Concorde Fire Challenge Cup) and deleted errant `team_league_enrollments` records (231 & 232). Team 125 (`/teams/125`) now correctly lists only its legitimate 2 competitions (Tennessee State League & Battleground Tournament of Champions).
  - [x] **Player Minutes Calculation Fix (Season & Competition Stats)**: Corrected substitution matching in `calculatePlayerGameMinutes` (`queries.ts`) to check both `pg.id` (player_game_id) and `pg.player_id` (person_id). Starters and subbing players now calculate exact, accurate active on-field minutes across season and competition filters.
  - [x] **Competition Filter Spinner Overlay**: Created reusable design system component `SpinnerOverlay.tsx` (`@/components/ui/SpinnerOverlay.tsx`) and integrated it into `TeamStats.tsx` to display smooth loading feedback during competition filter updates.

- [x] **24.1 Clean Up Obsolete & Temporary Root Files**
  - [x] Removed outdated scratch scripts and obsolete draft documents (`todo2.md`).
- [x] **24.2 Replace Raw HTML Controls with Design System Primitives**
  - [x] Codified Rule 10 into `AGENTS.md`. Replaced raw HTML controls across client views with standardized `@/components/ui/` primitives (`Select`, `Button`, `Input`, `Checkbox`, `Toggle`).
- [x] **24.3 Standardize Cascading Team Selectors & Interactive Entity Links**
  - [x] Enforced `ClubTeamSelect` for cascading team selection (Rule 11). Integrated universal entity modals (`LocationLink`, `ClubLink`, `TeamLink`, `EntityModalProvider`).
- [x] **24.4 Date, Time & Playing Time Standard Verification**
  - [x] Audit all queries and components to ensure date/time saving uses `parseGameDatesAndTimesUTC` and display formatting uses `formatTimeStandard` / `formatDateStandard` from `dateTimeUtils.ts`.
  - [x] Enforce 12-hour AM/PM time formatting (`formatTimeStandard`) across all recent/upcoming match cards, dashboards, schedules, and modals (preventing raw military `13:30:00` display).
  - [x] Verify zero direct `.toLocaleTimeString()` or `.getUTCHours()` calls exist in component files.
- [x] **24.5 Responsive Layout & Touch Target Verification**
  - [x] Implement dedicated mobile phone card view (`block md:hidden`) for Score Reporting Center (`/dashboard/scores` in `MasterScoreEntryClient.tsx`), with collapsible mobile filter panel, touch-friendly score inputs, venue links, and quick score triggers.
  - [x] Audited views for responsive wrapping, compact table padding (`py-0.5 px-1.5`), and minimum `44px` touch targets.
- [x] **24.6 Standings, Enrollment & Hierarchy Integrity**
  - [x] Codified Rule 12 into `AGENTS.md`. Enforced terminal subnode hierarchy filtering, breadcrumb formatting, and automatic team enrollment with dual competition sync.

## Notes / Future Considerations

- Advanced live match stream / video link embeds (`games.video_link`)
- Historical season archiving and player career stats aggregation
- High school team player status management (available players, trying out, interested)
- Uniforms and numbers assignment tool
- **Modular Player Stats Aggregation Architecture**: Single-game calculator helper (`calculatePlayerGameMinutes(pg)`) evaluates base stats per match; aggregate views (`getComprehensivePlayerStats`, `getStatsForRoster`, `getPlayerProfileStats`) sum results across games matching active filters (season, competition, club, team).

## Step 25: Dynamic Coaching Requirements, Performance Logs, Groups & Event Roll Call

- [x] **25.1 Dynamic Custom Requirements & Checklist System**
  - [x] Schema: Created `custom_field_definitions` & `custom_field_values` with support for compound status & dates (physicals completed/submitted dates), fee payment tracking, text, select choices, date, and boolean checklist fields.
  - [x] Server Actions: Built `customFields-actions.ts` with `getCustomFieldDefinitions`, `upsertCustomFieldDefinition`, `deleteCustomFieldDefinition`, `getCustomFieldValues`, `updatePlayerCustomFieldValue`, and `copyAnnualFieldsToSeason`.
  - [x] Annual Templates: Added `is_annual_recurring` flag and `Sync Annual Templates` feature to auto-copy recurring yearly requirements (physicals, fees, gear sizes) into new team seasons.
  - [x] UI Component: Built `TeamRequirements.tsx` interactive matrix component with optimistic updates, category filtering, and modal builders.

- [x] **25.2 Fitness Testing & Performance Logs**
  - [x] Schema: Created `performance_tests` & `player_performance_logs` with support for numeric scores, display values, practice vs. home workout source tags (`entry_source`), duration, reps, and interval details.
  - [x] Server Actions: Built `performance-actions.ts` for managing fitness test types, logging player scores, and calculating personal bests.
  - [x] UI Component: Built `TeamPerformance.tsx` component featuring test leaderboards, personal best badges, recent log feeds, and practice/home logging modals.

- [x] **25.3 Team Groups, Duty Schedules & Sister Pairings**
  - [x] Schema: Created `team_groups`, `player_group_assignments`, and `player_pairings`.
  - [x] Server Actions: Built `groups-actions.ts` for group CRUD, week/game duty assignments, member assignments, and Big Sister / Little Sister mentorship pairings.
  - [x] UI Component: Built `TeamGroups.tsx` component with duty group cards and mentorship pairing cards.

- [x] **25.4 Player Unavailability & Event Roll Call Integration**
  - [x] Schema: Created `player_unavailability` and `event_attendance`.
  - [x] Automated Pre-Population: Approved player unavailability windows automatically pre-populate event attendance as "Absent - Excused" with logged reasons attached.
  - [x] Server Actions: Built `unavailability-actions.ts` for conflict logging, unavailability auto-sync, and event attendance tracking (`present`, `absent_excused`, `absent_unexcused`, `late`, `injured`).
  - [x] UI Component: Built `TeamAvailability.tsx` component with unavailability conflict table and live event roll call tab with quick-toggle attendance buttons.

- [x] **25.5 Team Page Hub Integration & Verification**
  - [x] Integrated all 4 dynamic modules into `TeamPageClient.tsx` and `src/app/(mainAppLayout)/teams/[teamSeasonId]/page.tsx` with dedicated tabs (`Requirements & Gear`, `Fitness Logs`, `Groups & Sisters`, `Conflicts`).
  - [x] Verified `npx tsc --noEmit` (0 errors) and `npx vitest run` (17/17 test files, 68/68 tests passed).

---

## Step 26: Task Directions/Links & Profile Picture Review System

- [x] **26.1 Requirement Instructions & External Action Links**
  - [x] Schema: Added `instructions` (text/markdown), `action_url` (varchar), and `action_label` (varchar) to `custom_field_definitions`.
  - [x] Admin Builder: Added instruction text area and action URL/label input controls to requirement creation/edit modal.
  - [x] UI Component: Added interactive "Directions / Info" modal and direct action link buttons (`"Take Test ↗"`, `"Open Form"`) in `TeamRequirements.tsx` and player checklist views.

- [x] **26.2 Profile Picture Upload & Approval Workflow**
  - [x] Schema: Added `photo_url`, `photo_status` (`not_uploaded`, `pending_review`, `approved`, `rejected`), and `photo_rejection_reason` to `people`. Added `require_photo_review` setting to `team_seasons`.
  - [x] Server Actions: Built `photo-actions.ts` for profile photo upload, review approval (`approvePlayerPhoto`), rejection with reason (`rejectPlayerPhoto`), and auto-checklist status sync.
  - [x] Player Uploader: Built headshot photo cropping/preview uploader component in `TeamRequirements.tsx`.
  - [x] Admin Photo Hub & Checklist Sync: Built headshot review grid with quick-approve/reject controls, syncing requirement checklist status (Green = Approved, Amber = Pending Review, Red = Needs Revision).

---

---

## Step 27: Comprehensive Flattened Analytics Engine & Goal/Game Stats Views

- [x] **27.1 Flattened Goal Log View & Service (`v_all_goals` / `getFlattenedGoalLog`)**
  - [x] Data Service: Built `getFlattenedGoalLog(filters)` in `@/lib/services/stats-service.ts` returning enriched goal rows with season, competition, timing, scorer/assister/GK details, goal type tags, and game-winner tags.
- [x] **27.2 Flattened Game Summary View & Service (`v_game_summaries` / `getFlattenedGameSummaries`)**
  - [x] Data Service: Built `getFlattenedGameSummaries(filters)` in `@/lib/services/stats-service.ts` returning match summaries with scores, outcomes, goal diff, clean sheets, and card counts.
- [x] **27.3 Ultimate Stats Hub UI & Multi-Dimension Filtering**
  - [x] Built `/stats` and `StatsCenterClient.tsx` with Player and Team tabs, multi-dimension filtering (Season, League, Club, Team, Search query), and dynamic column sorting across all metrics.

---

## Step 28: Dynamic League Rules & Competition Defaults on Game Creation

- [x] **28.1 Dynamic League Rules Engine & Schema Configuration**
  - [x] Schema & Rules Engine: Built `gameRules.ts` with `resolveEffectiveGameSettings` and `inferRulesFromNodeName` to configure game format (11v11, 9v9, 7v7), period durations, regular period count, and overtime/shootout rules.
- [x] **28.2 Competition Inheritance on Game Creation**
  - [x] Create Game Modal: Selecting a primary competition node in `GameSchedulerModal.tsx` automatically inherits and pre-populates match defaults with default overtime safeguard (`ot_if_tied = false`).

---

## Step 29: Legacy High School Database Data Migration (`u676616277_hs_original.sql`)

- [x] **29.1 Migration Plan & Exhaustive 25 Table Audit (`MIGRATION_PLAN.md`)**
  - [x] Created `MIGRATION_PLAN.md` auditing all 25 tables in `u676616277_hs_original.sql`, mapping columns, and documenting business rules.
- [x] **29.2 Program Roster Pools & Sub-Teams Schema Extension**
  - [x] Added `squad_level` (`Varsity`, `JV`, `JV Gold`, `JV Navy`) to `player_teams` to support sub-squad filtering and season roster pools.
- [x] **29.3 Core Program, TSSAA Hierarchy & Master Entity Import**
  - [x] `schools` & `seasons`: Mapped and imported legacy `schools` into `clubs` (`type: high_school`), deduplicating against existing entities and creating default Varsity/JV teams across high school programs (439 schools processed, 405 new clubs created, 1,632 default teams added).
  - [x] TSSAA Hierarchy: Built `tssaa-league-builder.ts` and seeded **TSSAA** Governing Body, League, Division (I/II), Gender (Girls/Boys), Class (AAA/AA/A), Region, District (11-AAA), Sub-District, and Postseason Tournament nodes.
  - [x] `locations`, `sublocations`, `addresses`: Built `import_locations_and_schools.ts` importing and deduplicating 435 legacy addresses, 399 locations, and establishing default field sublocations case-insensitively across venues.
  - [x] **Location & Sublocation Consolidation**: Consolidated redundant locations embedded with field descriptors into single parent locations, re-pointing club links and match games to appropriate sublocation IDs.
  - [x] **Independence High School Seasons & Staff Migration**: Migrated all 22 historical seasons (`2004-2005` to `2025-2026`) for Independence High School, 52 squad `team_seasons`, 794 legacy `people` records, 210 `team_staff` assignments, and 24 `club_staff` administrative roles.
- [x] **29.4 Roster, Squad Level & Family Relationships Import**
  - [x] `players` & `playerSeasons`: Migrated 363 players and 769 player-seasons into `player_teams` with `squad_level` via `scripts/migrate_player_teams.ts`.
  - [x] `parents` & `playerParents`: Migrated 310 parents and 318 linkages into `player_relationships` (`relationship = 'Parent'`) via `scripts/migrate_parents_and_relationships.ts` and `scripts/import_player_relationships.sql`.
- [x] **29.5 Match Schedule & Rules Import**
  - [x] `games` & `periods`: Migrated 682 historical games and 1,352 periods into `games` and `game_periods` via `scripts/migrate_independence_games.ts`.
- [x] **29.6 Event Logs, Goals, Discipline & Substitutions Import**
  - [x] `goalsFor` & `goalsAgainst`, `subs`, `stoppages`: Migrated 1,155 goals, cards, and substitutions into `game_events_major`, `game_events_goals`, `game_events_discipline`, and `game_subs` via `scripts/migrate_events_and_subs.ts`.
- [x] **29.7 Data Audit & Integrity Verification**
  - [x] Verified 100% goal mapping accuracy with 0 orphan records; explained missing scores for JV and pre-2006 scrimmages. All unit tests passing with zero errors.
- [x] **29.8 All Historical Seasons Playing Time & Plus/Minus Finalization**
  - [x] Processed and froze `playing_time_seconds` and `plus_minus` across all completed games for all 22 historical seasons (`2004-2005` to `2025-2026`, 309 completed games with rosters, 10,262 `player_games` rows) via `src/scripts/finalizePreviousSeasons.ts`.
  - [x] Verified `PG = NULL: 0` across all 23 seasons via `src/scripts/inspectAllSeasons.ts`.

---

## Step 30: Comprehensive Awards & Honors Tracking System

- [x] **30.1 Database Schema & Enums (`awards`)**
  - [x] Schema: Added `awards` model, `award_category` enum (`team`, `district`, `region`, `state`, `national`, `academic`, `coaching`, `other`), and `award_scope` enum (`individual_player`, `individual_coach`, `team_achievement`) to `schema.prisma`.
  - [x] Prisma Client: Regenerated Prisma Client (`npx prisma generate`).

- [x] **30.2 Awards & Honors Schema & Prisma Model Ready**
  - [x] Schema & Prisma client complete with `awards` model and category/scope enums; forward-looking UI features (Trophy Case, Award Granter) scheduled in Future Backlog.

---

## Step 31: Granular Organizational Roles & Staff Permission Mapping

- [x] **31.1 Schema Enhancement for High School & Club Staff Roles**
  - [x] Schema: Added `title` (custom title string) and `access_level` (system permissions group) to `club_staff` and `team_staff` models.
  - [x] Enums: Expanded `club_staff_role` (`athletic_director`, `ecnl_director`, `age_group_director`, `principal`, `assistant_principal`, `treasurer`) and `team_staff_role` (`athletic_trainer`, `team_treasurer`, `student_manager`, `team_manager`, `stats_keeper`).

- [x] **31.2 Staff Management UI & Permission Enforcement**
  - [x] Built `/admin/club-staff` and `ClubsStaffClient.tsx` for managing club and team staff assignments, roles, titles, and system access levels.

---


- [x] all nodes and sub nodes need default settings (ie Collective Cup has set game length to 40 min and tiebreakers, but U12 has 9v9 and 30 min) — implemented hierarchical settings resolver, schema match_rules, node settings editor, and creation modals.



## Step 32: Live Match Audit Findings, Clock/Playing Time Integrity & Mobile/Tablet Enhancements

*(Audit findings from testing match: U13 RL vs TBD & high school match configurations)*

- [x] **32.1 Mobile-Responsive Team Game Schedule (`TeamSchedule.tsx`)**
  - [x] Optimize the team game schedule view for mobile viewports (`block md:hidden` / responsive flex grid).
  - [x] Implement stacked/compact game cards with touch-friendly elements, opponent badges, location links, and score results without horizontal screen overflow.

- [x] **32.2 High School Period Duration Defaults (Varsity 40m vs. JV 30m)**
  - [x] Update match rules inheritance and period duration defaults in `gameRules.ts` and `game-actions.ts`:
    - Default High School Varsity matches to 40-minute halves (`2400` seconds).
    - Default High School Junior Varsity (JV) matches to 30-minute halves (`1800` seconds).
  - [x] Preserve explicit game/node overrides whenever custom period lengths are defined on a game or league node.

- [x] **32.3 Scoreboard Countdown Clock Units & Settings Normalization (`BroadcastScoreboard.tsx`)**
  - [x] Fix countdown clock starting at 3000 minutes: normalize `game.settings.periodDuration` handling in `BroadcastScoreboard.tsx`.
  - [x] Resolve discrepancy where `periodDuration` stored in seconds (e.g. 2400s or 3000s) was treated as minutes and multiplied by 60 (`periodDurationMins * 60 = 180,000s`), causing countdown to display 3000m.
  - [x] Ensure duration values `> 120` are parsed directly as seconds, while values `≤ 120` are parsed as minutes.

- [x] **32.4 True 0ms Optimistic UI for Team Counters, Shots & Saves**
  - [x] Remove blocking `await fetch(...)` network roundtrips prior to store dispatch in `OnFieldPlayersPanel.tsx` and `TeamCountersPanel.tsx`.
  - [x] Synchronously update local Zustand state (`addPlayerAction`, `addTeamEvent`) with temporary optimistic IDs (0ms UI latency).
  - [x] Persist changes via API in the background with rollback / error notifications on network failure.

- [x] **32.5 Game Loading State & Stale Data Guard (`GameProvider.tsx`)**
  - [x] Fix loading condition `if (isDataLoading && !game)` in `GameProvider.tsx` so route transitions and initial loads never render stale or empty game data before the active match is fully loaded.
  - [x] Ensure `<FullScreenLoader message="Loading game data..." />` remains mounted until the specific game matching the route `id` parameter is verified and hydrated.

- [x] **32.6 Persistent Fullscreen Reopen Control for Tablets & Mobile (`BroadcastScoreboard.tsx`)**
  - [x] Mount `<FullscreenManager />` directly on `BroadcastScoreboard.tsx` header (accessible beside navigation drawer and scoreboard controls) so users on tablets can re-enter fullscreen at any time.
  - [x] Add a persistent floating re-open pill when fullscreen exits, avoiding one-time dismissal locks across browser sessions.

- [x] **32.7 Interactive Column Sorting for Live Box Scores (`LivePlayerTable.tsx`)**
  - [x] Add interactive sortable column headers with indicator arrows (ascending/descending) on `LivePlayerTable.tsx` for Goalkeepers, Field Players, and Bench Reserves (Game Changers).
  - [x] Support sorting by `#` (Jersey), `Name`, `Shots`, `Goals`, `Assists`, `Saves`, `GA`, `+/-`, `Total Time`, and `Shift Time` / `Bench Time`.
  - [x] Establish a clear, standardized default sort order (by jersey number or position) on initial table load.

- [x] **32.8 Default Major Event Tab to Goal on Modal Open (`MajorEventModal.tsx`)**
  - [x] Reset `eventType` to `"goal"` whenever `isOpen` transitions to true in `MajorEventModal.tsx`.
  - [x] Prevent the modal from preserving previously clicked tabs (e.g. Card, Stoppage, Injury), ensuring every new "+ Major Event" trigger opens directly to the primary Goal recording interface.

- [x] **32.9 Red Card Disqualification, On-Field vs. Bench Enforcement & NFHS Soft-Red Engine**
  - [x] Enforce red card play-down condition:
    - If the red-carded player was **on the field** at the time of the card, the team plays down a player (on-field starter count limit is decremented by 1, and no replacement sub is allowed).
    - If the red-carded player was **on the bench/reserves**, the player is sent off and disqualified/grayed out, but the team on the field does **not** play down and maintains their full on-field headcount.
  - [x] Implement High School (NFHS) Soft-Red rule option: allow configuring whether a second yellow card disqualification allows replacing the sent-off player from the bench, while a straight red disqualification strictly forces the team to play down (if on field).

- [x] **32.10 Multi-Time Display in Major Event Modal (Game Clock, Event Game Time & Event Elapsed Duration)**
  - [x] Update `MajorEventModal.tsx` header to render the three distinct times:
    - **Active Game Clock**: The scoreboard match clock (running vs. paused, responsive to the `stopClock` toggle).
    - **Game Time of Event**: Static timestamp indicating the exact game minute/second at which the event occurred (e.g. `23:45` in Period 1; not a ticking clock).
    - **Elapsed Time of Event**: Live duration timer tracking how long this specific event or stoppage has been active since opening (e.g. weather delay, injury evaluation, or stoppage duration).

- [x] **32.11 Returning Player Shift Time Calculation Fix (`gamePlayerTimeStore.ts`)**
  - [x] Fix shift time calculation for players re-entering the field:
    - Accurately determine continuous shift start from the latest confirmed substitution entry (`lastIn.gameTime`), filtering out pending subs (`gameTime === null`) and position swaps.
    - Calculate active shift duration from `currentGameTime - lastIn.gameTime` minus paused clock stoppages within that specific shift window.

- [x] **32.12 Post-Game Match Event Lineup Roster Display (`GameSummaryClient.tsx`)**
  - [x] In post-game summary match event details (`GameSummaryClient.tsx`), expand goals, cards, and penalties to display the exact list of active on-field players for that team at the timestamp of the event using `isPlayerOnFieldAtTime()`.

- [x] **32.13 Game Conclusion Period Termination & Final Playing Time Integrity (`gameStore.ts`, `queries.ts`)**
  - [x] Update `endGame()` in `gameStore.ts` to automatically record `end_time = Date.now()` on the active period if unended, persisting via `game_periods` API before setting game status to `completed`.
  - [x] Ensure `calculatePlayerGameMinutes` in `queries.ts` correctly clamps final player shifts to the period end boundary when games conclude.

- [x] **32.14 Penalty Kick Instant Exit on Save / Miss Without Sub Prompt Interruption**
  - [x] When recording a Penalty Kick with an outcome of "Saved", "Missed", or "Hit Post", clicking "Log Penalty Kick" immediately saves and returns directly to the live game console.
  - [x] Completely bypass any pending substitution prompt or dialog interruptions so play can resume with zero delay.



## Step 33: Dedicated Penalty Shootout Console (`/gamestats/[teamSeasonId]/[id]/shootout`)

- [x] **33.1 Mathematical Clinch & Elimination "Distance to Decision" Engine (`shootoutUtils.ts`)**
  - [x] Built clinch threshold algorithm ($S_A > S_B + R_B$ or $S_B > S_A + R_A$) within the initial 5 rounds.
  - [x] Implemented real-time conditional scenario calculator determining the exact state before each kick:
    - Clinch scenario: *"If [Shooter / Team] scores, they WIN the shootout!"*
    - Elimination scenario: *"[Team] must score to stay alive. If missed, [Opponent] WINS!"*
    - General progress counter: *"Team A leads 3-1. Needs 1 more goal or 1 Team B miss to clinch."*
  - [x] Sudden Death engine (Round 6+): 1-for-1 alternate pairs where an unmatched score/miss combination immediately decides the match.
  - [x] Comprehensive unit tests (`shootoutUtils.test.ts`) covering all match scenarios (early clinch at 4-1 in round 4, sudden death transitions, and 10+ kick shootouts) passing 100%.

- [x] **33.2 Penalty Shootout Console UI (`ShootoutConsoleClient.tsx`, `/shootout/page.tsx`)**
  - [x] Route: `src/app/(gamesLayout)/gamestats/[teamSeasonId]/[id]/shootout/page.tsx`.
  - [x] Visual 5-Round Scoreboard Grid: Alternating rounds displaying shooter name/jersey number, defending goalkeeper, and circular visual result badges (🟢 Green Check for Scored, 🔴 Red X for Missed/Saved, ⚪ Gray ring for Pending/Upcoming).
  - [x] Prominent Clinch & Elimination Banner: Dynamic badge at top of console displaying the real-time distance to decision / match-point scenario in high-contrast visual styling.
  - [x] Real-Time Distance to Decision & Consequence Indicator: Shows exact kicks until a winner can be declared (`minKicksToDecision`), clinch requirements for both teams, and immediate consequences for active kick:
    - ⚽ **If Scores**: whether team clinches the win or takes lead.
    - ❌ **If Misses**: whether opponent wins the shootout immediately ("if miss, then opponent wins") or maintains deficit.
    - Dynamic contextual badges above action buttons (`★ Clinches Win` / `⚠️ Opponent Wins`).
  - [x] Kick Logger Controls: One-tap action buttons (`"Goal"`, `"Saved"`, `"Missed"`, `"Hit Post"`) with 0ms optimistic UI updates and Undo.
  - [x] Shooter & GK Selectors: Eligible roster dropdowns filtering players available for kicks.
  - [x] Sudden Death Expansion: Automatically adds paired rounds (Round 6, 7, etc.) if tied after 5 kicks.

- [x] **33.3 Match Finalization & Result Sync (`game_events_penalties`, `games_overtimes`)**
  - [x] Persist shootout kicks to `game_events_penalties` (`is_shootout: true`, `shootout_round`, `top_of_round`, `outcome`).
  - [x] For shootout goals, insert linked `game_events_major` and `game_events_goals` records so match queries dynamically register the final shootout score and label the match `penalty_kicks`.
  - [x] Auto-reconcile game conclusion: set final score, update `games_overtimes` and winner tag, and provide instant navigation link back to match summary.

---

## Step 34: Interactive Team & Master Calendar Page (`/calendar`)

- [x] **34.1 Unified Calendar Data Aggregation & Route (`/calendar`)**
  - [x] Aggregated games (`games`) and team events (`events` table: practices, scrimmages, dinners, meetings, camps) via `getCalendarItemsAction` in `src/lib/actions/calendar-actions.ts`.
  - [x] Multi-view switcher: Month Grid view with colored category badges and day slots, and List Agenda view grouped chronologically.
  - [x] Filter by Event Type category badges (Matches, Practices, Meetings, Camps, Team Events).
  - [x] Interactive Event Modal with venue/location links (`LocationLink`) and description notes.
  - [x] Added `Calendar & Schedule` link to primary navigation (`NavLinks.tsx`).

---

## Step 35: Frozen Playing Time, Plus/Minus Persistence & Historical Season Finalization

- [x] **35.1 Schema & View Sync (`player_games`, `v_player_games`)**
  - [x] Added `playing_time_seconds` and `plus_minus` columns to `player_games` and updated `v_player_games` MySQL view (`src/scripts/migratePlayerGamesColumns.ts`, `src/scripts/updateVPlayerGames.ts`).
- [x] **35.2 Fast-Path Stats Aggregation & UI Leaderboards (`queries.ts`, `PlayerProfileClient.tsx`, `TeamOverview.tsx`)**
  - [x] Updated `calculatePlayerGameMinutes`, `getStatsForRoster`, and `getComprehensivePlayerStats` to read frozen `playing_time_seconds` and `plus_minus` in $O(1)$ time.
  - [x] Added Career & Season `+/- Net` KPI cards and columns on Player Profiles and Team Overview Spotlight Leaders.
- [x] **35.3 Current & Historical Seasons Batch Finalization**
  - [x] Finalized and froze all completed games across current season (`finalizeCurrentSeasonGames.ts`) and all 22 historical seasons (`finalizePreviousSeasons.ts`).

---

## Step 36: Configurable Multi-Variant Standings & Dynamic Tie-Breaker Engine

- [x] **36.1 Declarative Standings & Tie-Breaker Types & Ruleset Schema (`@/lib/types/standings.ts`)**
  - [x] **Configurable Point Systems & Match Scoring**:
    - Fully configurable point systems per competition/division: standard 3-1-0, 4-1-0, 2-1-0, and US Youth 10-point system (6 for win, 3 for tie, 0 for loss).
    - Overtime and penalty shootout point variants: distinct point values for regulation win, OT win, shootout win, shootout loss, OT loss, and regulation loss.
    - Bonus & penalty points: goal bonus points per goal scored with configurable cap (e.g. 1 pt per goal up to max 3), shutout bonus points with toggle for `requireWinForShutout` (clean sheet win vs 0-0 draw), and fair play card deductions (yellow/red card point penalties).
    - Forfeit handling: configurable forfeit scorelines (e.g. 3-0, 1-0) and forfeit standings point awards/deductions.
  - [x] **Fully Customizable & Storeable Tie-Breaker Order (No Hardcoded Sequence)**:
    - Zero hardcoded tie-breaker precedence. Tie-breaker criteria, ordering, and priorities are stored declaratively per league/division node.
    - Ability to save, repeat, and apply saved rulesets across divisions and seasons.
    - Provide pre-configured "Suggested Most Likely Configurations" as one-click templates (FIFA Standard, USYS Youth 10-Point Tournament, High School NFHS Conference, Collegiate/Pro Shootout, Points-Per-Game).
  - [x] **Independent Per-Criterion Min/Max & Constraint Schema (`TieBreakerCriterionConfig`)**:
    - Configure min/max caps independently **per individual criterion** in the pipeline rather than as a single global rule.
    - Supports sequences that count caps early and uncapped metrics later (e.g. Criterion 1: Goal Differential capped at max +4 per game; Criterion 4: Uncapped Goal Differential; Criterion 5: Uncapped Goals For).
    - Scope options per criterion: `ALL_MATCHES`, `DIVISION_ONLY`, or `COMMON_OPPONENTS_ONLY`.
  - [x] **Configurable 3+ Multi-Team Tie Resolution Options**:
    - Provide explicit configurable policies when 3 or more teams are tied:
      - `COMPLETELY_ELIMINATE_H2H`: Completely eliminate/bypass Head-to-Head whenever 3+ teams are tied, jumping directly to subsequent criteria.
      - `REQUIRE_COMPLETE_ROUND_ROBIN`: Bypass Head-to-Head only if not all tied teams played each other; apply H2H if all tied teams played an equal number of head-to-head matches.
      - `MINI_TABLE`: Construct an isolated sub-standings table among tied teams.
      - `CASCADE_AND_RESTART`: When a criterion separates one team (highest seed won or lowest seed dropped), restart remaining tied teams from Criterion 1 (Head-to-Head).
      - `CONTINUOUS_PIPELINE`: Continue down the priority sequence without restarting.

- [x] **36.2 Pure Standings Engine & Recursive Tie-Breaker Calculator (`@/lib/standings/standingsEngine.ts`)**
  - [x] **Base Stats Calculation**: Accumulate GP, W, L, D, GF, GA, GD, base points, bonus points, clean sheets, and card penalties according to active point configuration.
  - [x] **Recursive Pipeline Sorter**: Implement recursive multi-team tie-breaker resolution executing the configured array of criteria in order without hardcoded precedence.
  - [x] **Common / Like Opponents Evaluator**: Extract the intersection of opponents ($\text{Opponents}(A) \cap \text{Opponents}(B)$) to calculate records strictly against common opponents for unbalanced schedules.
  - [x] **Audit Trail & Explanation Tree**: Return detailed human-readable explanations for every resolved tie (e.g. *"Team A ranked over Team B via Head-to-Head (1-0 win on Sep 14)"* or *"3-way tie broken via Goal Differential (+6 vs +3 vs -1) with H2H eliminated"*), powerable by UI tooltips.
  - [x] **Unit Tests (`src/lib/standings/__tests__/standingsEngine.test.ts`)**: Comprehensive test suite covering 2-team H2H, 3-team circular ties, 3-team H2H elimination, per-criterion GD caps, 10-point bonus systems, and common opponents.

- [x] **36.3 Database & Ruleset Persistence (`league_nodes`, `leagues`)**
  - [x] Store `standings_ruleset` as strongly-typed JSON on `league_nodes` and `leagues` (using `match_rules` or dedicated JSON column).
  - [x] Implement inheritance: Division subnodes inherit parent league/tournament ruleset by default, with option to override.
  - [x] Build server actions in `league-actions.ts` to save, update, duplicate, and apply ruleset templates across divisions.

- [x] **36.4 Standings Admin Configuration UI & Reordering Component**
  - [x] Build interactive Ruleset Editor modal/card in League & Tournament Admin (`/admin/leagues/[id]`):
    - Preset Selector: One-click "Suggest Most Likely Configuration" loader.
    - Drag-and-drop or Up/Down reorderable Tie-Breaker Pipeline list.
    - Per-criterion constraint controls (toggle H2H 3+ elimination, per-game GD/GF caps, common opponents filter).
    - Point system customization cards (win/tie/loss, bonus points, shutout rules).
    - "Save as Template" / "Apply to All Divisions" bulk actions.

- [x] **36.5 Public Standings & Division Views Integration**
  - [x] Update `getTeamSeasonRecords` and `LeaguePageClient.tsx` to utilize the engine and render dynamic columns based on active ruleset (e.g. Bonus, Shutout, Points Per Game).
  - [x] Add interactive Tiebreaker Badges / Tooltips showing the exact reason teams are positioned above/below tied competitors.

---

## Step 37: Postseason Advancement, Playoff Seeding & Multi-Pool Qualification Engine (Deep Dive)

- [x] **37.1 Postseason Qualification & Playoff Ruleset Schema (`@/lib/types/qualification.ts`)**
  - [x] **Advancement Structures**:
    - Direct qualification: Top $N$ teams per group/division advance (e.g., Top 2 from Group A and Group B).
    - Wildcard qualification: Best overall non-qualifying teams across multiple groups/divisions advance (e.g., 2 wildcards).
    - Multi-flight advancing: Top 2 advance to "Championship / Gold Flight", 3rd-4th advance to "Consolation / Silver Flight".
    - Promotion & Relegation lines: Highlighting promotion zones (green) and relegation zones (red) in league tables.
  - [x] **Uneven Group Size Normalization Rules**:
    - Configure handling when groups have unequal team counts (e.g., Group A has 4 teams, Group B has 5 teams):
      - *Drop Results Against Last Place*: Exclude matches played against the 5th-place team when evaluating wildcard seeding (FIFA / UEFA / Olympic standard).
      - *Points Per Game (PPG) / Percentage*: Rank wildcards by PPG, average GD per game, and average GF per game.
  - [x] **Cross-Group Tie-Breaking Priority**:
    - Configurable criteria for comparing teams from different groups (where direct H2H is impossible):
      - Group Rank (e.g. all 2nd place teams ranked ahead of all 3rd place teams).
      - Total Points or Points Per Game.
      - Goal Differential (capped or uncapped).
      - Goals For (capped or uncapped).
      - Disciplinary points / Fair play.
      - Coin toss / Random draw.
  - [x] **Bracket Crossover Seeding & Auto-Populating Knockout Matchups**:
    - Define bracket matchup mapping patterns:
      - Standard crossover (e.g., 1st Group A vs 2nd Group B; 1st Group B vs 2nd Group A).
      - Re-seeding / Flexible pairings based on wildcard group origin (preventing teams from the same group meeting in quarterfinals).
    - Integrated with `TournamentScheduleView.tsx` "Resolve Seedings" action and `previewKnockoutPlaceholders` to seamlessly seed bracket games as group stage results are recorded.

- [x] **37.2 Standings Visual Qualification Indicators & Admin Controls**
  - [x] Visual qualification cutoff bars, color accents, and status badges (`"Clinched Division"`, `"Clinched Playoff"`, `"Eliminated"`, `"Wildcard"`) on public standings (`LeaguePageClient.tsx`).
  - [x] Interactive Seeding & Advancement Preview modal for tournament directors showing live bracket projections and scenarios (`TournamentScheduleView.tsx`).

---

## Step 38: Standings Mathematical Projections, Clinching/Elimination Math & Interactive "What-If" Scenario Sandbox

- [x] **38.1 Early-Season Naive Projected Bounds (Max / Min Points & Finish Range)**
  - [x] **Points Ceiling & Floor Calculator**:
    - Compute `Max Possible Points` = Current Points + (Remaining Games $\times$ Max Available Points per match, including possible bonus points).
    - Compute `Min Possible Points` = Current Points + (Remaining Games $\times$ Min Points per loss / deductions).
  - [x] **Unconstrained Finish Range**:
    - Compute `Highest Possible Finish` = 1 + Count of teams whose current points already strictly exceed this team's Max Possible Points.
    - Compute `Lowest Possible Finish` = Total Teams - Count of teams whose Max Possible Points cannot catch this team's Min Possible Points.
  - [x] **UI Presentation**:
    - Built toggleable `[Show Projections]` mode on standings table displaying `GR` (Games Remaining), `Max Pts`, `Proj. Finish` (e.g. `1st - 2nd`, `3rd`), and leader Magic Number `M#`.

- [ ] **38.2 Schedule-Constrained Collision Engine (Head-to-Head & Mutual Exclusion Graph)**
  - [ ] **Head-to-Head Point Collision**:
    - Account for remaining fixtures where contenders play each other (points conservation rule: both teams cannot concurrently receive maximum win points).
  - [ ] **Multi-Team Point Distribution Graph**:
    - Analyze sub-graphs of remaining matches among 3+ teams fighting for playoff/relegation cutoffs to calculate the true mathematical upper and lower bounds.
  - [ ] **Refined Clinch/Elimination Thresholds**:
    - Tighten the finish range as remaining schedule converges towards season finale.

- [ ] **38.3 Clinching & Elimination Detection ("Magic Numbers" & Dynamic Badges)**
  - [ ] **League & Tournament Dynamics Integration**:
    - Evaluate clinching and elimination against active advancement targets from Step 37 (Division Title, Direct Playoff Spot, Wildcard Advancement, Relegation Survival).
  - [ ] **Magic Number Calculator**:
    - Calculate the exact number of points needed by Team A (or dropped by closest chaser Team B) to guarantee a specific rank or advancement position:
      $$\text{Magic Number} = (\text{Games Remaining}_B \times \text{Pts/Win}) + \text{Pts}_B - \text{Pts}_A + 1$$
      (adjusted for active tie-breaker advantages).
  - [ ] **Status Badges & Symbols on Standings**:
    - `"c-div"` / `"y"`: Clinched Division / Conference Championship.
    - `"c-playoff"` / `"x"`: Clinched Postseason Berth / Advancement.
    - `"c-seed1"` / `"z"`: Clinched #1 Overall Seed / Home-Field Advantage.
    - `"e"`: Mathematically eliminated from division championship contention.
    - `"e-playoff"`: Mathematically eliminated from postseason/advancement contention.
    - Tooltips displaying the exact mathematical scenario (e.g., *"Eliminated: Maximum points (18) cannot reach 4th place (current 19 pts)"*).

- [ ] **38.4 Interactive "What-If" Standings Scenario Simulator Page (`/leagues/[leagueId]/scenarios`)**
  - [ ] **Dedicated What-If Sandbox Interface**:
    - Accessible via a dedicated tab on Division / League pages (`[Standings] [Schedule] [What-If Simulator]`).
    - Displays all remaining unplayed fixtures grouped by matchday / week with interactive outcome controls:
      - 1-Click Outcome Buttons: `[Home Win]`, `[Draw]`, `[Away Win]`.
      - Optional Exact Score inputs for goal differential and bonus point simulations.
  - [ ] **Real-Time Client-Side Re-Calculation**:
    - Instant reactive re-computation using the pure Standings & Tie-Breaker Engine (`@/lib/standings/standingsEngine.ts`).
    - Side-by-side or animated standings reordering with rank shift indicators (`▲ +2`, `▼ -1`, `=`).
    - Dynamic re-evaluation of clinching/elimination badges based on simulated outcomes.
  - [ ] **Smart Scenario Presets**:
    - **"Best Case for [Team]"**: Automatically simulates remaining results to maximize selected team's finish.
    - **"Worst Case for [Team]"**: Automatically simulates results that minimize selected team's finish.
    - **"Table Leader Win-Out"**: Simulates favorite teams winning remaining games.
    - **"Reset to Live"**: Restores live actual results with one click.
  - [ ] **Scenario Sharing & Export**:
    - Export simulated scenario to PDF or copy URL with encoded outcome state (`?sim=...`) so coaches, players, and directors can share "What-If" playoff paths.

---

## Future Milestone: Legacy MS Access Database Features & Historical Data Migration (`IHS Girls Soccer - Most Recent.accdb`)

> **Note**: Some underlying schema models and UI views have been built in Steps 25, 30, 33, and 35; however, importing the historical `.accdb`-exclusive tables and remaining high-school-specific schemas below are the next items on the roadmap.

- [x] **F.1 Player Awards & Honors System (`awards` / `PlayerAwards`, `PlayerAwardsEarned`)**
  - [x] Base `awards` Prisma model & `award_category` / `award_scope` enums created (Step 30.1).
  - [x] Import 18 award definitions (`PlayerAwards`) and 204 historical awards earned (`PlayerAwardsEarned`) from `.accdb` linking players, awards, and seasons.
  - [x] UI: Awards & Honors showcase tab (`TeamAwardsAndLetters.tsx` & `PlayerProfileClient.tsx`) on player profiles and team season overviews.

- [x] **F.2 High School Letterman Award Tracking (`player_season_letters` / `PlayerSeasonLetters`)**
  - [x] Schema extension for high school athletic letter tracking: `varsity_letter`, `graduation_number_patch`, `certificate`, `chevron_bar`, `sport_ball_patch`, `number_patch_needed`, `varsity_patch_needed`.
  - [x] Import 420 historical letterman records from `.accdb` (`PlayerSeasonLetters`) / auto-populate across all historical seasons.
  - [x] Business logic & UI: Auto-calculate 1st-year varsity jacket patch + sport ball vs repeat lettering chevron bars based on years of varsity participation (`autoCalculateTeamSeasonLettersAction` & `TeamAwardsAndLetters.tsx`).

- [x] **F.3 Conditioning & Fitness Testing System (`performance_tests`, `player_performance_logs` / `BeepInformation`, `BeepResults`)**
  - [x] Base schema (`performance_tests`, `player_performance_logs`) and UI (`TeamPerformance.tsx` tab) built (Step 25.2).
  - [x] Import pipeline for 91 beep test stages (`BeepInformation`) and 629 historical player fitness test results (`BeepResults`) from `.accdb`.

- [x] **F.4 Penalty Shootout Kick-by-Kick Archive (`game_events_penalties` / `ShootoutTable`)**
  - [x] Shootout schema (`game_events_penalties` with `is_shootout`, `shootout_round`, `top_of_round`) and live Shootout Console (`/shootout`) built (Step 33).
  - [x] Import pipeline for 21 historical penalty kick shootout rounds from `.accdb` (`ShootoutTable`) into `game_events_penalties`.

- [x] **F.5 Pre-2006 Historical Aggregates & Match Archives (`PastSeasonStats`, `PastStatsGameScores`)**
  - [x] Import pipeline for early program history from `.accdb` (29 pre-2006 player aggregate stat rows in `PastSeasonStats` and 33 match scores in `PastStatsGameScores`) to complete all-time school records for 2004–2006.

- [x] **F.6 Granular In-Game Tracking & Advanced Metrics from `.accdb`**
  - [x] Plus/Minus ($+/-$) rating & active playing time frozen on `player_games` (`plus_minus`, `playing_time_seconds`) and displayed across match summaries, team leaderboards, and player career profiles (Step 35).
  - [x] Backfill historical per-game individual shot counts (`Shots`), goalkeeper saves (`Saves`), and GK minutes in net (`MinInGoal`) from `.accdb` `Player-GameInfo` where not present in `hs_original.sql`.
  - [x] Travel logistics: Away match bus departure times (`departure_time`) and venue travel durations (`travel_time`).
  - [x] Legacy Inventory & Scheduling Helper (`uniform_kits`, `uniform_jerseys`, `uniform_season_kits`, `uniform_player_assignments`, `schedule_leads` migrated & surfaced via `TeamUniforms.tsx` and `ScheduleHelperModal.tsx`).



## 1. Have We Missed Tables from the Original DB?

**Yes.** The legacy MySQL dump (`u676616277_hs_original.sql`) that informed the initial migration plan did **not** contain several feature domains that were fully built and populated in your Access database.

Here are the **6 feature domains and tables** that were missed:

| Missed Table | Record Count | Purpose & Features in Original DB |
| :--- | :---: | :--- |
| **`PlayerAwards`** | 18 | Master list of high school awards: *All-District, All-Region, All-State, Overall MVP, Offensive MVP, Defensive MVP, Eagle Heart Award, Eagle Tough Award, Most Improved, Most Outstanding JV Athlete, Coaches' Choice, District Player of the Year*. |
| **`PlayerAwardsEarned`** | 204 | Historical awards earned by players per season (`AwardID`, `PlayerID`, `SeasonID`). |
| **`PlayerSeasonLetters`** | 420 | High school letterman system: tracks `Varsity Letter`, `Number Patch` (e.g. graduation year `2013`), `Certificate`, `Bar` (chevrons for subsequent lettering years), `Ball` (sport ball patch), `NumberPatchNeeded`, and `VarsityPatchNeeded`. |
| **`BeepInformation`** | 91 | Beep Test / Yo-Yo fitness testing stages (`Run` level e.g. 5.1, 9.1, 14.5, and `Distance` in meters). |
| **`BeepResults`** | 629 | Fitness testing test runs across seasons: tracks `PlayerID`, `SeasonID`, `RunDate`, `RunNo` (e.g. Run 1, Run 2), and `EndRun` (final stage achieved, e.g. `16.7`). |
| **`ShootoutTable`** | 21 | Penalty kick shootout kick-by-kick logs for tied playoff matches: tracks `Kick#`, `Kicker` player ID, `Result` (Goal/Miss), `OppKick#`, `OppResult`, Goalkeeper `GK` ID, and `Save` (True/False). |
| **`PastSeasonStats`** | 29 | Historical pre-2006 player aggregate stats (`Goals`, `Assists`, `GoalsAgainst`, `Saves`) prior to in-game event logging. |
| **`PastStatsGameScores`** | 33 | Historical match scores (`IndyScore`, `OpponentScore`) from early seasons. |

### Additional Granular Columns Missed in Migrated Tables:
- **`GamesTable`**:
  - `DepartureTime`: Bus departure time for away games (used by the team schedule and travel forms).
  - Match running totals: `CornersFor`, `CornersAgainst`, `FoulsFor`, `FoulsAgainst`, `OffsideFor`, `OffsideAgainst`.
  - `CurrentGK`: Active goalkeeper player ID.
  - Overtime / Shootout configuration: `SOifTied`, `OTifTied`, `MaxOTPeriods`, `OT1Minutes`, `OT2Minutes`, `RegPeriods`.
- **`Player-GameInfo`**:
  - `Plus` and `Minus`: Hockey-style $+/-$ rating per player per match.
  - `Shots`: Individual shot attempts taken by each player.
  - `Saves`: Individual saves made by the goalkeeper in that match.
  - `MinInGoal`: Minutes played specifically as goalkeeper (distinct from general field minutes).
  - `YellowCardReason` and `RedCardReason`: Specific infraction notes.
- **`PlayerSeasonTable`**:
  - TSSAA Eligibility & Academic compliance: `ParentLivingHome`, `Enrolled12months`, `ParticipateLastYear`, `EarnedCredits`.
  - Roles: `Captain`, `Starter`, `Varsity`, `JuniorVarsity`.
  - Jersey Numbers: `Roster#`, `AltRoster#` (alternate jersey), `GKRoster#` (goalkeeper jersey number).
  - `Picture`: Binary OLE photo storage for player headshots.
- **`LocationTable`**:
  - `TravelTime`: Estimated bus travel time to the venue (e.g. `"45 mins"`).
- **`SeasonTable`**:
  - Staff / Administration: `Principal`, `Assistant Principals`, `Athletic Director`, `TrainerName`, `ManagerName`.

---

## 2. Form Analysis: Author Thoughts, Mental Models & Workflows

By reading the extracted VBA code in [`scratch/extracted_vba/`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/), we uncovered the original business logic and design decisions:

### A. The Soccer Plus/Minus Stat System (`PublicSubs.vba`)
In [`PublicSubs.vba:L69`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/PublicSubs.vba#L69), the app maintained a full hockey-style $+/-$ tracking system:
```vb
UPDATE [Player-GameInfo] 
SET [Player-GameInfo].Plus = 1 * DSum('[PlayerPlus]', '[STATSPlusPerGame]', ...), 
    [Player-GameInfo].Minus = 1 * DSum('[PlayerMinus]', '[STATSMinusPerGame]', ...)
```
- Whenever the team scored a goal (`GoalsFor`), every player active on the pitch at that game timestamp received `+1` (Plus).
- Whenever an opponent scored (`GoalsAgainst`), every player on the pitch received `-1` (Minus).
- Generated dedicated season and career reports: `CareerPlusReport`, `CareerPlusMinusReport`, `SeasonPlusReport`, `SeasonPlusMinusReport`.

### B. High School 5-Goal Mercy Rule / Running Clock (`Form_GameStatsFormVersion3_Stoppage.vba`)
In [`Form_GameStatsFormVersion3_Stoppage.vba:L78`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/Form_GameStatsFormVersion3_Stoppage.vba#L78):
```vb
If Abs(strGF - strGA) > 5 Then StopClock = 0
```
- If the score differential exceeded 5 goals, the stoppage form automatically forced the clock to **keep running** (`StopClock = 0`), strictly mirroring TSSAA / NFHS soccer mercy rule running-clock guidelines!

### C. Goalkeeper Substitution vs. Pitch Switch (`Form_GameStatsFormVersion3_Subs.vba`)
The app distinguished between two kinds of goalkeeper changes:
1. **Bench Sub (`NewGK`)**: Bringing a fresh goalkeeper off the bench.
2. **Field Switch (`FieldGK` / `SwitchGKButton`)**: Swapping the current goalkeeper with an existing outfield player without bringing on a sub from the bench.
- When swapped, `UpdateGKMin()` finalized the outgoing keeper's minutes in net, switched `CurrentGK`, and updated `GamesTable.CurrentGK`.

### D. Varsity Letterman Allocation Logic (`Form_PlayerLetterWinners.vba`)
In [`Form_PlayerLetterWinners.vba`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/Form_PlayerLetterWinners.vba), high school letter awards followed a structured athletic rule:
- **Freshmen / Newcomers**: If `ParticipateLastYear = 0` or entering 9th grade, they were awarded their Graduation Year number patch (`NumberPatch = PlayerYearEntered9th + 4`).
- **First-Time Varsity Letter**: If `SumOfVarsity = 1`, the player received the Varsity Letter (`VarsityLetter = -1`), the Varsity Letter Jacket Patch (`VarsityPatchNeeded = -1`), the Sport Ball patch (`Ball = -1`), and a Bar (`Bar = -1`).
- **Repeat Varsity Letter**: If `SumOfVarsity > 1`, they did not need a new letter jacket patch; they received an additional chevron bar (`Bar = -1`).
- **All Participants**: Received a Certificate (`Certificate = -1`).

### E. Schedule Automation (`Form_GameScheduleForm.vba`)
In [`Form_GameScheduleForm.vba:L174-183`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/Form_GameScheduleForm.vba#L174-L183):
- Selecting a venue automatically evaluated: `If [LocationIDGames] = strHomeLocation Then [HomeGame] = -1 Else [HomeGame] = 0`.
- Selecting an opponent automatically looked up their TSSAA classification and district: if `HighSchoolClassification == "AAA"` and `HighSchoolDistrict == "12"` (Independence's district), it automatically checked `DistrictMatch = True`.

### F. Dual Interface Layouts (`FormsLayout` in `DatabaseDefaults`)
In [`Form_GameStatsFormVersion3.vba:L140-143`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/Form_GameStatsFormVersion3.vba#L140-L143):
- The app provided two live match control layouts:
  - `GameStatsFormVersion3_InGame` (Horizontal desktop view)
  - `GameStatsFormVersion3_InGameVertical` (Vertical layout for tablet or split screen)

### G. School Dynamic Theming (`TeamColors()` in `PublicSubs.vba`)
The app loaded `SchoolPrimaryColor`, `SchoolSecondaryColor`, and `SchoolTertiaryColor` from `DatabaseDefaults` (Independence High was `#002649` Navy, `#a89469` Vegas Gold, `#024930` Forest Green) and dynamically styled all buttons, detail sections, hover states, and headers to match the school colors.

### H. Automated Team Website PDF Publishing (`Form_NavigationForm.vba`)
The `Save_Reports_Click` button in [`Form_NavigationForm.vba:L173-210`](file:///d:/Development/general_soccer_app_v4/scratch/extracted_vba/Form_NavigationForm.vba#L173-L210) automatically exported 20+ formatted PDF reports into a Google Drive sync directory (`STATSFiles/`) for the team website:
- Schedules, Rosters (Varsity only, JV only, Numerical)
- Leaderboards: Career & Season Points, Goals, Assists, Plus, and Plus/Minus
- Goalkeeper Leaderboards: Saves, GAA (Goals Against Average), and Save Percentage
- Series Records vs. every opponent in program history.

---

## 3. Recommended Next Steps

1. **Complete Remaining `.accdb` Schema Extensions**:
   - [x] `awards` model created in Prisma schema (Step 30).
   - [x] `performance_tests` & `player_performance_logs` created in Prisma schema (Step 25.2).
   - [x] `game_events_penalties` shootout tracking (`is_shootout`, `shootout_round`, `top_of_round`) created in Prisma schema (Step 33).
   - [x] `playing_time_seconds` & `plus_minus` added to `player_games` and frozen across all 23 seasons (Step 35).
   - [x] Add `player_season_letters` (varsity letters, graduation patches, chevron bars, sport ball patches) to `schema.prisma`.
   - [x] Add `uniform_kits`, `uniform_jerseys`, `uniform_season_kits`, `uniform_player_assignments`, and `schedule_leads` to `schema.prisma`.
2. **Import Historical `.accdb` Data**:
   - [x] Import the 18 award definitions (`PlayerAwards`) and 204 earned player awards (`PlayerAwardsEarned`) into `awards`.
   - [x] Import / auto-calculate the historical letter winner records (`PlayerSeasonLetters`) into `player_season_letters` across all seasons.
   - [x] Import pipeline for the 91 beep test stages (`BeepInformation`) and 629 beep test results (`BeepResults`) into `performance_tests` & `player_performance_logs`.
   - [x] Import pipeline for the 21 penalty shootout kick attempts (`ShootoutTable`) into `game_events_penalties`.
   - [x] Import pipeline for the 29 pre-2006 player aggregate stat records (`PastSeasonStats`) and 33 historical game scores (`PastStatsGameScores`), plus all legacy Uniforms and ScheduleHelper rows (`scripts/migrate_accdb_and_legacy_extras.ts`).
3. **Expose Remaining Features in the Web UI**:
   - [x] **Conditioning / Performance Logs (`TeamPerformance.tsx`)** tab built for teams/coaches (Step 25.2).
   - [x] **Plus/Minus (+/-)** column & KPI cards enabled on player match summaries, team overview leaderboards, and player career profiles (Step 35).
   - [x] Build **Awards, Honors & Varsity Letters** showcase tab & management modal (`TeamAwardsAndLetters.tsx`), **Uniform Inventory** tab (`TeamUniforms.tsx`), and **Schedule Helper** modal (`ScheduleHelperModal.tsx`) on player profiles and team season overviews.