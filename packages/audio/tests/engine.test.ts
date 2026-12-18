import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "../src/engine.ts";
import { playSequence } from "../src/sequence.ts";

type Call = [method: string, value: number, time: number];

// A param that only records what is scheduled on it. Like a real AudioParam
// before the audio thread renders, `.value` keeps its default.
function fakeParam(value = 0) {
  const calls: Call[] = [];
  const record = (method: string) => (v: number, t: number) => {
    calls.push([method, v, t]);
  };
  return {
    value,
    calls,
    setValueAtTime: record("setValueAtTime"),
    linearRampToValueAtTime: record("linearRampToValueAtTime"),
    exponentialRampToValueAtTime: record("exponentialRampToValueAtTime"),
    setTargetAtTime: record("setTargetAtTime"),
    cancelScheduledValues: () => {},
  };
}

type FakeNode = {
  stopped: boolean;
  onended?: () => void;
  frequency: ReturnType<typeof fakeParam>;
  [key: string]: unknown;
};

function fakeNode(defaults: Record<string, number> = {}): FakeNode {
  const node: Record<string, unknown> = {
    stopped: false,
    connect: () => {},
    disconnect: () => {},
    start: () => {},
    stop: () => {
      node.stopped = true;
    },
  };
  const proxy = new Proxy(node, {
    get(target, prop: string) {
      if (!(prop in target)) target[prop] = fakeParam(defaults[prop]);
      return target[prop];
    },
  });
  return proxy as FakeNode;
}

function fakeContext() {
  const oscillators: FakeNode[] = [];
  const filters: FakeNode[] = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    destination: fakeNode(),
    createOscillator() {
      const node = fakeNode({ frequency: 440 });
      oscillators.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = fakeNode({ frequency: 350, Q: 1 });
      filters.push(node);
      return node;
    },
    createGain: () => fakeNode({ gain: 1 }),
    createDelay: () => fakeNode(),
    createStereoPanner: () => fakeNode(),
  };
  return { ctx: ctx as unknown as AudioContext, oscillators, filters };
}

const tone = {
  source: { type: "sine" as const, frequency: 440 },
  envelope: { attack: 0, decay: 0.1 },
};

describe("render", () => {
  it("scales a filter's configured cutoff by velocity", () => {
    const { ctx, filters } = fakeContext();
    render(
      ctx,
      { ...tone, filter: { type: "lowpass", frequency: 4000 } },
      {
        velocity: 0.5,
      },
    );

    expect(filters[0].frequency.calls).toContainEqual([
      "setValueAtTime",
      3000,
      0,
    ]);
  });

  it("stops sound-level effect LFOs once the sound ends", () => {
    const { ctx, oscillators } = fakeContext();
    render(ctx, { layers: [tone], effects: [{ type: "chorus" }] });

    // The effect chain is built first, so its two LFOs come before the source.
    const [lfoL, lfoR, source] = oscillators;
    const lfos = [lfoL, lfoR];

    source.onended?.();
    for (const lfo of lfos) expect(lfo.stopped).toBe(true);
  });
});

describe("playSequence", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("plays every step of a sequence that doesn't loop", () => {
    vi.useFakeTimers();
    const { ctx } = fakeContext();
    const played: number[] = [];
    const step = (n: number) => () => {
      played.push(n);
      return undefined;
    };

    playSequence(ctx, [
      { sound: step(1), at: 0 },
      { sound: step(2), at: 0.25 },
      { sound: step(3), at: 0.5 },
    ]);

    // Move the audio clock along with the timers, 25 ms at a time.
    for (let i = 0; i < 40; i++) {
      (ctx as { currentTime: number }).currentTime += 0.025;
      vi.advanceTimersByTime(25);
    }

    expect(played).toEqual([1, 2, 3]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
