import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALPHABET } from '../../game/letters';
import { LEADERBOARD_CODES, STAT_CODES } from './agsProfile';

/** ags/setup.json is what a coding agent applies to a namespace, so it must match what the code uses. */
const manifest = JSON.parse(readFileSync('ags/setup.json', 'utf8')) as {
  steps: { id: string; settings?: Record<string, unknown>; items?: Record<string, unknown>[] }[];
  config: { values: Record<string, string> };
};
const step = (id: string) => manifest.steps.find((s) => s.id === id)!;

describe('ags/setup.json', () => {
  it('lists every stat the game updates, set by the client', () => {
    const stats = step('statistics').items!;
    const codes = stats.map((s) => s.statCode);
    expect(codes).toEqual([STAT_CODES.wins, ...ALPHABET.map(STAT_CODES.letter), STAT_CODES.azBest]);
    for (const stat of stats) {
      expect(stat.setBy).toBe('CLIENT');
      for (const tag of stat.tags as string[]) expect(tag).toMatch(/^[0-9a-zA-Z_]+$/);
    }
  });

  it('lists both leaderboards on the right stats', () => {
    const boards = step('leaderboards').items!.map((b) => [b.leaderboardCode, b.statCode]);
    expect(boards).toEqual([
      [LEADERBOARD_CODES.wins, STAT_CODES.wins],
      [LEADERBOARD_CODES.az, STAT_CODES.azBest],
    ]);
  });

  it('uses the session template and match pool names from .env.example', () => {
    const env = readFileSync('.env.example', 'utf8');
    const value = (name: string) => new RegExp(`^${name}=(.*)$`, 'm').exec(env)?.[1];
    expect(step('session-template').settings!.name).toBe(value('VITE_AGS_SESSION_TEMPLATE'));
    expect(step('matchmaking-pool').settings!.name).toBe(value('VITE_AGS_MATCH_POOL'));
    expect(manifest.config.values.VITE_AGS_SESSION_TEMPLATE).toBe(value('VITE_AGS_SESSION_TEMPLATE'));
    expect(manifest.config.values.VITE_AGS_MATCH_POOL).toBe(value('VITE_AGS_MATCH_POOL'));
  });
});
