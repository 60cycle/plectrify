import { SvelteSet } from 'svelte/reactivity';
import type { EngineBridge } from '../../lib/engine/EngineBridge';
import {
  AUTO_LEVEL_LISTEN_SECONDS,
  chainKey,
  levelModeFor,
  planAutoLevel,
  type AutoLevelChange,
} from '../../lib/engine/autoLevel';
import type {
  AppSettings,
  EngineBusyState,
  ModuleLevels,
  RackModule,
  RoutingState,
  StatusState,
} from '../../lib/engine/types';

/** What the controller reads, at the moment it needs it. App's own state. */
export interface AutoLevelContext {
  rack: RackModule[];
  routing: RoutingState;
  status: StatusState;
  settings: AppSettings;
  busy: EngineBusyState;
}

/** Why a capture is running: the chain changed with auto level on (the
    automatic pass, which only fixes what clips), or the user pressed LEVEL,
    which works with it off too and gain-stages every module of the rig (see
    `levelModeFor`). */
type Reason = 'auto' | 'manual';

/** The last levelling, for the toast and its Undo. */
export interface AutoLevelResult {
  trims: AutoLevelChange[];
  output: { fromDb: number; toDb: number } | null;
  reason: Reason;
  /** The chain this was measured on; Undo is offered only while it stands. */
  key: string;
}

/** How long the toast stays up on its own. */
const RESULT_SHOWN_MS = 8000;
/** How long the cards keep their level bars up after a levelling, with the
    modules it changed highlighted: long enough to see what moved. */
const CHANGES_SHOWN_MS = 3000;
/** How long the LIMIT pill holds after the limiter last acted: a pill that
    flickered at the status rate could not be read. */
const LIMIT_HOLD_MS = 1000;
/** Gain reduction under this is not shown: the limiter shaving half a dB off
    the odd transient is it doing its job unnoticed. */
const LIMIT_SHOWN_DB = -0.5;
/** A capture the engine reports as not armed this long after being asked for
    is asked for again (the request, or its status echo, was dropped). */
const REARM_AFTER_MS = 1500;

/**
 * Auto level, the page's half (the rules are in `lib/engine/autoLevel.ts`, the
 * measuring in the engine). Driven from App's engine callbacks rather than
 * from effects: `chainChanged` after a rack or routing push, `busyChanged`
 * after a busy push, `statusTick` after each status push.
 *
 * - A change to the chain (see `chainKey`) arms a capture when auto level is
 *   on. While the engine is busy — loading a rig, restoring the session —
 *   changes only move the baseline: a saved rig carries its own trims, and
 *   re-levelling it on load would overrule them.
 * - The capture counts only playing time, so it waits for the guitar however
 *   long that takes; once it has heard `AUTO_LEVEL_LISTEN_SECONDS` it is read,
 *   planned and applied in one go, and a toast offers Undo.
 * - It also keeps the page-side state the cards and the bar show: the live
 *   module levels, which modules have clipped since the user last looked
 *   (latched), which trims auto level set, and whether the limiter is acting.
 */
export class AutoLevelController {
  phase = $state<'idle' | 'listening'>('idle');
  /** 0–1 of the playing time a capture needs. */
  progress = $state(0);
  result = $state<AutoLevelResult | null>(null);
  /** Live per-module levels, at the status rate. */
  levels = $state.raw<ModuleLevels>({});
  /** Modules that have clipped since their badge was last cleared. */
  readonly clipped = new SvelteSet<string>();
  /** Modules whose current trim auto level set (this session). */
  readonly autoTrimmed = new SvelteSet<string>();
  /** The limiter's deepest reduction in the last hold window, or 0. */
  limitingDb = $state(0);
  /** What the last levelling (or its Undo) did to each module it changed, in
      dB, for a few seconds after — the cards highlight those modules. */
  changes = $state.raw<Record<string, number>>({});
  /** Set for the same few seconds, changes or not. */
  private holding = $state(false);

  /** Whether every card shows its level bar right now: while a capture
      listens, so the player sees what is being measured, and for a moment
      after one is applied, so they see what changed. */
  get levelsShown(): boolean {
    return this.phase === 'listening' || this.holding;
  }

