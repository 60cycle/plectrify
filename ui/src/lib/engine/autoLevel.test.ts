import { describe, expect, it } from 'vitest';
import {
  chainKey,
  formatTrimDb,
  HOT_TARGET_PEAK_DB,
  levelModeFor,
  STAGE_PEAK_DB,
  LOUDNESS_TARGET_RMS_DB,
  planAutoLevel,
  type AutoLevelInput,
  type LevelStats,
} from './autoLevel';
import type { RoutingState } from './types';

const at = (peakDb: number, rmsDb: number, seconds = 4): LevelStats => ({ peakDb, rmsDb, seconds });

/** A serial rack with each module's pre-trim capture; output defaults to the
    last module's level after its trim. */
function input(
  modules: { id: string; peak: number; rms: number; trimDb?: number; bypassed?: boolean }[],
  overrides: Partial<AutoLevelInput> = {},
): AutoLevelInput {
  const last = modules[modules.length - 1];
  return {
    rack: modules.map((m) => ({ id: m.id, bypassed: !!m.bypassed, trimDb: m.trimDb })),
    routing: { groups: [] },
    capture: {
      playedSeconds: 4,
      input: at(-12, -26),
      output: last
        ? at(last.peak + (last.trimDb ?? 0), last.rms + (last.trimDb ?? 0))
        : at(-12, -26),
      modules: modules.map((m) => ({ id: m.id, ...at(m.peak, m.rms) })),
    },
    modules: 'hot',
    loudness: 'normal',
    outputGainDb: 0,
    ...overrides,
  };
}

describe('planAutoLevel — only when too hot', () => {
  it('leaves modules under full scale alone', () => {
    const plan = planAutoLevel(input([{ id: 'boost', peak: -6, rms: -20 }]));
    expect(plan.trims).toEqual([]);
  });

  it('turns a module over full scale down to just under it', () => {
    const plan = planAutoLevel(input([{ id: 'amp', peak: 4, rms: -8 }]));
    expect(plan.trims).toEqual([{ id: 'amp', fromDb: 0, toDb: HOT_TARGET_PEAK_DB - 4 }]);
  });

  it('never turns a module up, even one it turned down before', () => {
    const plan = planAutoLevel(input([{ id: 'amp', peak: -20, rms: -30, trimDb: -6 }]));
    expect(plan.trims).toEqual([]);
  });

  it('counts the module’s current trim when deciding it is too hot', () => {
    // Plugin peaks at -2, under full scale — but its +4 trim takes it over.
    const plan = planAutoLevel(input([{ id: 'eq', peak: -2, rms: -15, trimDb: 4 }]));
    expect(plan.trims).toEqual([{ id: 'eq', fromDb: 4, toDb: HOT_TARGET_PEAK_DB + 2 }]);
  });

  it('carries a change forward so a module the change already cures is left alone', () => {
    // The boost is 6 dB over; turning it down 9 dB takes the amp after it
    // from 2 dB over to 7 dB under, so the amp needs nothing.
    const plan = planAutoLevel(
      input([
        { id: 'boost', peak: 6, rms: -10 },
        { id: 'amp', peak: 2, rms: -10 },
      ]),
    );
    expect(plan.trims.map((t) => t.id)).toEqual(['boost']);
  });

  it('skips bypassed modules and ones the capture never heard', () => {
    const plan = planAutoLevel({
      ...input([
        { id: 'off', peak: 6, rms: -6, bypassed: true },
        { id: 'unheard', peak: 6, rms: -6 },
      ]),
    });
    plan.trims.forEach((t) => expect(t.id).not.toBe('off'));
    const unheard = planAutoLevel({
      ...input([{ id: 'unheard', peak: 6, rms: -6 }]),
      capture: {
        playedSeconds: 4,
        input: at(-12, -26),
        output: at(-12, -26),
        modules: [{ id: 'unheard', ...at(6, -6, 0) }],
      },
    });
    expect(unheard.trims).toEqual([]);
  });

  it('ignores changes smaller than half a dB', () => {
    const plan = planAutoLevel(input([{ id: 'amp', peak: -2.8, rms: -15, trimDb: 0 }]));
    expect(plan.trims).toEqual([]);
  });

  it('clamps to the trim range', () => {
    const plan = planAutoLevel(input([{ id: 'fuzz', peak: 40, rms: 20 }]));
    expect(plan.trims[0].toDb).toBe(-24);
  });
});

describe('planAutoLevel — gain staging', () => {
  // The input is measured at -26 dB RMS (see `input`).
  const stage = { modules: 'stage' as const };

  it('brings a module that loses level back up to unity', () => {
    // An EQ that comes out 8 dB quieter than it goes in.
    const plan = planAutoLevel(input([{ id: 'eq', peak: -20, rms: -34 }], stage));
    expect(plan.trims).toEqual([{ id: 'eq', fromDb: 0, toDb: 8 }]);
  });

  it('lets a boost keep its push while it stays under the headroom mark', () => {
    // +6 dB of boost, peaks at -8: what it is for, so it is left alone.
    const plan = planAutoLevel(input([{ id: 'boost', peak: -8, rms: -20 }], stage));
    expect(plan.trims).toEqual([]);
  });

  it('brings a hot boost down to the headroom mark, keeping the rest of its push', () => {
    // +12 dB, peaks at -1: down to -6, which still leaves it 7 dB of push.
    const plan = planAutoLevel(input([{ id: 'boost', peak: -1, rms: -14 }], stage));
    expect(plan.trims).toEqual([{ id: 'boost', fromDb: 0, toDb: STAGE_PEAK_DB + 1 }]);
  });

  it('never takes a module below unity to reach the headroom mark', () => {
    // Fed hot already: 2 dB of gain, peaks at -4. Unity (-2) is above -6.
    const plan = planAutoLevel(
      input([{ id: 'drive', peak: -4, rms: -24 }], {
        ...stage,
        capture: {
          playedSeconds: 4,
          input: at(-6, -26),
          output: at(-4, -24),
          modules: [{ id: 'drive', ...at(-4, -24) }],
        },
      }),
    );
    expect(plan.trims).toEqual([{ id: 'drive', fromDb: 0, toDb: -2 }]);
  });

  it('starts from the plugin’s own level, undoing a boost an earlier pass flattened', () => {
    const plan = planAutoLevel(input([{ id: 'boost', peak: -8, rms: -20, trimDb: -6 }], stage));
    expect(plan.trims).toEqual([{ id: 'boost', fromDb: -6, toDb: 0 }]);
  });

  it('still keeps a module under full scale', () => {
    // Unity would need 22 dB on a module already peaking at -4.
    const plan = planAutoLevel(input([{ id: 'comp', peak: -4, rms: -48 }], stage));
    expect(plan.trims).toEqual([{ id: 'comp', fromDb: 0, toDb: HOT_TARGET_PEAK_DB + 4 }]);
  });
});

