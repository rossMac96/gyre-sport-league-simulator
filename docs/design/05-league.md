# Gyre League Layer: design (Rev 1.0, September 2026)

## What was missing

The engine simulated one match and forgot it. Above the seam there were three
committed primitives (`schedule.ts`, `standings.ts`, `playoffs.ts`) and a quick
engine written so that something could be tested at season scale, and nothing
that used them. The TDD is silent on competitions, squads beyond match day
(seven on the pitch, up to five substitutes) and any economy, so this layer is
a set of design decisions, recorded here and in `src/league/constants.ts`.

## Shape

```
src/league/           state model + season engine (Part A)
  types.ts            LeagueState: plain JSON; frozen Player records + parallel PlayerCareer
  constants.ts        every league number, banner-organised, with its reason
  config.ts           LeagueConfig; absent == {} == defaults, byte for byte
  phases.ts guards.ts the ten-phase pipeline and the legal-action table
  engine.ts           conductor: createLeague, beginMatchday/finishMatchday, advancePhase, advanceSeason
  effects/*.ts        one PhaseDefinition per phase
  matchday.ts         prepare -> simulate -> ingest, in fixture-id order (sharding-safe)
  ingest.ts           result -> box, table, totals, records, suspensions, injuries, news
  availability.ts     who travels; carry-over reaches the engine only via MatchModifiers
  value.ts contracts.ts trades.ts draft.ts freeAgency.ts development.ts awards.ts
  frontOffice.ts coaches.ts scouting.ts   club identity, coach careers, opponent reports (see 06-ai.md)
  actions.ts          human mutations: value-returning, never throw, never advance time
  control/            GameController, Observation, GameAction + HINTS, validation, save envelope (Part B)
                      edit.ts: the commissioner's player patch, outside the action union (invariant 6)
src/cli/              gm.ts (one-shot), repl.ts, verbs.ts (one dispatch table), shardSim.ts, args.ts, engines.ts
```

Phase pipeline: `preseason -> regularSeason -> playoffs -> awards -> draftLottery
-> draft -> resign -> freeAgency -> development -> offseason`, wrapping with
`season + 1`. Time is matchdays; there is no civil calendar.

## Rules that carry the layer

1. **The master stream never advances.** `state.rngState` is forked, never
   drawn: `seasonRng(state) = Rng.fromState(rngState).fork("y<season>")`, then
   one labelled fork per effect (`src/rng/labels.ts`). A fixture's stream is
   `fork("match:<fixtureId>")`, so a matchday's fixtures are independent and a
   sharded run is byte-identical to the inline one (`prepareMatchday` /
   `ingestMatchday`, results folded in fixture-id order).
2. **Rosters are always sorted by player id.** The engine iterates the roster in
   order, so an unsorted roster would make a resumed save depend on transaction
   history.
3. **Plain JSON, deleted keys.** Optional keys are deleted rather than set to
   `undefined`; `canonicalJson` writes sorted keys and omits `undefined`. The
   replay `stableStringify` is not used for saves because it writes `null` for
   `undefined`, which would turn an absent presence-gated key into a present one.
4. **Carry-over enters through composites.** The seam returns stats only. Knocks
   and emergency appearances are multiplicative `MatchModifiers`; availability is
   which players are in the request. A healthy player's composites are the plain
   `resolveComposites(raw, anthro)`.
5. **Human-facing outcomes are values.** Every mutation returns
   `{ ok, value } | { ok, error: { code, message } }`; the controller's `act`
   is total. Only programmer errors (`LeagueError`) throw.
6. **The acting club is always the human club.** No `GameAction` carries a team
   id except `setHumanTeam`; viewing another club is `observe({ teamId })`, a read.
   The one mutation that reaches any club is the commissioner's
   `GameController.editPlayer` (`control/edit.ts`), and it is deliberately not a
   `GameAction`: keeping it out of the union keeps the promise above true and
   keeps it out of `legalActions`, where an agent would read it as a move it is
   allowed to make. An edit is a patch (absent key means unchanged), ratings and
   measurements are clamped rather than refused, it draws no RNG, and every
   downstream figure — payroll, cap space, role fit, valuation — is derived, so
   an edit reaches them without a recomputation step.
7. **Club-relative trade value.** `valueTo(team, player, in|out)` adds a need
   bonus for an incoming player who improves the weakest starting role and
   discounts an outgoing player who is third or deeper at his best role. That is
   what lets both sides of a trade clear the acceptance margin; a
   club-independent value made mutual acceptance impossible.
8. **Awards draw no RNG.** Ties break by id; a race that cannot be held is omitted.
9. **Physics settings are absent by default and reach the engine as a ruleset.**
   `LeagueConfig.gravityMps2`, `LeagueConfig.spoutElevationDeg`,
   `LeagueConfig.spoutSpeedMps` and `LeagueConfig.rotationRpm` are the
   moon-physics, ejection-velocity and Keep-rotation knobs. Both are *optional* rather than defaulted, on
   purpose: `LEAGUE_SAVE_VERSION` has no migration path, so a required field with
   a default would land in every save already on disk as `undefined`. A league
   that sets neither sends no `ruleset` at all (`rulesetFor`), which is the same
   request the layer sent before the settings existed. `SaveInfo` reports each
   only when set, so an Earth league with a rolling Spout reads exactly as it did.
   `gm new` takes `--moon`, `--gravity g`, `--spout-elevation deg`,
   `--spout-speed mps` and `--rotation-rpm rev`; `--gravity` wins over `--moon` so a stated value is never
   silently overridden. In-league they are changed through the `setMatchPhysics`
   action, whose fields are tri-state — a number sets, `null` clears, an absent key
   leaves alone — so one knob can move without the payload carrying the others.
   A league with non-default physics settings is outside the TDD 14 calibration
   bands by construction — `calibrate:match` measures the specified sport on
   Earth, and a moon league measured against those bands is reporting a FAIL for
   having been asked for.

## Economy (abstract units)

Soft cap 100, floor 70, hard ceiling 130, contracts 1..25 over 1..4 seasons.
Asks are quadratic between value 45 (minimum) and 75 (maximum): measured player
values centre at 55.8 (sd 5.9), so a fourteen-man squad costs about 72 and a
star a real share of the cap. Re-signing may exceed the soft cap, never the
ceiling; minimum deals are always allowed. Rookie scale 8 at pick one decaying
0.9 a pick to a floor of 2; round two pays 1.

## Measured facts the design leans on

- Positional match: about 4.8 s of CPU (8 matches in 38 s on engine 0.2.0). A
  16-club double round robin is 240 fixtures, so `advance` shards matchdays over
  worker threads by default on the positional engine (`--shards k`, default one
  per core less two); the quick engine runs inline.
- Quick engine credits `foulsMajor`, `dismissed`, `secondsPlayed` for the bench
  and emits no events, which is enough to drive suspensions and injuries at
  season scale in tests.
- With `DRAFT_CLASS_PER_TEAM = 2` and two rounds every prospect was drafted and
  the free-agent pool emptied; three per club leaves one undrafted per club a
  year and the market alive.

## Driver contract

`node --run gm -- <verb> <save.json> [args]` loads, runs one controller
operation, writes the save back atomically if it mutated (undo sidecar taken
first), prints JSON. `repl` reads the same verbs from stdin, one JSON line per
command, and writes after every mutating command. `help` is a JSON document.
Exit codes: 0 ok, 1 internal, 2 usage, 3 save, 4 rejected action under
`--strict`. Pure reads leave the file byte-identical (asserted in
`tests/gmCli.test.ts`).
