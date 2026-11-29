// Midnight League online leaderboard (Supabase). The database side is in supabase/leaderboard.sql: the game only
// calls its functions, which check the numbers and compute the score themselves. Players type a name; a random
// secret in this browser keeps their rows theirs (no passwords).

import { league } from '../systems/league';
import { saveGame } from '../systems/save';
import { supabase } from './coop';

/** 3-12 letters, digits or spaces (Turkish letters too). The database checks the same rule. */
export const NAME_RULE = /^[A-Za-z0-9ÇĞİÖŞÜçğıöşü ]{3,12}$/;

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function validName(raw: string): boolean {
  return NAME_RULE.test(cleanName(raw));
}

/** This browser's player secret (made once). */
export function playerSecret(): string {
  if (!league.player.secret) {
    const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}-${Math.random()}`;
    league.player.secret = rnd.replace(/-/g, '');
    saveGame();
  }
  return league.player.secret;
}

export function playerName(): string {
  return league.player.name;
}

export function setPlayerName(name: string): void {
  league.player.name = cleanName(name);
  saveGame();
}

export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  is_me: boolean;
}

export interface RaceParts {
  served: number;
  money: number;
  happy: number;
  streak: number;
  lost: number;
  burnt: number;
}

/** Wait at most `ms` for a promise (a slow school network should not freeze the summary). */
function within<T>(p: PromiseLike<T>, ms = 8000): Promise<T> {
  return Promise.race([Promise.resolve(p), new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** Send a finished race. Resolves to the stored best score for this seed, or throws. */
export async function submitScore(seed: number, parts: RaceParts): Promise<number> {
  const { data, error } = await within(
    supabase().rpc('submit_league_score', {
      p_secret: playerSecret(),
      p_name: playerName(),
      p_seed: seed,
      p_served: parts.served,
      p_money: parts.money,
      p_happy: parts.happy,
      p_streak: parts.streak,
      p_lost: parts.lost,
      p_burnt: parts.burnt,
    }),
  );
  if (error) throw new Error(error.message);
  return Number(data) || 0;
}

/** The leaderboard of a seed (today), or all time when `seed` is null. Includes my own row when it is lower down. */
export async function topScores(seed: number | null, limit = 10): Promise<BoardRow[]> {
  const { data, error } = await within(supabase().rpc('league_top', { p_seed: seed, p_secret: playerSecret(), p_limit: limit }));
  if (error) throw new Error(error.message);
  return ((data ?? []) as BoardRow[]).map((r) => ({ rank: Number(r.rank), name: String(r.name), score: Number(r.score), is_me: !!r.is_me }));
}

/** Change my name on the leaderboard (all my rows). */
export async function renamePlayer(name: string): Promise<void> {
  setPlayerName(name);
  const { error } = await within(supabase().rpc('rename_league_player', { p_secret: playerSecret(), p_name: playerName() }));
  if (error) throw new Error(error.message);
}
