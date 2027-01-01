# The catch, read off the hands

Date: 9 September 2026. Branch `spatial-movement`. Engine `src/engine/**`
(the resolver, the execution model, the gather, the pass price, the snapshot).
The golden fingerprint moves, because a receiver's hands now behave differently;
every calibration band must still pass at 400.

## 1. What is wrong

A catch is one draw at the first instant the ball touches a cylinder.

- **The hands meet the ball at the fingertips.** `contactAt` returns the
  first instant the ball enters the reach envelope, so a pass thrown at a
  receiver's chest is ruled at the edge of his reach, a metre from his
  body, on its way in. Every catch is a full-stretch catch, and the
  distance from the body -- the one thing that separates a chest catch
  from a one-handed grab -- is not a number the engine has.
- **The receiver has no front.** `catchQuality` reads relative speed,
  height, a moving flag and the nearest marker. A receiver running away
  from the passer takes the ball over his shoulder at the same price as
  one standing square to it. `facing` exists for the picture and the
  resolver never reads it.
- **One defender counts.** A catch in traffic is priced against the
  nearest marker only; the second and third bodies inside two metres are
  invisible.
- **A catch is clean or it is gone.** One roll; success is a quarter-second
  gather that is the same for a fingertip grab and a chest catch, and
  `reactUntilT` follows it. There is no bobble, no juggle, no secure, and
  nothing a marginal catch costs the carrier afterwards.
- **A ball in the air belongs to nobody but the named receiver.** `roleOf`
  gives a loose flight no role at all: a rebound off the drum, a knocked
  down pass, a bobble that pops up, all fall to the floor before anyone may
  touch them, past bodies standing under them with their hands up. In a
  hands sport a ball in the air within reach is a ball that gets caught.
- **The picture cannot tell.** The snapshot omits `contacts` and
  `resolution`; a fumble and a catch look identical to the rig at the
  instant of contact, and the gather carries nothing about the catch that
  began it.

## 2. Principle

**The catch is geometry first and a draw second, and everything about it
is published.** The resolver finds the instant the hands want the ball
(the closest approach, not the first touch), reads the posture that
instant implies -- how far from the body, from which side, how far behind
the eyes, how many hands, how fast, in how much traffic -- prices that
posture on the catching attribute, draws once, and grades the result. The
grade sets the gather, the gather sets the beat before the next decision
and the strip hazard during it, and the posture rides on the gather so the
rig draws the catch the engine ruled. Nothing here is decided for the
picture, and every new field is absent when it does not apply.

## 3. Engine

### 3.1 The posture (`physics/catch.ts`, RNG-free)

`catchPosture(receiver, ball, reach)` returns:

| field | meaning |
|---|---|
| `extension` | plan distance from the body axis to the ball over the reach radius, 0 at the body, 1 at the fingertips |
| `side` | signed lateral of the ball in the receiver's own frame, -1 left to +1 right, normalised by the reach |
| `blind` | 0 for a ball arriving into the face, 1 for one arriving from behind the eyes; `facing` is the velocity past 1 m/s and the ball's own approach direction below it, so a standing receiver is never blind |
| `hands` | 2 inside `CATCH_TWO_HAND` of extension with the ball inside a shoulder's width of the axis, else 1 |
| `relSpeed` | closing speed of the ball on the hands |
| `speed` | the receiver's own speed |
| `traffic` | the sum over opponents inside `MARKED_RANGE` of their closeness, each swung by shadowing, capped at `CATCH_TRAFFIC_CAP` |

### 3.2 The instant

For a `receiver` candidate the contact instant is the closest approach of
the ball to the body inside the envelope, clamped to the interval the ball
is inside it, and deferred to a later slice when it has not come yet. An
interceptor's or a scavenger's instant is unchanged: the first touch. The
ordering rule (earliest hand first, id on a tie) is unchanged, so a
defender's hand between the ball's entry and the receiver's chest is
resolved first, which is what a deflection is.

### 3.3 The price and the grade (`execution.ts`)

`catchQuality(attrs, fatigue, posture, loose)` is one logit:

```
CATCH_BASE + CATCH_SKILL * (catching - centre)
  - CATCH_SPEED * max(0, relSpeed - CATCH_EASY_SPEED)
  - CATCH_HEIGHT * max(0, |height - CATCH_IDEAL_HEIGHT| - CATCH_BAND)
  - CATCH_MOVING * clamp(speed / CATCH_STRIDE_SPEED, 0, 1)
  - CATCH_MARKED * traffic
  - CATCH_BLIND * blind
  - CATCH_STRETCH * max(0, extension - CATCH_TWO_HAND) / (1 - CATCH_TWO_HAND)
  - CATCH_LOOSE (a ball nobody threw to him)
  - 0.5 * (mistakeGain - 1)
```

