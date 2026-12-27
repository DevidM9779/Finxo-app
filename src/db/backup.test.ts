import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createBackup, MAX_BACKUP_BYTES, MAX_IMPORTED_RUNS, readBackup } from '@/db/backup';
import { db, PROFILE_SCHEMA_VERSION } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const exportedAt = new Date('2026-12-24T18:30:15.250Z');

const fileOf = (text: string) => new Blob([text], { type: 'application/json' });

/** A valid profile with every list full, every name as long as JSON can make it, and huge amounts. */
function createFullProfile(): FinancialProfile {
  let lastId = 0;
  // JSON writes each of these control characters as six bytes: \u0001.
  const item = () => {
    lastId += 1;
    return { id: testId(lastId), name: '\u0001'.repeat(60) };
  };
  const fill = <T>(length: number, create: (index: number) => T) =>
    Array.from({ length }, (_, index) => create(index));
  const amount = Number.MAX_SAFE_INTEGER;

  const earners = fill(2, () => ({
    ...item(),
    grossMonthlyIncome: amount,
    benefitPremiums: amount,
  }));
  const debts = fill(20, () => ({
    ...item(),
    form: 'amortized',
    loanType: 'mortgage',
    balance: amount,
    aprBps: 9_999,
    paymentTerms: { kind: 'term', remainingTermMonths: 600 },
  }));
  return FinancialProfileSchema.parse({
    startMonth: '2026-12',
    birthYear: 1986,
    earners,
    otherIncomes: fill(20, () => ({ ...item(), monthlyAmount: amount })),
    expenses: fill(100, () => ({ ...item(), category: 'transportation', monthlyAmount: amount })),
    debts,
    accounts: fill(20, () => ({
      ...item(),
      type: 'roth-401k',
      balance: amount,
      monthlyContribution: amount,
      allocation: { stocksBps: 3_333, bondsBps: 3_333, cashBps: 3_334 },
      employerMatch: { tiers: fill(3, () => ({ matchRateBps: 20_000, payShareBps: 3_333 })) },
      earnerId: earners[0]?.id,
    })),
    assets: fill(20, (index) => ({ ...item(), marketValue: amount, debtId: debts[index]?.id })),
    assumptions: {
      ...sampleProfile.assumptions,
      filingStatus: 'married-filing-jointly',
      taxOverrides: { federal: amount, socialSecurity: amount, medicare: amount, state: amount },
    },
    scenarios: [
      {
        ...item(),
        changes: fill(50, (index) => ({
          id: item().id,
          kind: 'extra-payment',
          debtId: debts[index % debts.length]?.id,
          extraPayment: { kind: 'recurring', amount, fromPeriod: 100, untilPeriod: 599 },
        })),
      },
    ],
  });
}

describe('createBackup (AC-19)', () => {
  it('writes the profile with the app, the schema version and the time in UTC', () => {
    expect(JSON.parse(createBackup(sampleProfile, exportedAt))).toEqual({
      app: 'finxo',
      schemaVersion: PROFILE_SCHEMA_VERSION,
      exportedAt: '2026-12-24T18:30:15.250Z',
      profile: sampleProfile,
    });
  });

  it('stays under the size limit for the largest profile, which can be read back (AC-23)', async () => {
    const profile = createFullProfile();
    const file = fileOf(createBackup(profile, exportedAt));
    expect(file.size).toBeLessThan(MAX_BACKUP_BYTES);
    await expect(readBackup(file)).resolves.toMatchObject({ ok: true, profile });
  });
});

