import { describe, expect, it } from 'vitest';
import { CITY_HALF, getCityLayout } from '../shared/src/city';
import { characterSchema, loginSchema, registerSchema, transferSchema } from '../shared/src/schemas';
import { en, ko } from '../frontend/src/i18n/messages';

describe('city generator', () => {
  const layout = getCityLayout();

  it('is deterministic across calls', () => {
    const again = getCityLayout();
    expect(again.buildings.length).toBe(layout.buildings.length);
    expect(again.buildings[0]).toEqual(layout.buildings[0]);
    expect(again.pois.length).toBe(layout.pois.length);
  });

  it('produces a connected 6x6 block city within world bounds', () => {
    expect(layout.blocks.length).toBe(36);
    for (const building of layout.buildings) {
      expect(Math.abs(building.x)).toBeLessThanOrEqual(CITY_HALF + 1);
      expect(Math.abs(building.z)).toBeLessThanOrEqual(CITY_HALF + 1);
      expect(building.width).toBeGreaterThan(0);
      expect(building.height).toBeGreaterThan(0);
    }
  });

  it('covers every required district', () => {
    const districts = new Set(layout.buildings.map((b) => b.district));
    for (const district of ['DOWNTOWN', 'RESIDENTIAL', 'INDUSTRIAL', 'SUBURBAN', 'AIRPORT', 'HARBOR'] as const) {
      expect(districts.has(district)).toBe(true);
    }
  });

  it('exposes enterable POIs that reference real interiors', () => {
    const interiors = new Set(layout.interiors.map((i) => i.key));
    const enterable = layout.pois.filter((p) => p.interior);
    expect(enterable.length).toBeGreaterThan(0);
    for (const poi of enterable) expect(interiors.has(poi.interior!)).toBe(true);
  });
});

describe('in-game translations', () => {
  const placeholders = (value: string) => (value.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');

  it('ships the same keys in English and Korean', () => {
    expect(Object.keys(ko).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en)) expect(ko[key].trim().length).toBeGreaterThan(0);
  });

  it('keeps interpolation variables identical per key', () => {
    const mismatched = Object.keys(en).filter((key) => placeholders(en[key]) !== placeholders(ko[key]));
    expect(mismatched).toEqual([]);
  });

  it('actually translates (Korean strings are not copies of English)', () => {
    const samples = ['menu.title', 'hud.prompt.default', 'phone.close', 'settings.subtitle', 'login.tab.login'];
    for (const key of samples) expect(ko[key]).not.toBe(en[key]);
  });
});

describe('request schemas', () => {
  it('accepts a valid registration and rejects weak passwords', () => {
    expect(registerSchema.safeParse({ email: 'a@b.co', password: 'Str0ngPass!', nickname: 'Citizen' }).success).toBe(true);
    expect(registerSchema.safeParse({ email: 'not-an-email', password: 'Str0ngPass!', nickname: 'Citizen' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'a@b.co', password: 'short', nickname: 'Citizen' }).success).toBe(false);
  });

  it('rejects a login without a password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
  });

  it('enforces the character name rules used by POST /api/character', () => {
    const appearance = { skin: '#c68642', shirt: '#2d6cdf', pants: '#26303f', shoes: '#191c22', hair: '#241a12', hat: 'none', build: 'average' };
    expect(characterSchema.safeParse({ name: 'ab' }).success).toBe(false);
    expect(characterSchema.safeParse({ name: 'Valid Name' }).success).toBe(false);
    expect(characterSchema.safeParse({ name: 'ValidName', appearance }).success).toBe(true);
    expect(characterSchema.safeParse({ name: 'ValidName', appearance: { ...appearance, hat: 'crown' } }).success).toBe(false);
  });

  it('blocks non-positive transfers', () => {
    expect(transferSchema.safeParse({ toName: 'Someone', amount: 0 }).success).toBe(false);
    expect(transferSchema.safeParse({ toName: 'Someone', amount: -5 }).success).toBe(false);
    expect(transferSchema.safeParse({ toName: 'Someone', amount: 25 }).success).toBe(true);
  });
});
