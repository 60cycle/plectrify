import type { LaneMix, RackModule, RoutingState } from './types';

/**
 * Auto level: the rules that turn one measurement of the chain into a trim
 * for every module and a level for the output, all at once.
 *
 * The engine measures (see `RackProcessor::startLevelCapture`): while the
 * guitar is played it records the peak and RMS of what each module's plugin
 * puts out *before* that module's trim, of what the first module is fed, and
 * of what the whole chain puts out before the master gain. This module decides
 * what to do with those figures and is pure, so the rules are pinned by tests
 * rather than by ear.
 *
 * Changing one module's trim changes what every module after it is fed. The
 * walk below therefore goes in signal order and carries the change forward,
 * estimating each module's new level as its measured level moved by the
 * change upstream. That is exact for the linear modules (EQs, IRs, delays) and
 * an approximation for the ones that are not (an amp sim fed 3 dB less does not
 * put out exactly 3 dB less) — close enough to land in range, and the next
 * capture corrects what is left.
 */

/** One point of the chain, as the engine measured it while the guitar played. */
export interface LevelStats {
  peakDb: number;
  rmsDb: number;
  /** Playing time counted at this point; 0 means it was never measured. */
  seconds: number;
}

/** One whole measurement. `modules` are before each module's trim. */
export interface LevelCaptureResult {
  playedSeconds: number;
  input: LevelStats;
  output: LevelStats;
  modules: (LevelStats & { id: string })[];
}

/**
 * How auto level treats each module.
 * - `hot`: only a module that goes over full scale is turned down, to just
 *   under it. Everything else keeps its trim, so a boost still drives the amp
 *   the way it was set. The default.
 * - `stage`: gain staging. Every module is set afresh from its plugin's own
 *   output (trim 0): one that comes out quieter than it goes in is brought back
 *   up to unity, so switching it on never drops the level; one that adds level
 *   keeps that push — a boost or a drive is *for* driving what follows — until
 *   its peaks pass `STAGE_PEAK_DB`, where it is brought down to that headroom
 *   mark but never below unity.
 *
 * There is deliberately no "every module at unity" rule. It was the first
 * version of the LEVEL button, and it took the push out of every boost in
 * front of an amp: levelled, the rig sounded different, not just even.
 */
export type AutoLevelModules = 'hot' | 'stage';
export const AUTO_LEVEL_MODULES: readonly AutoLevelModules[] = ['hot', 'stage'];

/**
 * Which rule a levelling pass uses. The automatic pass after a chain change
 * follows the setting (`hot` by default: it only fixes what clips, so a change
 * never moves a sound the player already set). The global LEVEL button is the
 * player asking for the whole rig to be set, so it always gain-stages every
 * module.
 */
export function levelModeFor(
  trigger: 'auto' | 'manual',
  setting: AutoLevelModules,
): AutoLevelModules {
  return trigger === 'manual' ? 'stage' : setting;
}

/** The output level auto level aims the whole chain at. */
export type AutoLevelLoudness = 'quiet' | 'normal' | 'loud';
export const AUTO_LEVEL_LOUDNESS: readonly AutoLevelLoudness[] = ['quiet', 'normal', 'loud'];

/** Seconds of playing a capture needs before it is acted on: long enough to
    hear a few notes and a chord, short enough not to notice the wait. */
export const AUTO_LEVEL_LISTEN_SECONDS = 4;

/** The trim range; the engine's `ModuleLevelProcessor` clamps to the same. */
export const MIN_TRIM_DB = -24;
export const MAX_TRIM_DB = 12;

/** The output's master gain range (the status bar's OUT fader). */
export const MIN_OUTPUT_GAIN_DB = -24;
export const MAX_OUTPUT_GAIN_DB = 24;

/** A module whose output peaks above this is "too hot": over full scale. */
export const HOT_PEAK_DB = -0.1;
/** Where a too-hot module is brought down to: a little headroom under full scale. */
export const HOT_TARGET_PEAK_DB = -3;
/** Gain staging's headroom mark: a module that adds level may push its peaks up
    to here and no further (unless unity already lies above it). */
export const STAGE_PEAK_DB = -6;

/** The chain's output RMS each loudness aims at. A guitar's peaks sit some
    15–20 dB over its RMS, so "loud" still leaves its peaks near full scale
    for the limiter to catch only the odd one. */
export const LOUDNESS_TARGET_RMS_DB: Readonly<Record<AutoLevelLoudness, number>> = {
  quiet: -28,
  normal: -23,
  loud: -18,
};
/** The output limiter's ceiling (`OutputLimiter::ceiling`). */
export const LIMITER_CEILING_DB = -1;
/** How far over the ceiling the loudest peak of a capture may be set, leaving
    the limiter to shave it: a little, so "loud" is not held back by one
    transient, and never so much that the limiter is working all the time. */
