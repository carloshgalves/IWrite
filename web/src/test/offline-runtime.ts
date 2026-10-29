import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, vi } from "vitest";

const restorations: (() => void)[] = [];
afterEach(() => { while (restorations.length) restorations.pop()!(); });

// Real worker clock/message code, fresh volatile state per simulated browser process.
export function offlineRuntime() {
  for (const property of ["locks", "serviceWorker"]) {
    const original = Object.getOwnPropertyDescriptor(navigator, property);
    restorations.push(() => {
      if (original) Object.defineProperty(navigator, property, original);
      else Reflect.deleteProperty(navigator, property);
    });
  }
  let locked = false, queued = 0;
  const waiting: (() => void)[] = [];
  const locks = {
    request: (_name: string, callback: () => unknown): Promise<unknown> => {
      queued++;
      return new Promise((resolve, reject) => {
        const run = () => {
          locked = true;
          // Different tab callbacks may run while this tab is in synchronous storage code.
          // Only the shared origin-wide mutex prevents that interleaving at a commit.
          let result;
          try { result = callback(); } catch (error) { result = Promise.reject(error); }
          Promise.resolve(result).then(resolve, reject).finally(() => {
            locked = false; waiting.shift()?.();
          });
        };
        if (locked) waiting.push(run); else run();
      });
    },
  };
  const handlers: Record<string, ((event: unknown) => void)[]> = {};
  runInNewContext(readFileSync("public/offline-sw.js", "utf8"), {
    self: { addEventListener: (name: string, fn: (event: unknown) => void) => { (handlers[name] ??= []).push(fn); } },
    performance, Date, Map, Number,
  });
  let holdInvalid: ((deliver: () => void) => void) | undefined;
  let holdReply: ((data: unknown, deliver: () => void) => void) | undefined;
  let holdSeed: { stage: "processing" | "reply"; pause: (resume: () => void) => void } | undefined;
  class Channel {
    closed = false;
    port1 = { onmessage: null as null | ((event: { data: unknown }) => void),
      onmessageerror: null as null | (() => void), close: () => { this.closed = true; } };
    port2 = { postMessage: (data: unknown) => {
      const deliver = () => { if (!this.closed) this.port1.onmessage?.({ data }); };
      if (holdReply) holdReply(data, deliver);
      else if ((data as { invalid?: boolean } | null)?.invalid && holdInvalid) holdInvalid(deliver);
      else deliver();
    }, close() {} };
  }
  const worker = {
    postMessage: (data: unknown, ports: unknown[]) => {
      const seed = (data as { type?: string })?.type === "OFFLINE_CLOCK_SEED";
      const process = () => {
        const replyPorts = seed ? [{ postMessage: (value: unknown) => {
          const deliver = () => (ports[0] as { postMessage: (data: unknown) => void }).postMessage(value);
          if (holdSeed?.stage === "reply") holdSeed.pause(deliver);
          else deliver();
        } }] : ports;
        handlers.message.forEach(handler => handler({ data, ports: replyPorts, waitUntil: (promise: Promise<unknown>) => promise }));
      };
      if (seed && holdSeed?.stage === "processing") holdSeed.pause(process);
      else process();
    },
  };
  vi.stubGlobal("MessageChannel", Channel);
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true, value: { getRegistration: async () => ({ active: worker }) },
  });
  return {
    locks,
    holdClockReply: () => {
      let release!: () => void, response: unknown;
      const reached = new Promise<void>(resolve => {
        holdReply = (data, deliver) => { holdReply = undefined; response = data; release = deliver; resolve(); };
      });
      return { reached, get response() { return response; },
        release: () => { holdReply = undefined; release?.(); } };
    },
    holdSeedClock: (stage: "processing" | "reply") => {
      let release!: () => void;
      const reached = new Promise<void>(resolve => {
        holdSeed = { stage, pause: resume => { release = resume; resolve(); } };
      });
      return { reached, release: () => { holdSeed = undefined; release?.(); } };
    },
    holdInvalidClockReply: () => {
      let release!: () => void;
      const reached = new Promise<void>(resolve => {
        holdInvalid = deliver => { release = deliver; resolve(); };
      });
      return { reached, release: () => { holdInvalid = undefined; release?.(); } };
    },
    get queued() { return queued; },
    hold: async () => {
      let release!: () => void, acquired!: () => void;
      const reached = new Promise<void>(resolve => { acquired = resolve; });
      const pending = locks.request("iwrite-offline-commit", () => new Promise<void>(resolve => { release = resolve; acquired(); }));
      await reached;
      return { release, pending };
    },
  };
}