  private key: string | null = null;
  private reason: Reason = 'auto';
  private reading = false;
  private armedAt = 0;
  private lastLimitAt = 0;
  private resultTimer: ReturnType<typeof setTimeout> | undefined;
  private changesTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly engine: EngineBridge,
    private readonly ctx: () => AutoLevelContext,
  ) {}

  /** Subscribes to the module levels; returns the unsubscribe. */
  connect(): () => void {
    const off = this.engine.subscribeModuleLevels((levels) => {
      this.levels = levels;
      for (const [id, level] of Object.entries(levels))
        if (level.clipped && !this.clipped.has(id)) this.clipped.add(id);
    });
    return () => {
      off();
      clearTimeout(this.resultTimer);
      clearTimeout(this.changesTimer);
      if (this.phase === 'listening') this.engine.stopLevelCapture();
    };
  }

  /** After a rack or routing push. */
  chainChanged(): void {
    const { rack, routing, settings, busy } = this.ctx();
    const key = chainKey(rack, routing);
    if (key === this.key) return;
    const first = this.key === null;
    this.key = key;
    // The ids a badge or an AUTO chip names may be gone.
    const ids = new Set(rack.map((m) => m.id));
    for (const id of this.clipped) if (!ids.has(id)) this.clipped.delete(id);
    for (const id of this.autoTrimmed) if (!ids.has(id)) this.autoTrimmed.delete(id);
    if (this.result && this.result.key !== key) this.dismiss();

    if (first || busy.isBusy) {
      this.cancel();
      return;
    }
    // A capture the user asked for starts over on the new chain; otherwise
    // the automatic pass runs if the switch is on.
    if (this.phase === 'listening' && this.reason === 'manual') this.listen('manual');
    else if (settings.autoLevel) this.listen('auto');
    else this.cancel();
  }

  /** After a busy push: a load that just finished leaves its rack as the
      baseline, not as a change. */
  busyChanged(): void {
    const { rack, routing, busy } = this.ctx();
    if (busy.isBusy) this.cancel();
    this.key = chainKey(rack, routing);
  }

  /** After a status push. */
  statusTick(): void {
    const { status, settings } = this.ctx();
    const now = performance.now();
    if (status.limiterReductionDb < LIMIT_SHOWN_DB) {
      this.limitingDb =
        now - this.lastLimitAt < LIMIT_HOLD_MS
          ? Math.min(this.limitingDb, status.limiterReductionDb)
          : status.limiterReductionDb;
      this.lastLimitAt = now;
    } else if (this.limitingDb !== 0 && now - this.lastLimitAt >= LIMIT_HOLD_MS) {
      this.limitingDb = 0;
    }

    if (this.phase !== 'listening') return;
    // Switched off mid-capture: drop the automatic pass, never a LEVEL press.
    if (this.reason === 'auto' && !settings.autoLevel) {
      this.cancel();
      return;
    }
    const seconds = status.levelCaptureSeconds;
    if (seconds < 0) {
      if (now - this.armedAt > REARM_AFTER_MS) this.arm();
      return;
    }
    this.progress = Math.min(1, seconds / AUTO_LEVEL_LISTEN_SECONDS);
    if (seconds >= AUTO_LEVEL_LISTEN_SECONDS && !this.reading) void this.finish();
  }

  /** The global LEVEL: measure and set every module of the rig and the
      output (gain staging, see `levelModeFor`), with the auto-level switch
      on or off. */
  levelNow(): void {
    this.listen('manual');
  }

  cancel(): void {
    if (this.phase === 'listening') this.engine.stopLevelCapture();
    this.phase = 'idle';
    this.progress = 0;
  }

  /** Put back what the last levelling changed. */
  undo(): void {
    const result = this.result;
    if (!result) return;
    this.dismiss();
    if (result.key !== this.key) return;
    this.engine.setModuleTrims(result.trims.map((t) => ({ id: t.id, trimDb: t.fromDb })));
    this.showChanges(result.trims.map((t) => ({ id: t.id, fromDb: t.toDb, toDb: t.fromDb })));
    for (const t of result.trims) this.autoTrimmed.delete(t.id);
    if (result.output) this.engine.setStatus({ outputGainDb: result.output.fromDb });
  }

  dismiss(): void {
    clearTimeout(this.resultTimer);
    this.result = null;
  }

  /** The user set a module's trim by hand: it is theirs now, not auto's. */
  setTrim(id: string, trimDb: number): void {
    this.autoTrimmed.delete(id);
    this.clipped.delete(id);
    this.engine.setModuleTrims([{ id, trimDb }]);
  }

  clearClip(id: string): void {
    this.clipped.delete(id);
  }

  /** Highlights the modules a levelling moved, then lets the bars go. A pass
      that moved nothing still holds the bars up for the moment, so a LEVEL
      press always ends on something to look at. */
  private showChanges(trims: readonly AutoLevelChange[]): void {
    clearTimeout(this.changesTimer);
    this.changes = Object.fromEntries(trims.map((t) => [t.id, t.toDb - t.fromDb]));
    this.holding = true;
    this.changesTimer = setTimeout(() => {
      this.changes = {};
      this.holding = false;
    }, CHANGES_SHOWN_MS);
  }

  private listen(reason: Reason): void {
    this.reason = reason;
    this.phase = 'listening';
    this.progress = 0;
    this.arm();
  }

  private arm(): void {
    this.armedAt = performance.now();
    this.engine.startLevelCapture();
  }

  private async finish(): Promise<void> {
    this.reading = true;
    const key = this.key;
    const capture = await this.engine.readLevelCapture();
    this.reading = false;
    const { rack, routing, status, busy } = this.ctx();
    // The chain changed while the reply was on its way: that change has
    // already re-armed, and this reading describes a chain that is gone.
    if (this.phase !== 'listening' || key !== this.key || busy.isBusy) return;
    // Not enough yet after all (a reply from just before a re-arm): keep going.
    if (!capture || capture.playedSeconds < AUTO_LEVEL_LISTEN_SECONDS) return;

    const reason = this.reason;
    this.cancel();
    const plan = planAutoLevel({
      rack,
      routing,
      capture,
      modules: levelModeFor(reason),
      outputGainDb: status.outputGainDb,
    });
    if (plan.trims.length > 0)
      this.engine.setModuleTrims(plan.trims.map((t) => ({ id: t.id, trimDb: t.toDb })));
    for (const t of plan.trims) {
      this.autoTrimmed.add(t.id);
      this.clipped.delete(t.id);
    }
    this.showChanges(plan.trims);
    if (plan.outputGainDb !== null) this.engine.setStatus({ outputGainDb: plan.outputGainDb });

    const changed = plan.trims.length > 0 || plan.outputGainDb !== null;
    // An automatic pass that changed nothing says nothing; one the user asked
    // for always answers.
    if (!changed && reason === 'auto') return;
    clearTimeout(this.resultTimer);
    this.result = {
      trims: plan.trims,
      output:
        plan.outputGainDb === null
          ? null
          : { fromDb: plan.previousOutputGainDb, toDb: plan.outputGainDb },
      reason,
      key: key ?? '',
    };
    this.resultTimer = setTimeout(() => (this.result = null), RESULT_SHOWN_MS);
  }
}