export const LIMITER_ALLOWANCE_DB = 2;

/** Changes smaller than this are not made: a re-level that moves a trim by a
    fraction of a dB is noise, and every change is a toast and an undo. */
export const MIN_CHANGE_DB = 0.5;

/** The engine's `levelCaptureRead` reply, checked: anything malformed reads
    as an unmeasured point rather than as a level. */
export function normalizeLevelCapture(raw: unknown): LevelCaptureResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const stats = (value: unknown): LevelStats => {
    const v = (value ?? {}) as Record<string, unknown>;
    const num = (x: unknown, fallback: number) =>
      typeof x === 'number' && Number.isFinite(x) ? x : fallback;
    return {
      peakDb: num(v.peakDb, -100),
      rmsDb: num(v.rmsDb, -100),
      seconds: Math.max(0, num(v.seconds, 0)),
    };
  };
  return {
    playedSeconds: typeof r.playedSeconds === 'number' ? Math.max(0, r.playedSeconds) : 0,
    input: stats(r.input),
    output: stats(r.output),
    modules: (Array.isArray(r.modules) ? r.modules : [])
      .filter(
        (m): m is Record<string, unknown> => !!m && typeof (m as { id?: unknown }).id === 'string',
      )
      .map((m) => ({ id: m.id as string, ...stats(m) })),
  };
}

/** A capture point with no playing time behind it says nothing. */
const measured = (stats: LevelStats | undefined): stats is LevelStats =>
  !!stats && stats.seconds > 0 && Number.isFinite(stats.peakDb) && Number.isFinite(stats.rmsDb);

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
/** Trims and gains move in half-dB steps, the resolution the card's bar and
    the toast show. */
const roundHalf = (db: number) => Math.round(db * 2) / 2;
const dbToPower = (db: number) => Math.pow(10, db / 10);
const powerToDb = (power: number) => (power > 0 ? 10 * Math.log10(power) : -100);

export interface AutoLevelInput {
  rack: readonly Pick<RackModule, 'id' | 'bypassed' | 'missing' | 'laneId' | 'trimDb'>[];
  routing: RoutingState;
  capture: LevelCaptureResult;
  modules: AutoLevelModules;
  loudness: AutoLevelLoudness;
  outputGainDb: number;
}

export interface AutoLevelChange {
  id: string;
  fromDb: number;
  toDb: number;
}

export interface AutoLevelPlan {
  /** Every module whose trim changes, with where it was and where it goes. */
  trims: AutoLevelChange[];
  /** The output's new master gain, or null to leave it where it is. */
  outputGainDb: number | null;
  /** The master gain before, for the undo. */
  previousOutputGainDb: number;
}

/** What a point in the walk knows about the signal arriving there: how much
    the new trims upstream have moved it (dB), and how loud it was measured
    (RMS, dB, before any of the new trims) — the reference gain staging
    measures a module's own gain against. */
interface Arriving {
  deltaDb: number;
  rmsDb: number | null;
}

/**
 * Works out the new trims and output level from one capture. Bypassed and
 * missing modules pass their input through and keep their trims (it does not
 * apply while they are off); so does a module the capture never heard.
 */