describe('readBackup', () => {
  it('returns what createBackup wrote, for any profile with at most 1,000 runs (AC-19)', async () => {
    await fc.assert(
      fc.asyncProperty(
        profileArbitrary({ maxRuns: 1_000 }),
        fc.date({ min: new Date(0), max: new Date('2099-12-31'), noInvalidDate: true }),
        async (profile, date) => {
          await expect(readBackup(fileOf(createBackup(profile, date)))).resolves.toEqual({
            ok: true,
            profile,
            exportedAt: date.toISOString(),
            adjustments: [],
          });
        },
      ),
    );
  });

  // These use the app's own database: it is the only one that readBackup could write to by mistake.
  describe('with a saved profile', () => {
    const saved = { ...sampleProfile, otherIncomes: [] };

    beforeEach(async () => {
      await db.profiles.clear();
      await profileRepository.save(saved);
    });

    afterEach(async () => {
      vi.unstubAllGlobals();
      await db.profiles.clear();
    });

    it('writes nothing and makes no network request (AC-20)', async () => {
      const request = vi.fn();
      vi.stubGlobal('fetch', request);
      vi.stubGlobal('XMLHttpRequest', request);
      vi.stubGlobal('WebSocket', request);
      vi.stubGlobal('navigator', { sendBeacon: request });

      await expect(
        readBackup(fileOf(createBackup(sampleProfile, exportedAt))),
      ).resolves.toMatchObject({ ok: true, profile: sampleProfile });

      await expect(profileRepository.load()).resolves.toEqual(saved);
      await expect(db.profiles.count()).resolves.toBe(1);
      expect(request).not.toHaveBeenCalled();
    });

    it('is restored by a separate save, which replaces the profile (AC-20)', async () => {
      const result = await readBackup(fileOf(createBackup(sampleProfile, exportedAt)));
      expect(result.ok).toBe(true);
      if (result.ok) {
        await profileRepository.save(result.profile);
      }
      await expect(profileRepository.load()).resolves.toEqual(sampleProfile);
      await expect(db.profiles.count()).resolves.toBe(1);
    });
  });
});

/** The parts of a valid Backup, to change one at a time. */
const envelope = {
  app: 'finxo',
  schemaVersion: PROFILE_SCHEMA_VERSION,
  exportedAt: exportedAt.toISOString(),
  profile: sampleProfile,
};
const withRuns = (runs: number) => ({
  ...envelope,
  profile: { ...sampleProfile, assumptions: { ...sampleProfile.assumptions, runs } },
});
const readJson = (value: unknown) => readBackup(fileOf(JSON.stringify(value)));

