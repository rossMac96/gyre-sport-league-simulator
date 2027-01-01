# Physical Match and Visual Playback

The original positional engine was calibrated for event statistics, but could
overlap bodies, award remote catches, teleport restarts, and send every shot
through the drum. A visual consumer would expose these defects.

The engine must own continuous athlete movement, reachable ball contacts,
three-dimensional ball trajectories, and timed procedures. A renderer supplies
meshes, gait, hands, cameras, and lighting; it must not invent sporting actions.

## Implementation and Acceptance

- [x] Movement: bounded speed/acceleration, braking, body separation, and paths
  around the Collar/Ring. Test approaching and crossing bodies plus forbidden
  disk crossings; measure whole-match minimum body spacing.
- [x] Ball: physical flight/contact endpoints, height/velocity, wall bounces,
  reachable reception/interception, rolling recovery, rebounds, and goal entry
  through the actual Window. Test continuous segment transitions and reach.
- [x] Procedures: running time and elapsed time are separate; free-pass setup,
  Still Shots, intervals, and shootout throws consume physical time. Setup moves
  players toward legal targets rather than changing their positions directly.
- [x] Feed: independent actor/ball snapshots, action cues and phase; a lossless
  film collector and time sampler preserve events/contacts across frame rates.
- [x] Verification: batch/live/film deterministic parity, full test suite and
  typecheck, physical scenario probes, updated version/fingerprint with rationale,
  and a measured calibration report distinguishing remaining tuning work.

Public batch request/result types remain compatible. Event timestamps gain an
elapsed-time field. Result duration remains running match time. Live playback
uses elapsed time, including procedures; the default five-minute intervals
follow law 1.3. Randomness stays explicit and observers never consume it.

No runtime dependencies or production rendering application are introduced.

## Evidence and Limits

The final three-seed physical probe sampled 70,965 interpolated frames from
23,682 authoritative boundaries and measured a minimum visible body
separation of 0.665 m against a nominal 0.65 m body diameter, valid Collar/Ring
clearance, and no instantaneous actor-position jumps. A complete shootout film
matched 9,347 irregular live updates at their authoritative boundaries. Focused
tests cover moving catches/gathers, exact trajectory contacts, Window entry,
gate transitions, elapsed-time procedures, and observer isolation.

The visual diagnostic is a top-down rendering of actual film samples, not a
production 3D viewer. Articulated gait, reach/throw animation, hand attachment,
referee meshes, contact poses and cameras remain renderer responsibilities.
Referee returns are abstract timed transfers. Film retention scales with the
number of physics frames; the live path does not retain the full frame history.

The 400-match `gyre` calibration on engine 0.2.0 passed 19 of 20 existing bands:
18.41 scores, 24.83 points, and 64.7% Spout retention. Stronger rosters won 59 of
60 strength-gapped pairings (98.3%), exceeding the 95% upper band. This remains
a balance-tuning issue; the strict calibration command exits 1. All 400 matches
terminated, including a shootout. No calibration target was relaxed.

The reviewed replay fingerprint changed from `b3b68c91` to `36382607` because
physical contacts, procedure timing, movement and
elapsed event timestamps intentionally change the event stream. The regenerated
golden test passes (3 tests), as does the rest of the suite (181 tests), including
the loose 60-match calibration gate. Type checking and `git diff --check` pass.

Whole-match seed `term:9` exposed a gate walker trapped at a full Cinder during an
interval. Outside-to-outside paths now route around that occupied zone; the exact
seed is a regression test. Intervals also have a generous 600-second physical
failure bound with actor/roster diagnostics, so impossible future setups throw
instead of hanging or inventing completion.

## Engine 0.3: the physics-first ball

The renderer contract is unchanged. `sampleBall` still yields
`pos / height / velocity / visible / carrier / gather / flight.trajectory /
touch`, and a consumer written against 0.2 needs no edit. What changed is
underneath it: until 0.2 a shot's or a pass's fate was drawn at release and
the trajectory was bent to agree with the draw, so the visible flight was an
illustration of a decided outcome. In 0.3 the throw is executed with an error
drawn from the thrower's skill, the ball is integrated, and the outcome is
read off where the flight stops -- a hand that reaches it, the aperture at the
instant it meets the drum face, the coping, the roof, the floor. The
trajectory a renderer draws is now the reason for the result rather than a
picture of it, and `touch` marks a contact that physically happened at a
position a hand could occupy.

The 400-match `gyre` calibration on engine 0.3.0 passes all twenty strict
bands and every liveness band (README): 22.52 scores, 30.07 points, 61.3%
Spout retention, and stronger rosters winning 55 of 60 strength-gapped
pairings. The reviewed replay fingerprint moved from `c611716c` to `0374e3d7`
because every drawn outcome the old resolvers produced is gone from the
stream. No calibration target was relaxed.

## The catch, read off the hands

The engine's side of this is a change, not a layer: a receiver is ruled at the
closest approach of the ball to his body rather than at the first touch of his
fingertips, the price reads the posture that instant implies, one draw grades
the contact clean, bobble or fumble, and a ball nobody threw -- a rebound, a
knock-down, a bobble -- may be taken out of the air by anyone who has read it
(`docs/design/02-engine.md` 12.5, "The catch"). The golden moved; at 400
matches the bands are where they were, with "balls over the coping" (3.08 in
[0, 3], 2.73 before on the same seeds) a coin flip at its bound like Spout
retention: ablations and a fresh 60-match sample move it both ways. What reaches the renderer: `ball.gather.catch` carries the
catch the resolver ruled -- `grade` (clean or bobble), `extension`, `side`,
`blind`, `hands`, `relSpeed`, `loose` -- and `sampleGather` pops a bobbled ball
out of the hands and back over the gather, so the ball the picture draws is
juggled without the rig deciding anything; `ball.flight.touch.kind` is what the
last hand did, and a loose flight launched by a fumble or a knock is stamped
with the touch that spilled it; `ball.flight.hands` now exists on loose flights
too, so the reach the rig already reads off the trajectory fires for rebounds.
Absent, every field is the catch as it was.