export function planAutoLevel(input: AutoLevelInput): AutoLevelPlan {
  const { rack, routing, capture, modules: mode } = input;
  const stats = new Map(capture.modules.map((m) => [m.id, m]));
  const trims: AutoLevelChange[] = [];

  /** One module: decide its trim, and say what it hands on. */
  const visit = (module: AutoLevelInput['rack'][number], arriving: Arriving): Arriving => {
    const current = module.trimDb ?? 0;
    const capturePoint = stats.get(module.id);
    if (module.bypassed || module.missing || !measured(capturePoint)) return arriving;

    // What the plugin would peak at with the new upstream trims in place.
    const peak = capturePoint.peakDb + arriving.deltaDb;

    let next = current;
    if (mode === 'stage') {
      // Set afresh from the plugin's own level, so a trim from an earlier pass
      // or a hand drag is not carried into this one.
      next = 0;
      // The trim that would put out what the module is fed. The upstream change
      // moves its input and output alike, so it cancels: it is the measured
      // difference.
      const unity = arriving.rmsDb !== null ? arriving.rmsDb - capturePoint.rmsDb : null;
      // A module that loses level comes back up to unity…
      if (unity !== null && next < unity) next = unity;
      // …and one that adds it keeps its push up to the headroom mark, but is
      // never taken below unity to get there.
      if (peak + next > STAGE_PEAK_DB) next = Math.max(STAGE_PEAK_DB - peak, unity ?? -Infinity);
    }
    // Either mode: never leave a module over full scale.
    if (peak + next > HOT_PEAK_DB) next = Math.min(next, HOT_TARGET_PEAK_DB - peak);
    // `hot` only ever turns down, and only a module that was too hot.
    if (mode === 'hot') next = Math.min(current, next);

    next = clamp(roundHalf(next), MIN_TRIM_DB, MAX_TRIM_DB);
    if (Math.abs(next - current) < MIN_CHANGE_DB) next = current;
    if (next !== current) trims.push({ id: module.id, fromDb: current, toDb: next });

    return {
      deltaDb: arriving.deltaDb + (next - current),
      // Measured with the old trim: the reference for whatever comes next.
      rmsDb: capturePoint.rmsDb + current,
    };
  };

  const serial = rack.filter((m) => !m.laneId);
  let arriving: Arriving = {
    deltaDb: 0,
    rmsDb: measured(capture.input) ? capture.input.rmsDb : null,
  };
  let serialIndex = 0;
  const runSerialTo = (until: number) => {
    for (; serialIndex < Math.min(until, serial.length); serialIndex++)
      arriving = visit(serial[serialIndex], arriving);
  };

  for (const group of [...routing.groups].sort((a, b) => a.position - b.position)) {
    runSerialTo(group.position);
    const lanes = group.lanes.filter((lane) => laneAudible(group, lane));
    const outs = lanes.map((lane) => {
      let laneArriving = arriving;
      for (const module of rack.filter((m) => m.laneId === lane.id))
        laneArriving = visit(module, laneArriving);
      return { lane, arriving: laneArriving };
    });
    if (outs.length > 0) {
      // Downstream of the merge: the change is taken from the lane that moved
      // least, which can only over-estimate what follows and so only ever
      // asks the next module for more headroom, never less. The reference
      // level is the lanes' sum through their mixers' gains.
      const powers = outs
        .filter((o) => o.arriving.rmsDb !== null)
        .map((o) => dbToPower((o.arriving.rmsDb as number) + gainDb(o.lane.gain)));
      arriving = {
        deltaDb: Math.max(...outs.map((o) => o.arriving.deltaDb)),
        rmsDb: powers.length === outs.length ? powerToDb(powers.reduce((a, b) => a + b, 0)) : null,
      };
    }
  }
  runSerialTo(serial.length);

  return {
    trims,
    outputGainDb: planOutputGain(input, arriving.deltaDb),
    previousOutputGainDb: input.outputGainDb,
  };
}

/** The master gain that puts the chain at the chosen loudness, given how far
    the new trims move what the chain puts out. Null when the output was not
    measured, or when the change would be too small to make. */
function planOutputGain(input: AutoLevelInput, chainDeltaDb: number): number | null {
  const { output } = input.capture;
  if (!measured(output)) return null;

  const rms = output.rmsDb + chainDeltaDb;
  const peak = output.peakDb + chainDeltaDb;
  const toLoudness = LOUDNESS_TARGET_RMS_DB[input.loudness] - rms;
  const toCeiling = LIMITER_CEILING_DB + LIMITER_ALLOWANCE_DB - peak;
  const next = clamp(
    roundHalf(Math.min(toLoudness, toCeiling)),
    MIN_OUTPUT_GAIN_DB,
    MAX_OUTPUT_GAIN_DB,
  );
  return Math.abs(next - input.outputGainDb) < MIN_CHANGE_DB ? null : next;
}

function laneAudible(group: RoutingState['groups'][number], lane: LaneMix): boolean {
  const anySoloed = group.lanes.some((l) => l.soloed);
  return (
    (!group.activeLaneId || group.activeLaneId === lane.id) &&
    !lane.muted &&
    (!anySoloed || lane.soloed)
  );
}

const gainDb = (gain: number) => (gain > 0 ? 20 * Math.log10(gain) : -100);

/**
 * The part of the rack that decides whether a new measurement is owed: which
 * modules there are, which plugin each hosts, and where it sits. A module
 * added, removed, replaced or moved, or a split made or taken apart, all
 * change it; a knob, a bypass or a trim do not — the player turning something
 * up is not a reason to turn it back. A rig load re-mints every id and so
 * changes it too, which is why the controller takes changes made while the
 * engine is busy as a new baseline rather than as a reason to listen.
 */
export function chainKey(
  rack: readonly Pick<RackModule, 'id' | 'name' | 'laneId'>[],
  routing: RoutingState,
): string {
  return JSON.stringify([
    rack.map((m) => [m.id, m.name, m.laneId ?? '']),
    routing.groups.map((g) => [g.id, g.position, g.lanes.map((l) => l.id)]),
  ]);
}

/** A trim for display: "+2.0", "−4.5", "0.0". */
export function formatTrimDb(db: number): string {
  // Always one decimal: a readout that switched between "−2" and "−2.5" as
  // a bar was dragged changed shape on every step and read as jumping.
  if (Math.abs(db) < 0.05) return '0.0';
  return (db > 0 ? '+' : '−') + Math.abs(db).toFixed(1);
}
