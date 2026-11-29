// "Two Bakers": the network room that connects two devices (Supabase Realtime broadcast + presence).
// GitHub Pages only serves files, so the messages between the two browsers go through Supabase. No database
// table is used. The key below is the project's *publishable* key: it is meant to be public (it ships in the page).
// See docs/multiplayer-plan.md.

import Phaser from 'phaser';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://ixnfziqohlghpjdhkyeq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_By34G1y_eeJAdNUFk0JoRQ_bMgyel8J';

/** The two jobs in the shared bakery. */
export type Role = 'baker' | 'decorator';
export const otherRole = (r: Role): Role => (r === 'baker' ? 'decorator' : 'baker');

/** Room codes: 4 letters and digits that cannot be mixed up (no O/0, I/1). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

/** The invite link for a room (this page with ?room=CODE). */
export function inviteLink(code: string): string {
  const u = new URL(window.location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('room', code);
  return u.toString();
}

/** The room code in the page address, if the player opened an invite link. */
export function codeFromUrl(): string | null {
  try {
    const c = new URLSearchParams(window.location.search).get('room');
    return c && c.length === CODE_LENGTH ? c.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** Remove ?room= from the address (after leaving the room, so a reload does not join again). */
export function clearUrlCode(): void {
  try {
    const u = new URL(window.location.href);
    if (!u.searchParams.has('room')) return;
    u.searchParams.delete('room');
    window.history.replaceState(null, '', u.toString());
  } catch {
    // ignore (file:// pages)
  }
}

let client: SupabaseClient | null = null;
/** The Supabase client (shared by the co-op rooms and the league leaderboard). */
export function supabase(): SupabaseClient {
  // created on first use only, so the single-player game never opens a connection
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

type Handler = (payload: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any

export type RoomStatus = 'connecting' | 'open' | 'error' | 'closed';

/**
 * One room = one Realtime channel `boocake:CODE`. The host creates it, the guest joins with the code.
 * `send(event, payload)` broadcasts to the other device; `on(event, fn)` listens. Presence tells whether the
 * partner is connected (`partnerHere`, `onPartner`).
 */
export class CoopRoom {
  readonly me = Math.random().toString(36).slice(2, 10);
  status: RoomStatus = 'connecting';
  partnerHere = false;
  /** More than two players tried to be in the room (the guest that came last gives up). */
  full = false;
  private channel: RealtimeChannel | null = null;
  private readonly handlers = new Map<string, Set<Handler>>();
  private readonly partnerListeners = new Set<(here: boolean) => void>();

  constructor(
    readonly code: string,
    readonly isHost: boolean,
  ) {}

  /** Connect; resolves once the room is open (rejects after `timeoutMs`). */
  connect(timeoutMs = 10000): Promise<void> {
    return new Promise((resolve, reject) => {
      const ch = supabase().channel(`boocake:${this.code}`, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me } } });
      this.channel = ch;
      ch.on('broadcast', { event: '*' }, (msg: { event: string; payload: unknown }) => this.dispatch(msg.event, msg.payload));
      ch.on('presence', { event: 'sync' }, () => this.onPresence());
      const timer = setTimeout(() => {
        if (this.status !== 'open') {
          this.status = 'error';
          reject(new Error('timeout'));
        }
      }, timeoutMs);
      ch.subscribe((state) => {
        if (state === 'SUBSCRIBED') {
          clearTimeout(timer);
          this.status = 'open';
          void ch.track({ who: this.isHost ? 'host' : 'guest', at: Date.now() });
          resolve();
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
          if (this.status === 'connecting') {
            clearTimeout(timer);
            this.status = 'error';
            reject(new Error(state));
          }
        } else if (state === 'CLOSED') {
          this.status = 'closed';
        }
      });
    });
  }

  private onPresence(): void {
    const ch = this.channel;
    if (!ch) return;
    const state = ch.presenceState<{ who: string; at: number }>();
    const others = Object.entries(state)
      .filter(([key]) => key !== this.me)
      .map(([, metas]) => metas[0]);
    if (!this.isHost) {
      // a second guest in the same room: the one who joined later steps back
      const mine = state[this.me]?.[0]?.at ?? 0;
      const rivals = others.filter((o) => o.who === 'guest' && o.at < mine);
      if (rivals.length > 0) this.full = true;
    }
    const here = others.some((o) => o.who === (this.isHost ? 'guest' : 'host'));
    if (here !== this.partnerHere) {
      this.partnerHere = here;
      this.partnerListeners.forEach((fn) => fn(here));
    }
  }

  private dispatch(event: string, payload: unknown): void {
    this.handlers.get(event)?.forEach((fn) => fn(payload));
  }

  send(event: string, payload: unknown = {}): void {
    if (this.status !== 'open' || !this.channel) return;
    void this.channel.send({ type: 'broadcast', event, payload });
  }

  /** Listen to a message; returns a function that stops listening (call it on scene shutdown). */
  on(event: string, fn: Handler): () => void {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }

  /** Listen to the partner coming and going; returns a function that stops listening. */
  onPartner(fn: (here: boolean) => void): () => void {
    this.partnerListeners.add(fn);
    return () => this.partnerListeners.delete(fn);
  }

  leave(): void {
    this.send('bye');
    this.status = 'closed';
    const ch = this.channel;
    this.channel = null;
    this.handlers.clear();
    this.partnerListeners.clear();
    if (ch) void supabase().removeChannel(ch);
  }
}

/** The host's lobby choices, kept between nights: which night is picked and the host's job. */
export const session = { night: 0, hostRole: 'baker' as Role };

/** The room in use (kept across scenes: lobby -> night -> summary -> night ...). */
export let room: CoopRoom | null = null;

export function setRoom(r: CoopRoom | null): void {
  if (room && room !== r) room.leave();
  room = r;
}

/** Leave the room and forget it (back to single player). */
export function leaveRoom(): void {
  room?.leave();
  room = null;
  clearUrlCode();
}

/** Listen to several room events at once and stop them all when the scene shuts down. */
export function bindRoom(scene: Phaser.Scene, r: CoopRoom, events: Record<string, Handler>, onPartner?: (here: boolean) => void): void {
  const offs = Object.entries(events).map(([e, fn]) => r.on(e, fn));
  if (onPartner) offs.push(r.onPartner(onPartner));
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((off) => off()));
}
