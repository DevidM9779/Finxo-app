import * as Comlink from 'comlink';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { startComparison, startProjection } from '@/workers/projectionClient';

const input = { profile: sampleProfile, horizonPeriods: 12, seed: 1 };
const answer = { ok: false, reason: 'too-large' } as const;

/** What the fake worker does with a call. */
let reply: () => Promise<typeof answer>;
let workers: FakeWorker[] = [];

/** Stands in for a Worker: the other end of a MessageChannel answers through Comlink. */
class FakeWorker {
  private readonly channel = new MessageChannel();
  private readonly onError: (() => void)[] = [];
  readonly run = vi.fn<(input: unknown) => Promise<typeof answer>>(() => reply());
  readonly terminate = vi.fn(() => {
    this.channel.port1.close();
    this.channel.port2.close();
  });

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    Comlink.expose({ runProjection: this.run, runComparison: this.run }, this.channel.port2);
    workers.push(this);
  }

  postMessage(message: unknown): void {
    this.channel.port1.postMessage(message);
  }

  addEventListener(type: string, listener: EventListener): void {
    if (type === 'error') {
      this.onError.push(() => {
        listener(new Event('error'));
      });
    } else {
      this.channel.port1.addEventListener(type, listener);
    }
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.channel.port1.removeEventListener(type, listener);
  }

  start(): void {
    this.channel.port1.start();
  }

  crash(): void {
    this.onError.forEach((listener) => {
      listener();
    });
  }
}

const onlyWorker = (): FakeWorker => {
  const [worker, ...others] = workers;
  if (!worker || others.length > 0) {
    throw new Error('Expected exactly one worker.');
  }
  return worker;
};

beforeEach(() => {
  workers = [];
  reply = () => Promise.resolve(answer);
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('startProjection (AC-15, EC-14)', () => {
  it('passes the input to a module worker, and stops it after the result', async () => {
    await expect(startProjection(input).result).resolves.toEqual(answer);
    const worker = onlyWorker();
    expect(worker.url.pathname).toMatch(/projection\.worker\.ts$/);
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.run).toHaveBeenCalledExactlyOnceWith(input);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('stops the worker when it is cancelled', () => {
    reply = () => new Promise(() => undefined);
    startProjection(input).cancel();
    expect(onlyWorker().terminate).toHaveBeenCalledOnce();
  });

  it('rejects and stops the worker when it fails to run', async () => {
    reply = () => new Promise(() => undefined);
    const { result } = startProjection(input);
    onlyWorker().crash();
    await expect(result).rejects.toThrow('The projection worker failed.');
    expect(onlyWorker().terminate).toHaveBeenCalled();
  });

  it('rejects when the worker cannot start', async () => {
    vi.stubGlobal(
      'Worker',
      vi.fn(function refuse() {
        throw new Error('blocked');
      }),
    );
    await expect(startProjection(input).result).rejects.toThrow('blocked');
  });

  it('rejects and stops the worker when the call throws', async () => {
    reply = () => Promise.reject(new Error('boom'));
    await expect(startProjection(input).result).rejects.toThrow('boom');
    expect(onlyWorker().terminate).toHaveBeenCalledOnce();
  });
});

describe('startComparison (AC-11)', () => {
  it('passes the input to the same worker file, and stops it after the result', async () => {
    await expect(startComparison(input).result).resolves.toEqual(answer);
    const worker = onlyWorker();
    expect(worker.url.pathname).toMatch(/projection\.worker\.ts$/);
    expect(worker.run).toHaveBeenCalledExactlyOnceWith(input);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('stops the worker when it is cancelled', () => {
    reply = () => new Promise(() => undefined);
    startComparison(input).cancel();
    expect(onlyWorker().terminate).toHaveBeenCalledOnce();
  });

  it('rejects and stops the worker on an error', async () => {
    reply = () => Promise.reject(new Error('boom'));
    await expect(startComparison(input).result).rejects.toThrow('boom');
    expect(onlyWorker().terminate).toHaveBeenCalledOnce();
  });
});