describe('planAutoLevel — splits', () => {
  const routing: RoutingState = {
    groups: [
      {
        id: 'g',
        position: 1,
        lanes: [
          { id: 'l1', name: 'A', gain: 1, pan: 0, muted: false, soloed: false },
          { id: 'l2', name: 'B', gain: 1, pan: 0, muted: true, soloed: false },
        ],
      },
    ],
  };

  it('levels the modules inside lanes and skips a muted lane', () => {
    const plan = planAutoLevel({
      rack: [
        { id: 'pre', bypassed: false },
        { id: 'a', bypassed: false, laneId: 'l1' },
        { id: 'b', bypassed: false, laneId: 'l2' },
        { id: 'post', bypassed: false },
      ],
      routing,
      capture: {
        playedSeconds: 4,
        input: at(-12, -26),
        output: at(-6, -20),
        modules: [
          { id: 'pre', ...at(-10, -24) },
          { id: 'a', ...at(5, -8) },
          { id: 'b', ...at(5, -8) },
          { id: 'post', ...at(-6, -20) },
        ],
      },
      modules: 'hot',
      loudness: 'normal',
      outputGainDb: 0,
    });
    expect(plan.trims.map((t) => t.id)).toEqual(['a']);
  });
});

describe('planAutoLevel — output', () => {
  it('aims the chain at the chosen loudness', () => {
    const plan = planAutoLevel(input([{ id: 'amp', peak: -10, rms: -30 }], { loudness: 'normal' }));
    expect(plan.outputGainDb).toBe(LOUDNESS_TARGET_RMS_DB.normal - -30);
  });

  it('takes the new module trims into account', () => {
    // The amp is turned down 7 dB, so the output must make up for it.
    const plan = planAutoLevel(input([{ id: 'amp', peak: 4, rms: -14 }], { loudness: 'quiet' }));
    expect(plan.trims[0].toDb).toBe(-7);
    expect(plan.outputGainDb).toBe(LOUDNESS_TARGET_RMS_DB.quiet - (-14 - 7));
  });

  it('holds back when the loudest peak would be far over the ceiling', () => {
    // A very peaky signal: loudness alone would add 13 dB to a -2 dBFS peak.
    const plan = planAutoLevel(input([{ id: 'clean', peak: -2, rms: -36 }], { loudness: 'loud' }));
    expect(plan.outputGainDb).toBe(-1 + 2 - -2);
  });

  it('leaves the output alone when the change is small or it was never measured', () => {
    expect(
      planAutoLevel(input([{ id: 'amp', peak: -10, rms: -23 }], { outputGainDb: 0 })).outputGainDb,
    ).toBeNull();
    const unmeasured = input([{ id: 'amp', peak: -10, rms: -30 }]);
    unmeasured.capture.output = at(-10, -30, 0);
    expect(planAutoLevel(unmeasured).outputGainDb).toBeNull();
  });
});

describe('levelModeFor', () => {
  it('follows the setting after a chain change', () => {
    expect(levelModeFor('auto', 'hot')).toBe('hot');
    expect(levelModeFor('auto', 'stage')).toBe('stage');
  });

  it('gain-stages every module when the player presses LEVEL', () => {
    expect(levelModeFor('manual', 'hot')).toBe('stage');
    expect(levelModeFor('manual', 'stage')).toBe('stage');
  });
});

describe('chainKey', () => {
  const routing: RoutingState = { groups: [] };
  const rack = [
    { id: 'a', name: 'Boost' },
    { id: 'b', name: 'Amp' },
  ];

  it('changes when a module is added, replaced or moved', () => {
    const key = chainKey(rack, routing);
    expect(chainKey([...rack, { id: 'c', name: 'IR' }], routing)).not.toBe(key);
    expect(chainKey([rack[0], { id: 'b2', name: 'Other amp' }], routing)).not.toBe(key);
    expect(chainKey([rack[1], rack[0]], routing)).not.toBe(key);
  });

  it('ignores everything that is not the chain itself', () => {
    const key = chainKey(rack, routing);
    const tweaked = rack.map((m) => ({ ...m, bypassed: true, trimDb: -4, params: [] }));
    expect(chainKey(tweaked, routing)).toBe(key);
  });
});

describe('formatTrimDb', () => {
  it('always prints one decimal, with a real minus sign', () => {
    expect(formatTrimDb(0)).toBe('0.0');
    expect(formatTrimDb(-0.01)).toBe('0.0');
    expect(formatTrimDb(2)).toBe('+2.0');
    expect(formatTrimDb(-4.5)).toBe('−4.5');
    expect(formatTrimDb(-24)).toBe('−24.0');
  });
});