describe('readBackup refuses bad files (AC-22)', () => {
  it('reads a file of exactly the size limit (EC-17)', async () => {
    const file = fileOf(createBackup(sampleProfile, exportedAt).padEnd(1_048_576));
    expect(file.size).toBe(MAX_BACKUP_BYTES);
    await expect(readBackup(file)).resolves.toMatchObject({ ok: true, profile: sampleProfile });
  });

  it('refuses a file one byte larger without reading it (EC-17)', async () => {
    const file = fileOf(createBackup(sampleProfile, exportedAt).padEnd(1_048_577));
    const text = vi.spyOn(file, 'text');
    await expect(readBackup(file)).resolves.toEqual({ ok: false, reason: 'too-large' });
    expect(text).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty file', ''],
    ['broken JSON', createBackup(sampleProfile, exportedAt).slice(0, -1)],
    ['100,000 open brackets', '['.repeat(100_000)],
    ['100,000 nested lists', '['.repeat(100_000) + ']'.repeat(100_000)],
    ['null', 'null'],
    ['a list', JSON.stringify([envelope])],
    ["another app's file", JSON.stringify({ ...envelope, app: 'other' })],
    ['a file without an app', JSON.stringify(sampleProfile)],
    ['schemaVersion 1', JSON.stringify({ ...envelope, schemaVersion: 1 })],
    ['a schemaVersion that is text', JSON.stringify({ ...envelope, schemaVersion: '2' })],
    ['a missing exportedAt', JSON.stringify({ ...envelope, exportedAt: undefined })],
    ['an exportedAt that is not a time', JSON.stringify({ ...envelope, exportedAt: 'today' })],
  ])('says that %s is not a Backup (EC-18, EC-19)', async (_label, text) => {
    await expect(readBackup(fileOf(text))).resolves.toEqual({ ok: false, reason: 'not-a-backup' });
  });

  it('says that a file the browser cannot read is not a Backup', async () => {
    const file = fileOf(createBackup(sampleProfile, exportedAt));
    vi.spyOn(file, 'text').mockRejectedValue(new DOMException('Gone', 'NotReadableError'));
    await expect(readBackup(file)).resolves.toEqual({ ok: false, reason: 'not-a-backup' });
  });

  it.each([
    ['the same shape', { ...envelope, schemaVersion: 3 }],
    ['an unknown shape', { app: 'finxo', schemaVersion: 3, data: ['unknown'] }],
  ])('recognizes a newer version with %s (EC-19)', async (_label, value) => {
    await expect(readJson(value)).resolves.toEqual({ ok: false, reason: 'newer-version' });
  });

  it.each([
    ['is missing (EC-20)', { ...envelope, profile: undefined }],
    ['has a dangling link', { ...envelope, profile: { ...sampleProfile, debts: [] } }],
    [
      'has a list above its cap',
      {
        ...envelope,
        profile: {
          ...sampleProfile,
          otherIncomes: Array.from({ length: 21 }, (_, index) => ({
            id: testId(100 + index),
            name: 'Side job',
            monthlyAmount: 100,
          })),
        },
      },
    ],
    ['has 99 runs (EC-21)', withRuns(99)],
    ['has 10,001 runs (EC-21)', withRuns(10_001)],
  ])('refuses a profile that %s', async (_label, value) => {
    await expect(readJson(value)).resolves.toEqual({ ok: false, reason: 'invalid-profile' });
  });

  it('never rejects, whatever the file contains', async () => {
    const anyJson = fc.jsonValue();
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.string({ unit: 'binary' }),
          fc.json(),
          fc
            .record({
              app: fc.constantFrom('finxo', 'other'),
              schemaVersion: fc.oneof(fc.integer({ min: 0, max: 4 }), anyJson),
              exportedAt: fc.oneof(fc.constant(envelope.exportedAt), anyJson),
              profile: anyJson,
            })
            .map((value) => JSON.stringify(value)),
          // A valid profile with one field replaced by something else.
          fc
            .record({ key: fc.constantFrom(...Object.keys(sampleProfile)), value: anyJson })
            .map(({ key, value }) =>
              JSON.stringify({ ...envelope, profile: { ...sampleProfile, [key]: value } }),
            ),
        ),
        async (text) => {
          const { ok } = await readBackup(fileOf(text));
          expect(typeof ok).toBe('boolean');
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('a version 2 Backup and spareCashAccountId (spec 007, AC-28)', () => {
  it('is read as before without the field', async () => {
    const result = await readJson({ ...envelope, schemaVersion: 2 });
    expect(result).toEqual({
      ok: true,
      profile: sampleProfile,
      exportedAt: envelope.exportedAt,
      adjustments: [],
    });
    expect(result.ok && result.profile.assumptions).not.toHaveProperty('spareCashAccountId');
  });

  it('keeps the field through a round trip', async () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      assumptions: {
        ...sampleProfile.assumptions,
        spareCashAccountId: sampleProfile.accounts[0]?.id,
      },
    });
    await expect(readBackup(fileOf(createBackup(profile, exportedAt)))).resolves.toMatchObject({
      ok: true,
      profile: { assumptions: { spareCashAccountId: sampleProfile.accounts[0]?.id } },
    });
  });
});

describe('readBackup changes as little as possible', () => {
  it.each([100, 1_000])('keeps %i runs (EC-21)', async (runs) => {
    const value = withRuns(runs);
    await expect(readJson(value)).resolves.toEqual({
      ok: true,
      profile: value.profile,
      exportedAt: envelope.exportedAt,
      adjustments: [],
    });
  });

  it.each([1_001, 10_000])('lowers %i runs to 1,000 and says so (AC-21)', async (runs) => {
    expect(MAX_IMPORTED_RUNS).toBe(1_000);
    await expect(readJson(withRuns(runs))).resolves.toEqual({
      ok: true,
      profile: withRuns(1_000).profile,
      exportedAt: envelope.exportedAt,
      adjustments: [{ kind: 'runs-lowered', from: runs, to: 1_000 }],
    });
  });

  it('drops unknown keys and __proto__ (EC-20)', async () => {
    const extra = '"__proto__":{"polluted":true},"unknown":1,';
    const text = createBackup(sampleProfile, exportedAt)
      .replace('{"app"', `{${extra}"app"`)
      .replace('"profile":{', `"profile":{${extra}`)
      .replace('"earners":[{', `"earners":[{${extra}`);
    expect(text.split(extra)).toHaveLength(4);

    const result = await readBackup(fileOf(text));
    expect(result).toStrictEqual({
      ok: true,
      profile: sampleProfile,
      exportedAt: envelope.exportedAt,
      adjustments: [],
    });
    if (result.ok) {
      for (const value of [result.profile, result.profile.earners[0]]) {
        expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
        expect(value).not.toHaveProperty('polluted');
      }
    }
    expect({}).not.toHaveProperty('polluted');
  });
});