`pHold = sigmoid(logit)` is the chance the ball stays with him at all --
the number the old model drew -- and `pClean = sigmoid(logit -
CATCH_CLEAN_MARGIN)` the chance it stays cleanly. One uniform draw grades
the contact `clean`, `bobble` or `fumble`. A leap divides the odds as it
did.

### 3.4 The gather (`loop.ts hold`, `ballMotion.ts sampleGather`)

The gather's duration is the grade's: `BALL_GATHER_SECONDS` clean,
`CATCH_BOBBLE_GATHER` for a bobble, plus `CATCH_STRETCH_GATHER * extension`
for the distance a one-handed ball has to be brought in. `reactUntilT`
follows the gather as before. During a bobble the strip hazard is
multiplied by `CATCH_BOBBLE_STRIP`: a juggled ball under a presser's hand
is a turnover waiting to happen. `sampleGather` pops a bobbled ball
`CATCH_BOBBLE_POP` metres on a half sine over the gather, so the ball the
rig draws leaves the hands and comes back; a clean gather is the line it
was. The gather carries `catch: { grade, extension, side, blind, hands,
relSpeed, loose }` for the presentation.

### 3.5 Loose balls in the air

`launchRebound` gives a loose flight a `hands` map: everyone on the floor
reads it after his own lane reaction; the athlete it just came off reads
it after `CATCH_JUGGLE_REACT`, which is what a juggle is. `roleOf` names
them `scavenger`; a scavenger's contact is a catch priced with
`CATCH_LOOSE` and graded like any other. A scavenged ball is the ground
pickup's bookkeeping in the air: the `catch` event with `loose`, the
telemetry count, the turnover when a dropped ball changes sides, a blocked
or missed shot's waiting `shot` event, occupancy on play. A loose flight
whose origin is a `recover` or a Still Shot is not scavenged. The
`hands`-driven movement target stays on passes only: who chases a rebound
is still the `ball` mode's decision, so the field does not empty toward
every rebound.

### 3.6 The price adapter (`actions/pass.ts`)

`passProbabilities` builds the posture it expects: extension 0 (a pass is
aimed at the hands), `blind` from the receiver's velocity against the lane,
`traffic` from the defenders, the receiver's speed continuous. The lane
defenders and the lateral and vertical terms are untouched.

### 3.7 Events and the snapshot

`catch` gains `grade?: "bobble"` and `hands?: 1` (absent is a clean,
two-handed catch); the incomplete `pass`/`wallPass` gains `brokenBy?` when
a defender knocked it down, so a knock is no longer invisible in the
stream. `FlightState.touch` gains `kind`, and a fumble or a knock stamps
the loose flight it launches with the touch that spilled it, so the rig
knows a ball that just left an athlete's hands did so against his will.
The snapshot's `gather` already clones whole and carries `catch`.

## 4. Constants (`positional/constants.ts`, the CATCH banner)

`CATCH_STRIDE_SPEED 4`, `CATCH_BLIND 0.9`, `CATCH_STRETCH 1.2`,
`CATCH_TWO_HAND 0.6`, `CATCH_TRAFFIC_CAP 1.6`, `CATCH_LOOSE 0.8`,
`CATCH_CLEAN_MARGIN 1.6`, `CATCH_BOBBLE_GATHER 0.55`,
`CATCH_STRETCH_GATHER 0.12`, `CATCH_BOBBLE_STRIP 2.5`,
`CATCH_BOBBLE_POP 0.22`, `CATCH_JUGGLE_REACT 0.12`. Each with its
rationale beside it. `CATCH_BASE` may move to hold the completion rate the
old model produced; `probe:catching` measures it.

## 5. Verification

- `tests/catching.test.ts`: the posture (extension, side, blind, hands,
  traffic); the price monotone in every term and `pClean < pHold`; a
  receiver ruled at the closest approach and not the first touch; a
  bobble gathers longer and pops; a rebound under a body is caught in the
  air and a blocked shot still emits its `shot`; a fumble stamps the spill;
  presence gates (a gather without `catch` samples as it did).
- `probe:catching` (`src/calibrate/probeCatching.ts`): completion, drop,
  bobble, one-hand, blind, aerial-loose rates over N matches.
- Golden regenerated with `probe:fingerprint`; calibration at 400.
