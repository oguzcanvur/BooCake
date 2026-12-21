import Phaser from 'phaser';
import { sfx } from '../audio';
import { DEPTH, DOUGH_TABLES, FONT, H, JARS, LAYOUT, PLATES, POCKET, STATION_X, TRASH, W } from '../config';
import { CONFIG, WAVE_SPLIT, type SpecialId, type SpecialVisit, type Waves } from '../data/gameConfig';
import { THIEF_KEYS } from '../assets';
import { playVoice, type VoiceId } from '../voices';
import { NORMAL_MONSTERS, SPECIAL_MONSTERS, SPECIAL_VARIANTS, normalRound, pickSpecial, type MonsterDef } from '../data/monsters';
import { bindRoom, otherRole, room as currentRoom, type CoopRoom, type Role } from '../net/coop';
import {
  DOUGHS,
  FROSTINGS,
  TOPPINGS,
  doughInfo,
  frostingInfo,
  ingredientGroup,
  ingredientName,
  toppingInfo,
  randomOrder,
  type DoughId,
  type FrostingId,
  type IsOpen,
  type ToppingId,
} from '../data/recipes';
import { burst, coinFlight, fadeIn, fadeOutThen, floatText } from '../fx';
import { Customer } from '../objects/Customer';
import { isFinished, matchesOrder, type CupcakeData } from '../objects/cupcake';
import { CupcakePool, cupcakeImage, placeCupcake } from '../objects/cupcakeArt';
import { Guard } from '../objects/Guard';
import { LUNGE_ARRIVE_MS, MonsterView } from '../objects/MonsterView';
import { OvenSlot } from '../objects/OvenSlot';
import { Shop } from '../objects/Shop';
import { TutorialGuide, type TutorialBox, type TutorialPointer, type TutorialStep } from '../objects/Tutorial';
import {
  createDoughBowl,
  createDoughTable,
  createFrostingPocket,
  bagKey,
  createPipingBag,
  createPlate,
  createToppingJar,
  createTrash,
  createTray,
  type Spot,
} from '../objects/stations';
import { Thief, type ThiefOutcome } from '../objects/Thief';
import { gameState, ovenCount, plateCount } from '../systems/GameState';
import { LEAGUE_STREAM, league, leagueSeed, leagueSpecials } from '../systems/league';
import { between, pick, stream, type Rand } from '../systems/rng';
import { MONSTER_CARDS, T } from '../text';
import { makeButton } from '../ui/button';
import { Hud } from '../ui/Hud';
import { drawPanel } from '../ui/panel';

type Phase = 'intro' | 'playing' | 'ended';

/** Where a cupcake can be: on a plate, on a ready-tray slot, or still in an oven (a burnt one). */
type Loc = { kind: 'plate' | 'tray' | 'oven'; i: number };

/** A player's move with explicit places (worked out on the player's device; applied by solo / the co-op host). */
type Action =
  | { t: 'dough'; id: DoughId }
  | { t: 'move'; from: Loc; to: Loc }
  | { t: 'frost'; id: FrostingId; plate: number }
  | { t: 'top'; id: ToppingId; plate: number }
  | { t: 'trash'; from: Loc }
  | { t: 'serve'; from: Loc; slot: number; cid: number };

/** Co-op: the whole shop as the host sees it, sent to the partner about 10 times a second. */
interface Snap {
  /** seconds into the night, money */
  e: number;
  m: number;
  p: (CupcakeData | null)[];
  t: (CupcakeData | null)[];
  o: ({ c: CupcakeData; el: number } | null)[];
  c: ({ id: number; d: string; or: Customer['order']; pa: number } | null)[];
  /** piping bags the thief has taken */
  x: FrostingId[];
}

type Pos = { x: number; y: number };

/** Co-op: moments the partner's screen shows as they happen (the state itself comes with the next Snap). */
type CoopEvent =
  | { k: 'pay'; slot: number; cid: number; item: CupcakeData; from: Pos; pay: number; tip: number }
  | { k: 'wrong'; slot: number; cid: number; item: CupcakeData; from: Pos }
  | { k: 'left'; slot: number; cid: number; angry: boolean }
  | { k: 'frost'; plate: number; id: FrostingId }
  | { k: 'top'; plate: number }
  | { k: 'trash' }
  | { k: 'perfect'; oven: number }
  | { k: 'bite'; slot: number; cid: number; target: Role }
  | { k: 'thief'; seat: number }
  | { k: 'fire'; slot: number; cid: number; loc: Loc }
  | { k: 'steal'; item: CupcakeData; from: Loc }
  | { k: 'stealBag'; id: FrostingId }
  | { k: 'end'; end: NightEnd };

function sameCupcake(a: CupcakeData | null, b: CupcakeData | null): boolean {
  if (!a || !b) return a === b;
  return a.dough === b.dough && a.bake === b.bake && a.frosting === b.frosting && a.topping === b.topping && !!a.perfect === !!b.perfect && Math.abs(a.tone - b.tone) < 0.02;
}

/** Every customer look by its id (the partner's screen builds the same customer from it). */
const MONSTERS_BY_ID = new Map<string, MonsterDef>([...NORMAL_MONSTERS, ...Object.values(SPECIAL_MONSTERS), ...Object.values(SPECIAL_VARIANTS).flat()].map((m) => [m.id, m]));
const monsterById = (id: string): MonsterDef | undefined => MONSTERS_BY_ID.get(id);

/** Cupcake center above a plate's bottom edge. */
const ON_PLATE = 60;

export interface DayStats {
  served: number;
  /** Customers served while still happy (league bonus). */
  happy: number;
  wrong: number;
  left: number;
  burnt: number;
  stolen: number;
  bites: number;
  caught: number;
  /** Longest run of correct cupcakes in a row (a wrong cupcake or a lost customer breaks it). */
  bestStreak: number;
}

export type PlayMode = 'campaign' | 'league' | 'coop';

/** What the scene is started with: a campaign night (the current gameState.day) or a league run with its seed. */
export interface NightStart {
  mode?: PlayMode;
  seed?: number;
  /** Co-op: which night (0-based), this player's job, and whether they join a night already running. */
  night?: number;
  role?: Role;
  late?: boolean;
}

/** Everything one run needs, from a campaign night or from the league settings. */
interface RunSetup {
  length: number;
  goal: number;
  patience: number;
  seats: number;
  waves: Waves;
  specials: SpecialVisit[];
  open: IsOpen;
  gear: { ovens: number; plates: number; garlic: boolean; guard: boolean; turbo: boolean };
}

/** Data handed to the Summary scene. */
export interface NightEnd {
  mode: PlayMode;
  seed: number;
  earned: number;
  stats: DayStats;
  /** Co-op: the night that was played (0-based). */
  night?: number;
}

type Wave = 0 | 1 | 2;

/**
 * One day in the shop: the core gameplay loop.
 *
 * Click flow ("select, then click the target"):
 *   dough bowl -> oven (cooks 5 s, burns after 10 s) -> click the cupcake to move it to a free plate
 *   -> frosting -> topping (they go on the selected plate, or on the first plate that needs them) -> click the customer (or put it on the ready tray and serve it later).
 *   The trash can throws away whatever is selected (plate, tray cupcake or a burnt cupcake in the oven).
 *
 * Scene events used: 'cupcake-ready', 'cupcake-burned'.
 */
export class NightScene extends Phaser.Scene {
  private day!: RunSetup;
  private mode: PlayMode = 'campaign';
  private seed = 0;
  /** Co-op: the room, this player's job, and whether this device only mirrors the host's shop. */
  private room: CoopRoom | null = null;
  private role: Role | null = null;
  private guest = false;
  /** The night being played (campaign: gameState.day; co-op: from the start message). */
  private nightIndex = 0;
  /** Co-op guest joined a night that was already running (no intro card). */
  private late = false;
  private nextUid = 0;
  private snapIn = 0;
  /** Co-op: who the next vampire bites (they take turns). */
  private biteTurn: Role = 'baker';
  /** Co-op guest: what the host said the thief did. */
  private thiefOutcome: ThiefOutcome | null = null;
  private keepSelectionUntil = 0;
  /** Closes the intro card (the co-op guest's card closes when the host starts). */
  private closeIntro: (() => void) | null = null;
  /** Seeded random streams (the league uses its seed, so every player gets the same night). */
  private rand!: { customers: Rand; orders: Rand; seats: Rand; gaps: Rand };
  /** Which wave the night is in (0 calm, 1 middle, 2 rush), to show a banner when it changes. */
  private wave: Wave = 0;
  private streak = 0;
  /** Banners on screen right now (each new one goes below the others). */
  private phase: Phase = 'intro';
  private elapsed = 0;
  private earned = 0;
  private spawnIn = 0;
  private lastTick = -1;
  /** Clicks are ignored until this time (vampire bite). */
  private lockUntil = 0;

  /** One entry per plate the player owns (2 at the start, up to 4). */
  private plates: (CupcakeData | null)[] = [];
  private tray: (CupcakeData | null)[] = [];
  private selected: Loc | null = null;

  private customers: (Customer | null)[] = [];
  /** Regular customers still to come in this round (see normalRound), and the latest one. */
  private round: MonsterDef[] = [];
  private lastNormal: MonsterDef | undefined;
  /** Seats of customers who are still storming off (nobody new sits there yet). */
  private leavingSeats = new Set<number>();
  private ovens: OvenSlot[] = [];
  private bowls: Spot[] = [];
  private bags: Spot[] = [];
  private jars: Spot[] = [];
  /** First-order guide (Day 1, only the very first time): the guide, the customer it follows and whether the player began. */
  private trashFlap: () => void = () => {};
  private tutorialOn = false;
  private tutorialGuide: TutorialGuide | null = null;
  private tutorialCustomer: Customer | null = null;
  private tutorialStarted = false;
  private thieves: Thief[] = [];
  /** The counter seat the thief is standing at (no customer takes it until he leaves). */
  private thiefSeat: number | null = null;
  /** Piping bags the thief took tonight (cleared when a night starts, also on a retry). */
  private takenBags = new Set<FrostingId>();
  private guard: Guard | null = null;
  /** The planned special monsters of this night (a warning banner comes first). */
  private plan: { id: SpecialId; at: number; warned: boolean; done: boolean }[] = [];
  private stats: DayStats = NightScene.emptyStats();

  private shop!: Shop;
  private hud!: Hud;
  private itemsPool!: CupcakePool;
  /** Cupcake being dragged with the mouse (from the plate or the tray), and its picture under the pointer. */
  private drag: { loc: Loc; item: CupcakeData; x: number; y: number; moving: boolean } | null = null;
  private dragGfx!: Phaser.GameObjects.Image;

  constructor() {
    super('Night');
  }

  private static emptyStats(): DayStats {
    return { served: 0, happy: 0, wrong: 0, left: 0, burnt: 0, stolen: 0, bites: 0, caught: 0, bestStreak: 0 };
  }

  /** The settings of this run: the current campaign night, or the league (same kitchen for everyone). */
  private setup(): RunSetup {
    if (this.mode === 'coop') {
      const C = CONFIG.coop;
      const night = C.nights[this.nightIndex];
      const opened = C.nights.slice(0, this.nightIndex + 1).flatMap((n) => n.newIngredients);
      return {
        length: night.length,
        goal: night.goal,
        patience: night.patience,
        seats: night.seats,
        waves: night.waves,
        specials: night.specials,
        open: (id) => opened.includes(id),
        gear: { ...C.gear },
      };
    }
    if (this.mode === 'league') {
      const L = CONFIG.league;
      return {
        length: L.length,
        goal: L.par,
        patience: L.patience,
        seats: L.seats,
        waves: L.waves,
        specials: leagueSpecials(this.seed),
        open: (id) => L.ingredients.includes(id),
        gear: { ...L.gear },
      };
    }
    const night = CONFIG.nights[gameState.day];
    // every flavor that joined on this night or an earlier one is on the table
    const opened = CONFIG.nights.slice(0, gameState.day + 1).flatMap((n) => n.newIngredients);
    const u = gameState.upgrades;
    return {
      length: night.length,
      goal: night.goal,
      patience: night.patience,
      seats: night.seats,
      waves: night.waves,
      specials: night.specials,
      open: (id) => opened.includes(id),
      gear: { ovens: ovenCount(), plates: plateCount(), garlic: u.garlic, guard: u.guard, turbo: u.turbo },
    };
  }

  init(data: NightStart = {}): void {
    this.mode = data.mode ?? 'campaign';
    // co-op: the room from the lobby; the host runs the shop, the guest's screen mirrors it
    this.room = this.mode === 'coop' ? currentRoom : null;
    this.guest = !!this.room && !this.room.isHost;
    this.role = this.room ? (data.role ?? 'baker') : null;
    this.nightIndex = this.mode === 'coop' ? (data.night ?? 0) : gameState.day;
    this.late = !!data.late;
    this.nextUid = 0;
    this.snapIn = 0;
    this.biteTurn = 'baker';
    this.thiefOutcome = null;
    this.keepSelectionUntil = 0;
    this.closeIntro = null;
    // the league seed is the challenge; a co-op night uses the host's seed; a campaign night just needs some seed
    this.seed = this.mode === 'league' ? (data.seed ?? leagueSeed()) : this.mode === 'coop' && data.seed !== undefined ? data.seed : Math.floor(Math.random() * 2 ** 31);
    this.rand = {
      customers: stream(this.seed, LEAGUE_STREAM.customers),
      orders: stream(this.seed, LEAGUE_STREAM.orders),
      seats: stream(this.seed, LEAGUE_STREAM.seats),
      gaps: stream(this.seed, LEAGUE_STREAM.gaps),
    };
    this.day = this.setup();
    this.wave = 0;
    this.streak = 0;
    this.phase = 'intro';
    this.elapsed = 0;
    this.earned = 0;
    this.spawnIn = CONFIG.firstCustomerSec;
    this.lastTick = -1;
    this.lockUntil = 0;
    this.plates = new Array(this.day.gear.plates).fill(null);
    this.tray = new Array(CONFIG.traySlots).fill(null);
    this.selected = null;
    this.customers = LAYOUT.customerSlotsX.map(() => null);
    this.leavingSeats.clear();
    this.round = [];
    this.lastNormal = undefined;
    this.ovens = [];
    this.bowls = [];
    this.bags = [];
    this.jars = [];
    this.tutorialOn = this.mode === 'campaign' && gameState.day === 0 && !gameState.seenCards.includes('tutorial');
    this.tutorialGuide = null;
    this.tutorialCustomer = null;
    this.tutorialStarted = false;
    this.thieves = [];
    this.thiefSeat = null;
    this.takenBags.clear();
    this.guard = null;
    this.drag = null;
    this.stats = NightScene.emptyStats();
    // special monsters come only at their planned moments (nothing random), each announced a few seconds before
    this.plan = this.day.specials.map((v) => ({ id: v.id, at: v.at, warned: false, done: false }));
  }

  /** The wave at a moment of the night: calm start, steady middle, short rush at the end. */
  private waveAt(t: number): Wave {
    const f = t / this.day.length;
    return f >= WAVE_SPLIT.rush ? 2 : f >= WAVE_SPLIT.middle ? 1 : 0;
  }

  /** Seconds until the next regular customer: the wave's gap with a little (seeded) wobble. */
  private nextGap(): number {
    const base = this.day.waves[this.waveAt(this.elapsed)];
    return Math.max(2, base + between(this.rand.gaps, -CONFIG.intervalJitter, CONFIG.intervalJitter));
  }

  create(): void {
    fadeIn(this);
    this.shop = new Shop(this);
    if (this.day.gear.garlic) this.shop.showGarlic();
    this.hud = new Hud(this, this.day.goal, this.mode === 'league' ? T.leagueShort : T.day(this.nightIndex + 1), this.day.length);
    if (this.role) {
      // co-op: a little badge under the top bar says which job is mine
      this.add
        .text(16, 70, T.coopYouAre(this.role), { fontFamily: FONT, fontSize: '20px', color: '#ffe08a', fontStyle: 'bold', stroke: '#2b1d4f', strokeThickness: 5 })
        .setDepth(DEPTH.hud);
    }
    this.hud.onStar = (_i, x, y) => {
      sfx(this, 'star', 0.5);
      burst(this, x, y, 'star_04', { count: 10, tint: 0xffe066, gravity: 60 });
    };
    this.hud.onPause = () => this.pause();
    this.input.keyboard?.on('keydown-P', () => this.pause());
    this.input.keyboard?.on('keydown-ESC', () => this.pause());
    this.createStations();
    if (this.tutorialOn) this.tutorialGuide = new TutorialGuide(this);
    this.itemsPool = new CupcakePool(this, undefined, DEPTH.items);
    this.dragGfx = this.add.image(0, 0, '__DEFAULT').setDepth(DEPTH.hand).setVisible(false);
    this.setupDrag();

    // Scene event listeners survive scene restarts, so they must be removed on shutdown
    // (otherwise "Tekrar dene" / the next day would add a duplicate listener every time).
    const onReady = (x: number, y: number) => {
      sfx(this, 'oven_ready', 0.5);
      burst(this, x, y - 10, 'star_04', { count: 8, tint: 0xb6ffd0, gravity: 40, speed: [60, 160] });
    };
    const onBurned = () => {
      this.stats.burnt++;
      sfx(this, 'burnt', 0.45);
      this.cameras.main.shake(140, 0.004);
    };
    this.events.on('cupcake-ready', onReady);
    this.events.on('cupcake-burned', onBurned);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off('cupcake-ready', onReady);
      this.events.off('cupcake-burned', onBurned);
    });

    if (this.room) this.bindCoop(this.room);
    // a guest who (re)joined a running night skips the intro: the next snapshot puts everything in place
    if (this.late) this.phase = 'playing';
    else this.showIntro();
  }

  update(_time: number, delta: number): void {
    if (this.phase !== 'playing') return;
    const dt = Math.min(delta, 100) / 1000;
    if (this.guest) {
      this.guestUpdate(dt);
      return;
    }
    // while the first-order guide runs, the day clock and new customers wait for the player
    const tutorial = this.tutorialCustomer !== null;
    if (!tutorial) this.elapsed += dt;

    for (const oven of this.ovens) oven.update(dt);

    // waves: calm start, steady middle, short rush at the end
    this.wave = this.waveAt(this.elapsed);

    // regular customers
    if (!tutorial) {
      // league: an empty counter does not stay empty for long
      if (this.mode === 'league' && this.customers.every((c) => !c)) this.spawnIn = Math.min(this.spawnIn, CONFIG.league.emptyCounterSec);
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        // when the counter is full, the next customer waits half a gap after a seat frees up (they used to
        // walk in the moment one was served, so customers seemed to come non-stop)
        const gap = this.nextGap();
        // a special monster that is due gets the next free seat, so every planned visit really happens
        const specialWaits = this.plan.some((p) => !p.done && this.elapsed >= p.at && !(p.id === 'thief' && this.thieves.length > 0));
        this.spawnIn = !specialWaits && this.trySpawn() ? gap : gap * 0.5;
      }
    }

    // planned special monsters: a warning banner first, then they arrive at their moment
    for (const p of this.plan) {
      if (p.done) continue;
      // the thief gives no early warning (see below)
      if (!p.warned && p.id !== 'thief' && this.elapsed >= p.at - CONFIG.specialWarningSec) {
        p.warned = true;
        this.warnSpecial(p.id);
      }
      if (this.elapsed < p.at) continue;
      if (p.id === 'thief') {
        // at his moment he takes the next free seat and waits there for a cupcake, so he is always seen
        if (this.thieves.length === 0 && this.spawnThief()) {
          p.done = true;
          p.warned = true;
          this.warnSpecial('thief');
        }
      } else if (this.trySpawn(p.id)) {
        p.done = true;
        // a special monster takes the next regular customer's turn
        this.spawnIn = Math.max(this.spawnIn, this.day.waves[this.wave] * 0.6);
      }
    }

    this.customers.forEach((c, i) => {
      if (!c) return;
      c.update(dt);
      if (c.kind === 'dragon' && !c.expired) this.dragonTick(c, dt);
      if (c.expired) {
        sfx(this, 'customer_left', 0.4);
        if (c.kind === 'ghost') {
          // the ghost is only for laughs: it floats off without counting as a lost customer
          c.leave('happy');
        } else {
          this.stats.left++;
          this.breakStreak();
          c.leave('angry');
        }
        this.emit({ k: 'left', slot: i, cid: c.uid, angry: c.kind !== 'ghost' });
        this.customers[i] = null;
      }
    });

    if (this.tutorialCustomer) this.updateTutorial(this.tutorialCustomer);

    const left = this.day.length - this.elapsed;
    this.shop.update(this.elapsed / this.day.length);
    this.hud.update(left, this.earned);
    this.shop.setJar(this.earned / (this.day.goal * CONFIG.stars[CONFIG.stars.length - 1]));

    // clock ticks in the last 10 seconds
    const whole = Math.ceil(left);
    if (whole <= 10 && whole > 0 && whole !== this.lastTick) {
      this.lastTick = whole;
      sfx(this, 'tick', 0.35);
    }
    // co-op host: the partner's screen gets the whole shop about 10 times a second
    if (this.room) {
      this.snapIn -= dt;
      if (this.snapIn <= 0) {
        this.snapIn = CONFIG.coop.snapshotMs / 1000;
        this.sendSnap();
      }
    }
    if (left <= 0) this.endDay();
  }

  /** Co-op guest: the host runs the shop; here the ovens and patience bars just move on smoothly between updates. */
  private guestUpdate(dt: number): void {
    this.elapsed += dt;
    for (const oven of this.ovens) oven.update(dt);
    this.customers.forEach((c) => c?.update(dt));
    const left = this.day.length - this.elapsed;
    this.hud.update(left, this.earned);
    this.shop.setJar(this.earned / (this.day.goal * CONFIG.stars[CONFIG.stars.length - 1]));
    const whole = Math.ceil(left);
    if (whole <= 10 && whole > 0 && whole !== this.lastTick) {
      this.lastTick = whole;
      sfx(this, 'tick', 0.35);
    }
  }

  // ---------------------------------------------------------------- setup

  private createStations(): void {
    const y = LAYOUT.stationY;
    const ty = LAYOUT.trayY;

    // the extra doughs / frostings / toppings (top table, right half of the pocket, top jar row) join one at a
    // time on later nights; until then they are hidden (1 = hidden, 0 = on the table)
    const open = this.day.open;
    const lock = (item: { id: string; extra: boolean }) => (item.extra && !open(item.id) ? 1 : 0);
    const anyExtra = (list: readonly { id: string; extra: boolean }[]) => list.some((x) => x.extra && open(x.id));

    // dough bowls: 3 on each table (the extra ones on the top table)
    const tables = DOUGH_TABLES.bottoms.map((bottom) => createDoughTable(this, DOUGH_TABLES.x, DOUGH_TABLES.w, bottom));
    // the top table stays completely empty (picture hidden too) until its first dough opens
    if (!anyExtra(DOUGHS)) tables[1].setVisible(false);
    DOUGHS.forEach((d, i) => {
      const spot = createDoughBowl(this, tables[Math.floor(i / 3)], i % 3, d.id, lock(d), () => this.onDough(d.id));
      this.bowls.push(spot);
    });

    // ovens and plates: only the ones the player owns are on the workbench (the rest appear once bought)
    const owned = this.day.gear.ovens;
    STATION_X.oven.forEach((x, i) => {
      if (i < owned) {
        const oven = new OvenSlot(this, x, y, CONFIG.oven.cookSec, CONFIG.oven.burnSec, (slot) => this.onOvenDown(slot));
        if (this.day.gear.turbo) oven.setTurbo(CONFIG.turboOven.speed);
        this.ovens.push(oven);
      }
    });
    PLATES.forEach((p, i) => {
      if (i < this.plates.length) createPlate(this, p.x, p.bottom, () => this.onPlate(i));
    });

    // frostings: one wide pocket with 6 bags (the new flavors' bags stay hidden until their day)
    const pocket = createFrostingPocket(this, POCKET.x, POCKET.w, POCKET.bottom);
    // until the new flavors open, the first 3 bags sit in the middle of the pocket
    const onlyFirst = !anyExtra(FROSTINGS);
    FROSTINGS.forEach((f, i) => {
      const spot = createPipingBag(this, pocket, i, f.id, lock(f), () => this.onFrosting(f.id, spot.x, spot.y), onlyFirst);
      this.bags.push(spot);
    });
    // toppings: jars in 3 columns, bottom row first
    TOPPINGS.forEach((t, i) => {
      const spot = createToppingJar(this, JARS.xs[i % 3], JARS.bottoms[Math.floor(i / 3)], JARS.h, t.id, lock(t), () => this.onTopping(t.id, spot.x, spot.y));
      this.jars.push(spot);
    });

    // tray (above the ovens) and trash can
    createTray(this, STATION_X.tray, ty, (i) => this.onTray(i));
    this.trashFlap = createTrash(this, TRASH.x, TRASH.y, TRASH.h, () => this.onTrash());

    // the security guard stands behind the counter, at its left end
    if (this.day.gear.guard) {
      this.guard = new Guard(this);
    }
  }

  /** Clock text (time left, like the HUD shows it) at `t` seconds into the night. */
  private clockAt(t: number): string {
    const s = Math.max(0, Math.round(this.day.length - t));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** The night's intro card: name, goal, and what is new tonight (one new thing at most). */
  private showIntro(): void {
    if (this.mode === 'coop') return this.showCoopIntro();
    const cx = W / 2;
    const isLeague = this.mode === 'league';
    const night = CONFIG.nights[gameState.day];
    type Row = { kind: 'monster'; id: SpecialId } | { kind: 'flavors'; ids: string[] } | { kind: 'text'; text: string; color: string };
    const rows: Row[] = [];

    if (isLeague) {
      rows.push({ kind: 'text', text: T.leagueRules, color: '#ffffff' });
      rows.push({ kind: 'text', text: T.leagueScoreRule, color: '#ffe08a' });
    } else {
      // special monsters seen for the first time, with the moment they come (so the player can get ready)
      const ids = [...new Set(this.day.specials.map((s) => s.id))];
      for (const id of ids) {
        if (gameState.seenCards.includes(id)) continue;
        gameState.seenCards.push(id);
        rows.push({ kind: 'monster', id });
      }
      // flavors that join tonight (once)
      const fresh = night.newIngredients.filter((id) => !gameState.seenCards.includes(`flavor-${id}`));
      fresh.forEach((id) => gameState.seenCards.push(`flavor-${id}`));
      if (fresh.length > 0) rows.push({ kind: 'flavors', ids: fresh });
    }

    const rowH = 124;
    const panelW = 720;
    const panelH = 186 + rows.length * rowH;
    const fit = Math.min(1, (H - 150) / panelH);
    const shownH = panelH * fit;
    const cy = (H - shownH - 100) / 2 + shownH / 2 + 8;
    const cover = this.add.rectangle(cx, H / 2, W, H, 0x0a0618, 0.72).setDepth(DEPTH.overlay).setInteractive();
    const panel = this.add.container(cx, cy).setDepth(DEPTH.overlay + 1);
    const g = this.add.graphics();
    drawPanel(g, panelW, panelH);
    panel.add(g);

    const top = -panelH / 2;
    const title = isLeague ? CONFIG.league.name : T.nightTitle(gameState.day + 1, night.name);
    panel.add(
      this.add
        .text(0, top + 50, title, { fontFamily: FONT, fontSize: '44px', color: '#ffb4d9', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 7 })
        .setOrigin(0.5),
    );
    const sub = isLeague
      ? T.leagueIntro(this.seed, league.bySeed[String(this.seed)] ?? 0)
      : `${T.goal(this.day.goal)}   ·   ${this.clockAt(0)}`;
    panel.add(this.add.text(0, top + 110, sub, { fontFamily: FONT, fontSize: '28px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5));

    rows.forEach((row, i) => {
      const rowY = top + 164 + i * rowH + rowH / 2 - 10;
      const rowBg = this.add.graphics();
      rowBg.fillStyle(0x000000, 0.2);
      rowBg.fillRoundedRect(-panelW / 2 + 24, rowY - rowH / 2 + 8, panelW - 48, rowH - 16, 18);
      panel.add(rowBg);
      const textStyle = { fontFamily: FONT, fontSize: '21px', color: '#ffffff', fontStyle: 'bold', wordWrap: { width: panelW - 250 } };

      if (row.kind === 'text') {
        panel.add(this.add.text(0, rowY, row.text, { ...textStyle, color: row.color, align: 'center', wordWrap: { width: panelW - 90 } }).setOrigin(0.5));
        return;
      }
      if (row.kind === 'monster') {
        const id = row.id;
        if (id === 'thief') {
          // the thief is the team's picture, not a code-drawn figure
          panel.add(this.add.image(-panelW / 2 + 110, rowY - 4, THIEF_KEYS.stand).setScale(0.2));
        } else {
          const view = new MonsterView(this, 0, 0, SPECIAL_MONSTERS[id]);
          panel.add(view.root);
          view.root.setPosition(-panelW / 2 + 110, rowY - 14).setScale(0.5);
        }
        const times = this.day.specials.filter((s) => s.id === id).map((s) => this.clockAt(s.at));
        // the thief has no fixed time (he comes when a cupcake is ready), so his card says how often instead
        const when = id === 'thief' ? T.thiefComes(times.length) : T.arrivesAt(times);
        panel.add(this.add.text(-panelW / 2 + 190, rowY, `${MONSTER_CARDS[id].text} ${when}`, textStyle).setOrigin(0, 0.5));
        return;
      }
      // new flavors: a little cupcake for each, showing the new ingredient
      const icons = new CupcakePool(this, panel);
      row.ids.forEach((id, j) => {
        const grp = ingredientGroup(id);
        const c: CupcakeData =
          grp === 'dough'
            ? { dough: id as DoughId, bake: 'ready', tone: 0.2 }
            : grp === 'frosting'
              ? { dough: 'vanilla', bake: 'ready', tone: 0.2, frosting: id as FrostingId }
              : { dough: 'chocolate', bake: 'ready', tone: 0.2, frosting: 'pink', topping: id as ToppingId };
        // up to 3 side by side; more go in two rows, smaller, so they stay left of the text
        const n = row.ids.length;
        const perRow = n > 3 ? Math.ceil(n / 2) : n;
        const r = Math.floor(j / perRow);
        const inRow = r === 0 ? perRow : n - perRow;
        const k = n > 3 ? 0.46 : 0.7;
        const gap = n > 3 ? 27 : 40;
        const dy = n > 3 ? (r === 0 ? -6 : 26) : 14;
        icons.draw(c, -panelW / 2 + 110 + ((j % perRow) - (inRow - 1) / 2) * gap, rowY + dy, k);
      });
      panel.add(this.add.text(-panelW / 2 + 190, rowY, T.newFlavor(row.ids.map(ingredientName)), { ...textStyle, color: '#ffe08a' }).setOrigin(0, 0.5));
    });

    panel.setScale(0.85 * fit).setAlpha(0);
    this.tweens.add({ targets: panel, scale: fit, alpha: 1, duration: 320, ease: 'Back.easeOut' });

    const btn = makeButton(
      this,
      cx,
      cy + shownH / 2 + 56,
      300,
      70,
      isLeague ? T.startRace : T.startDay,
      () => {
        sfx(this, 'night_start', 0.6);
        cover.destroy();
        panel.destroy();
        btn.destroy();
        this.phase = 'playing';
      },
      { color: 'green', depth: DEPTH.overlay + 2, fontSize: 30 },
    );
  }

  /** Co-op intro card: the night, the story, my job. The host starts the night for both; the guest waits. */
  private showCoopIntro(): void {
    const cx = W / 2;
    const night = CONFIG.coop.nights[this.nightIndex];
    const panelW = 760;
    const panelH = 470;
    const cy = H / 2 - 30;
    const cover = this.add.rectangle(cx, H / 2, W, H, 0x0a0618, 0.72).setDepth(DEPTH.overlay).setInteractive();
    const panel = this.add.container(cx, cy).setDepth(DEPTH.overlay + 1);
    const g = this.add.graphics();
    drawPanel(g, panelW, panelH);
    panel.add(g);
    const top = -panelH / 2;
    const text = (y: number, str: string, size: number, color: string, wrap = panelW - 90) =>
      panel.add(this.add.text(0, y, str, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold', align: 'center', wordWrap: { width: wrap }, lineSpacing: 4 }).setOrigin(0.5));
    text(top + 50, T.coopNightTitle(this.nightIndex + 1, night.name), 42, '#ffb4d9');
    text(top + 104, `${T.goal(this.day.goal)}   ·   ${this.clockAt(0)}`, 26, '#ffffff');
    text(top + 190, T.coopStory[this.nightIndex] ?? '', 22, '#efe4ff');
    const jobBg = this.add.graphics();
    jobBg.fillStyle(0x000000, 0.22);
    jobBg.fillRoundedRect(-panelW / 2 + 30, top + 268, panelW - 60, 150, 18);
    panel.add(jobBg);
    text(top + 310, T.coopYouAre(this.role ?? 'baker'), 30, '#ffe08a');
    text(top + 372, T.coopJobInfo(this.role ?? 'baker'), 20, '#ffffff');

    const start = () => {
      sfx(this, 'night_start', 0.6);
      cover.destroy();
      panel.destroy();
      btn?.destroy();
      wait?.destroy();
      this.closeIntro = null;
      this.phase = 'playing';
    };
    this.closeIntro = start;
    let btn: { destroy: () => void } | null = null;
    let wait: Phaser.GameObjects.Text | null = null;
    if (this.guest) {
      wait = this.add
        .text(cx, cy + panelH / 2 + 50, T.coopWaitHost, { fontFamily: FONT, fontSize: '26px', color: '#ffffff', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 6 })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay + 2);
      this.tweens.add({ targets: wait, alpha: 0.5, duration: 700, yoyo: true, repeat: -1 });
    } else {
      btn = makeButton(
        this,
        cx,
        cy + panelH / 2 + 56,
        300,
        70,
        T.startDay,
        () => {
          this.room?.send('go');
          start();
        },
        { color: 'green', depth: DEPTH.overlay + 2, fontSize: 30 },
      );
    }
  }

  /** A planned special monster is coming: a short tick sound (no text on screen while playing). */
  private warnSpecial(_id: SpecialId): void {
    sfx(this, 'tick', 0.5, 0.7);
  }

  /** A correct cupcake: the streak grows (shown in the night summary). */
  private addStreak(): void {
    this.streak++;
    this.stats.bestStreak = Math.max(this.stats.bestStreak, this.streak);
  }

  /** A wrong cupcake or a lost customer ends the streak. */
  private breakStreak(): void {
    this.streak = 0;
  }

  /** Freeze the day (patience, ovens, timers, animations) and open the pause menu on top. */
  private pause(): void {
    if (this.phase !== 'playing' || this.scene.isPaused()) return;
    sfx(this, 'ui_click', 0.4);
    // co-op: both devices stop together
    if (this.room) {
      this.room.send('pause');
      this.pauseLocal();
      return;
    }
    // drop whatever is being dragged back where it was
    this.drag = null;
    this.ovens.forEach((o) => (o.held = false));
    this.dragGfx.setVisible(false);
    this.refreshItems();
    this.scene.pause();
    this.scene.launch('Pause');
  }

  // ---------------------------------------------------------------- drag and drop

  /**
   * A cupcake can be dragged from a plate, the tray or an oven (once baked) and dropped on a customer, a free
   * tray slot, a free plate or the trash can. A short press without moving is still a normal click
   * (an oven cake then goes to a free plate).
   */
  private setupDrag(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.blocked()) return;
      const loc = this.cupcakeAt(p.worldX, p.worldY);
      const item = loc ? this.peek(loc) : null;
      if (loc && item) this.drag = { loc, item, x: p.worldX, y: p.worldY, moving: false };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.drag;
      if (!d || !p.isDown) return;
      if (!d.moving && Phaser.Math.Distance.Between(d.x, d.y, p.worldX, p.worldY) < 10) return;
      if (!d.moving) {
        d.moving = true;
        placeCupcake(this.dragGfx, this, d.item, 0, 0, 1.1);
        if (d.loc.kind === 'oven') this.ovens[d.loc.i].held = true;
        this.refreshItems();
      }
      this.dragGfx.setPosition(p.worldX, p.worldY + 20);
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const d = this.drag;
      this.drag = null;
      this.dragGfx.setVisible(false);
      if (!d) return;
      if (!d.moving) {
        // a plain click on a baked oven cake: move it to a free plate
        if (d.loc.kind === 'oven') this.onOven(this.ovens[d.loc.i]);
        return;
      }
      if (d.loc.kind === 'oven') this.ovens[d.loc.i].held = false;
      this.refreshItems();
      if (this.blocked() || this.peek(d.loc) !== d.item) return;
      this.dropAt(d.loc, p.worldX, p.worldY);
    });
  }

  /** The plate under a point, if any (-1 = none). */
  private plateAt(x: number, y: number): number {
    return this.plates.findIndex((_c, i) => Math.abs(x - PLATES[i].x) < 66 && y > PLATES[i].bottom - 110 && y < PLATES[i].bottom + 4);
  }

  /** The plate, tray or (baked) oven cupcake under a point, if any. */
  private cupcakeAt(x: number, y: number): Loc | null {
    const oven = this.ovens.findIndex((o) => o.cupcake && o.cupcake.bake !== 'raw' && Math.abs(x - o.x) < 55 && Math.abs(y - o.y) < 80);
    if (oven >= 0) return { kind: 'oven', i: oven };
    const p = this.plateAt(x, y);
    if (p >= 0 && this.plates[p]) return { kind: 'plate', i: p };
    for (let i = 0; i < this.tray.length; i++) {
      if (this.tray[i] && Math.abs(x - STATION_X.tray[i]) < 50 && Math.abs(y - LAYOUT.trayY) < 48) return { kind: 'tray', i };
    }
    return null;
  }

  /** Drop a dragged cupcake: serve a customer, put it on a free tray slot or plate, or throw it away. */
  private dropAt(loc: Loc, x: number, y: number): void {
    const customer = this.customers.find((c) => c && Math.abs(x - c.x) < 110 && y < LAYOUT.counterTop + 30);
    if (customer && loc.kind === 'oven') {
      // straight from the oven it is never finished
      const burnt = this.peek(loc)?.bake === 'burnt';
      this.hint(burnt ? T.burntNoServe : T.notFinished, customer.x, customer.y - 10);
      return;
    }
    if (customer) {
      this.select(loc);
      this.onCustomer(customer);
      return;
    }
    const slot = STATION_X.tray.findIndex((tx, i) => !this.tray[i] && Math.abs(x - tx) < 60 && Math.abs(y - LAYOUT.trayY) < 60);
    if (slot >= 0) {
      this.putOnTray(loc, slot);
      return;
    }
    if (Math.abs(x - TRASH.x) < 45 && Math.abs(y - TRASH.y) < 50) {
      this.select(loc);
      this.onTrash();
      return;
    }
    const plate = this.plateAt(x, y);
    if (plate >= 0 && !this.plates[plate]) this.moveToPlate(loc, plate);
  }

  // ---------------------------------------------------------------- selection and drawing

  private peek(loc: Loc): CupcakeData | null {
    if (loc.kind === 'plate') return this.plates[loc.i];
    if (loc.kind === 'tray') return this.tray[loc.i];
    return this.ovens[loc.i]?.cupcake ?? null;
  }

  /** Take the cupcake out of its place and return it. */
  private removeFrom(loc: Loc): CupcakeData | null {
    if (loc.kind === 'plate') {
      const c = this.plates[loc.i];
      this.plates[loc.i] = null;
      return c;
    }
    if (loc.kind === 'tray') {
      const c = this.tray[loc.i];
      this.tray[loc.i] = null;
      return c;
    }
    return this.ovens[loc.i]?.take() ?? null;
  }

  private locPos(loc: Loc): { x: number; y: number } {
    if (loc.kind === 'plate') return { x: PLATES[loc.i].x, y: PLATES[loc.i].bottom - ON_PLATE - 24 };
    if (loc.kind === 'tray') return { x: STATION_X.tray[loc.i], y: LAYOUT.trayY - 14 };
    return { x: this.ovens[loc.i].x, y: this.ovens[loc.i].y };
  }

  private select(loc: Loc | null): void {
    this.selected = loc;
    this.ovens.forEach((o, i) => (o.selected = !!loc && loc.kind === 'oven' && loc.i === i));
    this.refreshItems();
  }

  private isSelected(loc: Loc): boolean {
    const s = this.selected;
    return !!s && s.kind === loc.kind && s.i === loc.i;
  }

  /** Redraw the cupcakes on the plates and on the ready tray; the selected one is lifted up a little. */
  private refreshItems(): void {
    const pool = this.itemsPool;
    pool.begin();
    const LIFT = 10;
    const dragged = this.drag?.moving ? this.drag.loc : null;
    this.plates.forEach((c, i) => {
      if (!c || (dragged?.kind === 'plate' && dragged.i === i)) return;
      const lift = this.isSelected({ kind: 'plate', i }) ? LIFT : 0;
      pool.draw(c, PLATES[i].x, PLATES[i].bottom - ON_PLATE - lift, 1.1);
    });
    this.tray.forEach((c, i) => {
      if (!c || (dragged?.kind === 'tray' && dragged.i === i)) return;
      const lift = this.isSelected({ kind: 'tray', i }) ? LIFT : 0;
      pool.draw(c, STATION_X.tray[i], LAYOUT.trayY + 8 - lift, 1.0);
    });
    pool.end();
  }

  /** A cupcake that flies from one point to another and shrinks (serving, stealing). */
  private flyCupcake(c: CupcakeData, from: { x: number; y: number }, to: { x: number; y: number }, ms = 280, onDone?: () => void): void {
    const g = this.add.container(from.x, from.y, [cupcakeImage(this, c, 0, 0, 1)]).setDepth(DEPTH.fx + 2);
    this.tweens.add({
      targets: g,
      x: to.x,
      y: to.y,
      scale: 0.45,
      duration: ms,
      ease: 'Quad.easeIn',
      onComplete: () => {
        g.destroy();
        onDone?.();
      },
    });
  }

  // ---------------------------------------------------------------- player actions

  private blocked(): boolean {
    return this.phase !== 'playing' || this.time.now < this.lockUntil;
  }

  private hint(msg: string, x = W / 2, y = LAYOUT.trayY + 70): void {
    sfx(this, 'nope', 0.3);
    floatText(this, x, y, msg, '#ffd166');
  }

  // ---------------------------------------------------------------- actions (solo, host and guest)
  //
  // A click is first worked out on this device (which plate, which cupcake, with this player's own selection) into
  // an Action with explicit places. Solo and host apply it right away; a co-op guest sends it to the host, who checks
  // it (the role may do it, the places still fit) and applies it, then sends the new state back.

  /** Run an action: right here (solo / host), or ask the host (co-op guest). */
  private act(a: Action): void {
    if (this.guest) {
      this.room?.send('act', a);
      return;
    }
    this.apply(a, this.role);
  }

  /** May this player do this? Bakers handle the doughs and ovens, decorators the frostings and toppings. */
  private allowed(a: Action, by: Role | null): boolean {
    if (!by) return true;
    if (a.t === 'dough') return by === 'baker';
    if (a.t === 'frost' || a.t === 'top') return by === 'decorator';
    if ((a.t === 'move' || a.t === 'trash' || a.t === 'serve') && a.from.kind === 'oven') return by === 'baker';
    return true;
  }

  /** Is this station mine? (Always, in single player.) Otherwise a short hint says it is the partner's job. */
  private mine(job: Role, x: number, y: number): boolean {
    if (!this.role || this.role === job) return true;
    this.hint(job === 'baker' ? T.coopBakerJob : T.coopDecoratorJob, x, y);
    return false;
  }

  /** Apply an action to the real shop (solo or host). Anything that no longer fits is ignored. */
  private apply(a: Action, by: Role | null): void {
    if (this.phase !== 'playing' || !this.allowed(a, by)) return;
    switch (a.t) {
      case 'dough': {
        const slot = this.ovens.find((o) => !o.cupcake);
        if (!slot) return;
        sfx(this, 'bake_start', 0.5);
        slot.start(a.id);
        this.tutorialStarted = true;
        break;
      }
      case 'move': {
        const c = this.peek(a.from);
        if (!c || c.bake === 'raw') return;
        const fromOven = a.from.kind === 'oven' ? a.from.i : -1;
        if (a.to.kind === 'plate') {
          if (a.to.i >= this.plates.length || this.plates[a.to.i]) return;
          this.plates[a.to.i] = this.removeFrom(a.from);
        } else if (a.to.kind === 'tray') {
          if (a.to.i >= this.tray.length || this.tray[a.to.i] || c.bake === 'burnt') return;
          this.tray[a.to.i] = this.removeFrom(a.from);
        } else return;
        sfx(this, 'place', 0.45);
        // taken out in the golden moment (OvenSlot.take marks it)
        if (fromOven >= 0 && c.perfect) {
          this.perfectFx(fromOven);
          this.emit({ k: 'perfect', oven: fromOven });
        }
        break;
      }
      case 'frost': {
        const c = this.plates[a.plate];
        if (!c || c.bake === 'burnt' || c.frosting || this.takenBags.has(a.id)) return;
        c.frosting = a.id;
        sfx(this, 'place', 0.45);
        this.frostFx(a.plate, a.id);
        this.emit({ k: 'frost', plate: a.plate, id: a.id });
        break;
      }
      case 'top': {
        const c = this.plates[a.plate];
        if (!c || c.bake === 'burnt' || !c.frosting || c.topping) return;
        c.topping = a.id;
        sfx(this, 'place', 0.45, 1.25);
        this.topFx(a.plate);
        this.emit({ k: 'top', plate: a.plate });
        break;
      }
      case 'trash': {
        if (!this.peek(a.from)) return;
        this.removeFrom(a.from);
        this.trashFx();
        this.emit({ k: 'trash' });
        break;
      }
      case 'serve': {
        const c = this.customers[a.slot];
        if (!c || c.uid !== a.cid) return;
        this.serve(a.from, c);
        break;
      }
    }
    // a cupcake this player had picked may have been moved by the partner
    if (this.selected && !this.peek(this.selected)) this.select(null);
    else this.refreshItems();
    this.sendSnap();
  }

  private frostFx(plate: number, id: FrostingId): void {
    burst(this, PLATES[plate].x, PLATES[plate].bottom - ON_PLATE - 20, 'circle_05', { count: 7, tint: frostingInfo(id).color, gravity: 260, speed: [40, 120], scale: [0.18, 0.04], additive: false });
  }

  private topFx(plate: number): void {
    burst(this, PLATES[plate].x, PLATES[plate].bottom - ON_PLATE - 36, 'spark_05', { count: 8, tint: 0xfff0a8, gravity: 120, speed: [50, 140], scale: [0.2, 0.04] });
  }

  private trashFx(): void {
    sfx(this, 'trash', 0.5);
    this.trashFlap();
    burst(this, TRASH.x, TRASH.y - 20, 'smoke_05', { count: 5, tint: 0x9aa0b4, gravity: -30, speed: [20, 70], scale: [0.2, 0.5], additive: false });
  }

  /** Pick a place as this player's selection (on a co-op guest it is kept a moment while the host catches up). */
  private pickLater(loc: Loc | null): void {
    this.select(loc);
    if (this.guest && loc) this.keepSelectionUntil = this.time.now + 700;
  }

  // ---------------------------------------------------------------- player clicks

  private onDough(id: DoughId): void {
    if (this.blocked()) return;
    const b = this.bowls[DOUGHS.findIndex((d) => d.id === id)];
    if (!this.mine('baker', b.x, b.y - 96)) return;
    const slot = this.ovens.find((o) => !o.cupcake);
    if (!slot) {
      this.ovens.forEach((o) => o.shake());
      this.bowls.forEach((s) => s.shake());
      this.hint(T.ovenFull, STATION_X.oven[0] + 60, LAYOUT.stationY - 100);
      return;
    }
    if (this.guest) sfx(this, 'bake_start', 0.5);
    this.act({ t: 'dough', id });
  }

  /** Mouse down on an oven: a baked cake waits for the release (click = to a plate, drag = anywhere). */
  private onOvenDown(slot: OvenSlot): void {
    if (slot.cupcake && slot.cupcake.bake !== 'raw') return;
    this.onOven(slot);
  }

  private onOven(slot: OvenSlot): void {
    if (this.blocked()) return;
    const c = slot.cupcake;
    if (!c) return;
    if (!this.mine('baker', slot.x, slot.y - 96)) return;
    if (c.bake === 'raw') {
      this.hint(T.stillBaking, slot.x, slot.y - 96);
      return;
    }
    const index = this.ovens.indexOf(slot);
    const free = this.plates.indexOf(null);
    if (free < 0) {
      // every plate is busy: select it, so the trash (burnt) or a free tray slot (baked) takes it
      this.select({ kind: 'oven', i: index });
      this.hint(c.bake === 'burnt' ? T.burntSelected : T.plateFullTray, slot.x, slot.y - 96);
      return;
    }
    sfx(this, 'pickup', 0.5);
    this.act({ t: 'move', from: { kind: 'oven', i: index }, to: { kind: 'plate', i: free } });
    this.pickLater({ kind: 'plate', i: free });
  }

  private onPlate(i: number): void {
    if (this.blocked()) return;
    if (this.plates[i]) {
      sfx(this, 'pickup', 0.35);
      this.select({ kind: 'plate', i });
      return;
    }
    // an empty plate: the selected cupcake moves onto it
    if (this.selected) this.moveToPlate(this.selected, i);
  }

  /** Move a cupcake (plate, tray or baked oven one) onto an empty plate (it stays selected). */
  private moveToPlate(from: Loc, i: number): void {
    const c = this.peek(from);
    if (this.plates[i] || !c || c.bake === 'raw') return;
    if (from.kind === 'oven' && !this.mine('baker', PLATES[i].x, PLATES[i].bottom - 130)) return;
    if (this.guest) sfx(this, 'place', 0.45);
    this.act({ t: 'move', from, to: { kind: 'plate', i } });
    this.pickLater({ kind: 'plate', i });
  }

  /**
   * The plate the next frosting / topping goes on: the selected plate, otherwise the first plate whose
   * cupcake still needs that step (otherwise any cupcake, so the hint explains why it does not fit).
   */
  private workPlate(needs: (c: CupcakeData) => boolean): number {
    if (this.selected?.kind === 'plate' && this.plates[this.selected.i]) return this.selected.i;
    const i = this.plates.findIndex((c) => c && c.bake !== 'burnt' && needs(c));
    return i >= 0 ? i : this.plates.findIndex((c) => c);
  }

  private onFrosting(id: FrostingId, bx: number, by: number): void {
    if (this.blocked()) return;
    if (!this.mine('decorator', bx, by - 96)) return;
    if (this.takenBags.has(id)) return this.hint(T.bagStolen, bx, by - 96);
    const i = this.workPlate((c) => !c.frosting);
    const c = i >= 0 ? this.plates[i] : null;
    if (!c) return this.hint(T.plateEmpty, bx, by - 96);
    if (c.bake === 'burnt') return this.hint(T.burntNoDecorate, bx, by - 96);
    if (c.frosting) return this.hint(T.alreadyFrosted, bx, by - 96);
    if (this.guest) sfx(this, 'place', 0.45);
    this.act({ t: 'frost', id, plate: i });
  }

  private onTopping(id: ToppingId, bx: number, by: number): void {
    if (this.blocked()) return;
    if (!this.mine('decorator', bx, by - 96)) return;
    const i = this.workPlate((c) => !!c.frosting && !c.topping);
    const c = i >= 0 ? this.plates[i] : null;
    if (!c) return this.hint(T.plateEmpty, bx, by - 96);
    if (c.bake === 'burnt') return this.hint(T.burntNoDecorate, bx, by - 96);
    if (!c.frosting) return this.hint(T.frostingFirst, bx, by - 96);
    if (c.topping) return this.hint(T.alreadyTopped, bx, by - 96);
    if (this.guest) sfx(this, 'place', 0.45, 1.25);
    this.act({ t: 'top', id, plate: i });
  }

  /** The selected plate if its cupcake is finished, otherwise the first plate with a finished one (-1 = none). */
  private finishedPlate(prefer?: (c: CupcakeData) => boolean): number {
    const s = this.selected;
    if (s?.kind === 'plate') {
      const c = this.plates[s.i];
      return c && isFinished(c) ? s.i : -1;
    }
    const ok = (c: CupcakeData | null): c is CupcakeData => !!c && c.bake !== 'burnt' && isFinished(c);
    const best = prefer ? this.plates.findIndex((c) => ok(c) && prefer(c)) : -1;
    return best >= 0 ? best : this.plates.findIndex(ok);
  }

  private onTray(i: number): void {
    if (this.blocked()) return;
    const x = STATION_X.tray[i];
    if (this.tray[i]) {
      // pick a waiting cupcake: it is now the one that will be served to the next customer you click
      sfx(this, 'pickup', 0.4);
      this.select({ kind: 'tray', i });
      return;
    }
    // an empty slot: the selected cake goes there (plain ones too); otherwise the first finished plate cupcake
    if (this.selected && this.peek(this.selected)) return this.putOnTray(this.selected, i);
    const p = this.finishedPlate();
    if (p >= 0) return this.putOnTray({ kind: 'plate', i: p }, i);
    this.hint(T.trayNeedsFinished, x, LAYOUT.trayY - 70);
  }

  /** Park a cake on a free tray slot to wait (finished or not; burnt ones only go to the trash). */
  private putOnTray(from: Loc, slot: number): void {
    const c = this.peek(from);
    if (!c || this.tray[slot]) return;
    if (c.bake === 'burnt') return this.hint(T.burntNoTray, STATION_X.tray[slot], LAYOUT.trayY - 70);
    if (c.bake === 'raw') return;
    if (from.kind === 'oven' && !this.mine('baker', STATION_X.tray[slot], LAYOUT.trayY - 70)) return;
    if (this.guest) sfx(this, 'place', 0.45);
    this.act({ t: 'move', from, to: { kind: 'tray', i: slot } });
    this.select(null);
  }

  private onTrash(): void {
    if (this.blocked()) return;
    // nothing selected: with a single cupcake on the plates, that one goes
    const full = this.plates.flatMap((c, i) => (c ? [i] : []));
    const loc: Loc | null = this.selected ?? (full.length === 1 ? { kind: 'plate', i: full[0] } : null);
    if (!loc || !this.peek(loc)) return this.hint(T.nothingToTrash, TRASH.x - 60, TRASH.y - 50);
    if (loc.kind === 'oven' && !this.mine('baker', TRASH.x - 60, TRASH.y - 50)) return;
    if (this.guest) this.trashFx();
    this.act({ t: 'trash', from: loc });
    this.select(null);
  }

  private onCustomer(c: Customer): void {
    if (this.blocked()) return;
    // the selected cupcake wins; otherwise a finished plate cupcake (one that matches the order first)
    let loc: Loc | null = null;
    if (this.selected && this.selected.kind !== 'oven') loc = this.selected;
    else {
      const p = this.finishedPlate((item) => matchesOrder(item, c.order));
      const any = this.plates.findIndex((item) => item);
      if (p >= 0) loc = { kind: 'plate', i: p };
      else if (any >= 0) loc = { kind: 'plate', i: any };
    }
    const item = loc ? this.peek(loc) : null;
    if (!loc || !item) return this.hint(T.nothingToServe, c.x, c.y - 10);
    if (item.bake === 'burnt') return this.hint(T.burntNoServe, c.x, c.y - 10);
    if (!isFinished(item)) return this.hint(T.notFinished, c.x, c.y - 10);
    this.act({ t: 'serve', from: loc, slot: c.slot, cid: c.uid });
    this.select(null);
  }

  /** Give the cupcake at `loc` to customer `c` (solo / host): pay and tip, or a wrong cupcake. */
  private serve(loc: Loc, c: Customer): void {
    const item = this.peek(loc);
    if (!item || item.bake === 'burnt' || !isFinished(item)) return;
    const from = this.locPos(loc);
    this.removeFrom(loc);

    if (matchesOrder(item, c.order)) {
      // correct cupcake: always $5, plus a tip that depends on the customer's mood right now
      const tip = CONFIG.tips[c.mood];
      const pay = CONFIG.price + tip + (item.perfect ? CONFIG.perfectBake.bonus : 0);
      this.earned += pay;
      this.stats.served++;
      if (c.mood === 'happy') this.stats.happy++;
      this.addStreak();
      this.customers[c.slot] = null;
      c.lock();
      this.emit({ k: 'pay', slot: c.slot, cid: c.uid, item, from, pay, tip });
      if (c.kind === 'ghost') this.serveGhost(c, item, pay, tip);
      else this.serveHappy(c, item, from, pay, tip);
    } else {
      // wrong cupcake: the customer takes it, hates it and storms off (the guided first customer stays and waits)
      this.stats.wrong++;
      this.breakStreak();
      this.emit({ k: 'wrong', slot: c.slot, cid: c.uid, item, from });
      if (c === this.tutorialCustomer) {
        this.wrongFx(c, item, from);
        c.hitPatience(CONFIG.wrongOrderPatiencePenalty);
      } else this.stormOff(c, item, from);
    }
  }

  private wrongFx(c: Customer, item: CupcakeData, from: { x: number; y: number }): void {
    sfx(this, 'serve_wrong', 0.5);
    this.flyCupcake(item, from, { x: c.x, y: c.y - 10 }, 240, () =>
      burst(this, c.x, c.y - 20, 'smoke_05', { count: 7, tint: 0xff4d6d, gravity: -40, speed: [30, 110], scale: [0.25, 0.6], additive: false }),
    );
    c.shake();
  }

  /** A wrong cupcake: it reaches the customer, they turn red and leave angry. The seat stays taken until then. */
  private stormOff(c: Customer, item: CupcakeData, from: { x: number; y: number }): void {
    this.customers[c.slot] = null;
    this.leavingSeats.add(c.slot);
    c.lock();
    this.wrongFx(c, item, from);
    this.time.delayedCall(260, () => c.refuse());
    this.time.delayedCall(1100, () => {
      sfx(this, 'customer_left', 0.4);
      c.leave('angry');
      this.leavingSeats.delete(c.slot);
    });
  }

  private serveHappy(c: Customer, item: CupcakeData, from: { x: number; y: number }, pay: number, tip: number): void {
    sfx(this, 'serve_ok', 0.55);
    this.flyCupcake(item, from, { x: c.x, y: c.y - 10 }, 240);
    this.payout(c, pay, tip, item);
    this.cheer(c, tip);
    c.leave('happy');
  }

  /** The ghost: the cupcake falls right through it onto the floor, but it still pays in full. */
  private serveGhost(c: Customer, item: CupcakeData, pay: number, tip: number): void {
    const g = this.add.container(c.x, c.y - 6, [cupcakeImage(this, item, 0, 0, 1)]).setDepth(DEPTH.monster + 1);
    this.tweens.add({ targets: g, y: LAYOUT.counterTop + 60, angle: 40, alpha: 0, duration: 650, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
    sfx(this, 'place', 0.6, 0.55);
    this.time.delayedCall(300, () => {
      sfx(this, 'serve_ok', 0.5);
      this.payout(c, pay, tip, item);
      this.cheer(c, tip);
      c.leave('happy');
    });
  }

  /** Served fast (still happy, full tip): the monster cheers in its own voice, a little higher and quicker. */
  private cheer(c: Customer, tip: number): void {
    if (tip < CONFIG.tips.happy || !c.def.sprite) return;
    playVoice(this, c.def.sprite as VoiceId, { pitch: 1.25, speed: 1.35 });
    c.cheer();
  }

  /** The golden moment was hit: "Perfect!" over the oven with a gold sparkle. */
  private perfectFx(oven: number): void {
    const o = this.ovens[oven];
    if (!o) return;
    sfx(this, 'star', 0.45, 1.3);
    floatText(this, o.x, o.y - 96, T.perfect, '#ffd166', 28);
    burst(this, o.x, o.y - 20, 'star_04', { count: 12, tint: [0xffe066, 0xffc93a], gravity: 60, speed: [60, 170] });
  }

  private payout(c: Customer, pay: number, tip: number, item?: CupcakeData): void {
    const extras = [tip > 0 ? `+$${tip}` : '', item?.perfect ? T.perfectBonus(CONFIG.perfectBake.bonus) : ''].filter(Boolean).join(', ');
    floatText(this, c.x, c.y - 16, `+$${pay}${extras ? `  (${extras})` : ''}`, '#7dffb0', 26);
    burst(this, c.x, c.y - 30, 'star_01', { count: 12, tint: [0xffe066, 0xff8fc7, 0x8fffd0], gravity: 160 });
    coinFlight(this, { x: c.x, y: c.y + 20 }, this.shop.jarPos, Math.min(6, 2 + Math.ceil(pay / 4)), () => {
      sfx(this, 'coin', 0.22, Phaser.Math.FloatBetween(0.9, 1.3));
      this.shop.jarBump();
    });
  }

  // ---------------------------------------------------------------- customers and special monsters

  // ---------------------------------------------------------------- first-order guide (Day 1, once)

  /** Run the guide for the tutorial customer; it ends as soon as that customer is served (or gone). */
  private updateTutorial(tc: Customer): void {
    if (!this.customers.includes(tc)) {
      this.tutorialGuide?.hide();
      this.tutorialCustomer = null;
      this.tutorialOn = false;
      if (!gameState.seenCards.includes('tutorial')) gameState.seenCards.push('tutorial');
      // the next customer comes soon after the lesson
      this.spawnIn = Math.min(this.spawnIn, 4);
      if (this.stats.served > 0) floatText(this, W / 2, 330, T.tutorialDone, '#7dffb0', 30);
      return;
    }
    this.tutorialGuide?.show(this.tutorialStep(tc));
  }

  /** A glowing outline around the open (first three) items of a group of stations. */
  private groupBox(spots: Spot[], padX: number): TutorialBox {
    const open = spots.slice(0, 3);
    const x0 = Math.max(4, Math.min(...open.map((s) => s.x)) - padX);
    const x1 = Math.min(W - 4, Math.max(...open.map((s) => s.x)) + padX);
    const y0 = Math.min(...open.map((s) => s.y)) - 70;
    const y1 = Math.min(H - 4, Math.max(...open.map((s) => s.y)) + 62);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /** What the player should do next for the tutorial customer's order, worked out from what is on the table. */
  private tutorialStep(tc: Customer): TutorialStep {
    const o = tc.order;
    const bowl = this.bowls[DOUGHS.findIndex((d) => d.id === o.dough)];
    const bag = this.bags[FROSTINGS.findIndex((f) => f.id === o.frosting)];
    const jar = this.jars[TOPPINGS.findIndex((t) => t.id === o.topping)];
    const trash = (text: string): TutorialPointer => ({ tx: TRASH.x, ty: TRASH.y - 48, text });

    // a cupcake is already on a plate or the tray
    const item = this.plates.find((p) => p) ?? this.tray.find((p) => p) ?? null;
    if (item) {
      if (item.bake === 'burnt') return { key: 'burnt-plate', pointers: [trash(T.tutBurntPlate)] };
      const wrong = item.dough !== o.dough || (!!item.frosting && item.frosting !== o.frosting) || (!!item.topping && item.topping !== o.topping);
      if (wrong) return { key: 'wrong', pointers: [trash(T.tutWrong)] };
      if (!item.frosting) {
        return {
          key: 'frosting',
          pointers: [{ tx: bag.x, ty: bag.y - 64, text: T.tutFrosting(frostingInfo(o.frosting).name) }],
          boxes: [this.groupBox(this.bags, 50)],
        };
      }
      if (!item.topping) {
        return {
          key: 'topping',
          pointers: [{ tx: jar.x, ty: jar.y - 64, text: T.tutTopping(toppingInfo(o.topping).name) }],
          boxes: [this.groupBox(this.jars, 42)],
        };
      }
      return { key: 'serve', pointers: [{ tx: tc.x, ty: tc.y - 92, text: T.tutServe }] };
    }

    // something is in the oven
    const oven = this.ovens.find((ov) => ov.cupcake);
    if (oven?.cupcake) {
      const here = (text: string): TutorialPointer => ({ tx: oven.x, ty: oven.y - 84, text });
      if (oven.cupcake.bake === 'burnt') return { key: 'burnt-oven', pointers: [here(T.tutBurntOven), trash(T.tutTrashAfter)] };
      if (oven.cupcake.bake === 'raw') return { key: 'bake', pointers: [here(T.tutBake), trash(T.tutTrashInfo)] };
      return { key: 'ready', pointers: [here(T.tutReady)] };
    }

    // nothing yet: read the order, then pick the dough
    const dough: TutorialPointer = { tx: bowl.x, ty: bowl.y - 56, text: T.tutDough(doughInfo(o.dough).name) };
    const boxes = [this.groupBox(this.bowls, 60)];
    if (!this.tutorialStarted) {
      return { key: 'order', pointers: [{ tx: tc.x + LAYOUT.bubbleDX, ty: LAYOUT.bubbleY - 62, text: T.tutOrder }, dough], boxes };
    }
    return { key: 'dough', pointers: [dough], boxes };
  }

  private nextNormal(): MonsterDef {
    if (this.round.length === 0) this.round = normalRound(this.rand.customers, this.lastNormal);
    // still one of each per round, but a look that is already at the counter waits for its turn if it can
    const here = new Set(this.customers.map((c) => c?.def.id));
    const free = this.round.findIndex((m) => !here.has(m.id));
    this.lastNormal = this.round.splice(Math.max(0, free), 1)[0];
    return this.lastNormal;
  }

  /** Seat a new customer. `special` forces a special monster (for the daily guarantee). */
  private trySpawn(special?: SpecialId): boolean {
    const free = this.customers.flatMap((c, i) => (c || i === this.thiefSeat || this.leavingSeats.has(i) ? [] : [i]));
    if (free.length === 0 || this.customers.length - free.length >= this.day.seats) return false;

    // special monsters only come at their planned moments (no surprise extras), so every night can be learned
    const kind: SpecialId | undefined = special;
    // seeded: in the league every player gets the same customers, orders and seats in the same order
    const def = kind ? pickSpecial(kind, this.rand.customers) : this.nextNormal();
    const slot = pick(this.rand.seats, free);
    sfx(this, 'customer_arrive', 0.25);
    // each character says hello in its own voice (ghost "wooo", witch "hehehe"...) as it pops up
    if (def.sprite) this.time.delayedCall(250, () => playVoice(this, def.sprite as VoiceId));
    const order = randomOrder(this.day.open, this.rand.orders);
    // now and then a regular customer leaves the flavors to the player (not on night 1 or for the guided first order)
    const guided = this.tutorialOn && !this.tutorialCustomer;
    const surpriseOk = !kind && !guided && (this.mode === 'league' || this.nightIndex >= 1);
    if (surpriseOk && this.rand.orders() < CONFIG.surpriseChance) order.surprise = true;
    const customer = new Customer(this, slot, LAYOUT.customerSlotsX[slot], def, this.day.patience, order, (cust) => this.onCustomer(cust));
    customer.uid = ++this.nextUid;
    this.customers[slot] = customer;
    // the very first regular customer of the very first day is the one the guide follows
    if (this.tutorialOn && !this.tutorialCustomer && !kind) {
      this.tutorialCustomer = customer;
      customer.frozen = true;
    }
    if (def.kind === 'vampire') this.time.delayedCall(700, () => this.vampireArrives(customer));
    return true;
  }

  /** The vampire bites the player on arrival, unless garlic is on the counter. */
  private vampireArrives(c: Customer): void {
    if (this.phase !== 'playing') return;
    if (this.day.gear.garlic) {
      c.disgust();
      sfx(this, 'nope', 0.4);
      return;
    }
    // he lunges at the player (grows and comes closer); the bite lands when he arrives and he stays for its whole length
    c.lunge(CONFIG.biteSec * 1000);
    // co-op: he bites one of the two bakers (they take turns); the other one keeps the shop going
    const target = this.biteTurn;
    if (this.role) {
      this.biteTurn = otherRole(target);
      this.emit({ k: 'bite', slot: c.slot, cid: c.uid, target });
      if (target !== this.role) return;
    }
    this.time.delayedCall(LUNGE_ARRIVE_MS, () => {
      if (this.phase === 'playing') this.bite();
    });
  }

  /** Red screen, "BITTEN!", and no clicking for a moment (CONFIG.biteSec). The ovens keep running. */
  private bite(): void {
    this.stats.bites++;
    const ms = CONFIG.biteSec * 1000;
    this.lockUntil = this.time.now + ms;
    sfx(this, 'serve_wrong', 0.6, 0.55);
    this.cameras.main.shake(320, 0.01);

    const red = this.add.rectangle(W / 2, H / 2, W, H, 0xc1121f, 0.3).setDepth(DEPTH.overlay - 5);
    this.tweens.add({ targets: red, alpha: 0.12, duration: 420, yoyo: true, repeat: -1 });
    const title = this.add
      .text(W / 2, H / 2 - 20, T.bitten, { fontFamily: FONT, fontSize: '96px', color: '#ffffff', fontStyle: 'bold', stroke: '#7a0b16', strokeThickness: 14 })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay - 4)
      .setScale(0.4);
    this.tweens.add({ targets: title, scale: 1, duration: 300, ease: 'Back.easeOut' });
    const count = this.add
      .text(W / 2, H / 2 + 70, String(CONFIG.biteSec), { fontFamily: FONT, fontSize: '56px', color: '#ffd1d6', fontStyle: 'bold', stroke: '#7a0b16', strokeThickness: 8 })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay - 4);
    this.time.addEvent({
      delay: 100,
      repeat: CONFIG.biteSec * 10 - 1,
      callback: () => count.setText(String(Math.max(1, Math.ceil((this.lockUntil - this.time.now) / 1000)))),
    });
    this.time.delayedCall(ms, () => {
      this.tweens.add({
        targets: [red, title, count],
        alpha: 0,
        duration: 250,
        onComplete: () => [red, title, count].forEach((o) => o.destroy()),
      });
    });
  }

  /** The thief runs in front of the counter. It takes everything on the tray, unless the guard is there. */
  /** The dragon's fire: once per visit one cupcake on a plate or the tray (picked at random) is burnt. */
  private dragonTick(c: Customer, dt: number): void {
    c.fireIn -= dt;
    if (c.fireIn > 0) return;
    const at = (kind: 'plate' | 'tray', list: (CupcakeData | null)[]) => list.flatMap((item, i) => (item && item.bake !== 'burnt' ? [{ item, loc: { kind, i } as Loc }] : []));
    const all = [...at('tray', this.tray), ...at('plate', this.plates)];
    // nothing to burn yet: it waits for the next cupcake
    if (all.length === 0) return;
    const target = all[Math.floor(Math.random() * all.length)];
    // only one cupcake per visit
    c.fireIn = Infinity;
    const to = this.locPos(target.loc);
    c.breatheFire(to.x, to.y);
    this.emit({ k: 'fire', slot: c.slot, cid: c.uid, loc: target.loc });
    this.fireFx(target.loc);
    // frosting and topping stay on the cake, charred (see cupcakeArt)
    const burnt: CupcakeData = { ...target.item, bake: 'burnt', tone: 1, perfect: false };
    if (target.loc.kind === 'plate') this.plates[target.loc.i] = burnt;
    else this.tray[target.loc.i] = burnt;
    this.refreshItems();
  }

  /** A ball of flame flies from the counter onto the cupcake. */
  private fireFx(loc: Loc): void {
    const to = this.locPos(loc);
    sfx(this, 'burnt', 0.5);
    burst(this, to.x, to.y, 'flame_01');
  }

  /** The thief comes to a free seat at the counter (kept free for him until he leaves). False if none is free. */
  /** What the thief can take: cakes on the ready tray (finished ones first), then finished cupcakes on the plates. */
  private thiefLoot(): { c: CupcakeData; loc: Loc }[] {
    const tray = this.tray.flatMap((c, i) => (c && c.bake !== 'burnt' ? [{ c, loc: { kind: 'tray', i } as Loc }] : []));
    tray.sort((a, b) => Number(isFinished(b.c)) - Number(isFinished(a.c)));
    const plates = this.plates.flatMap((c, i) => (c && c.bake !== 'burnt' && isFinished(c) ? [{ c, loc: { kind: 'plate', i } as Loc }] : []));
    return [...tray, ...plates];
  }

  private spawnThief(): boolean {
    const free = this.customers.flatMap((c, i) => (c || i === this.thiefSeat || this.leavingSeats.has(i) ? [] : [i]));
    if (free.length === 0) return false;
    const seat = pick(this.rand.seats, free);
    this.thiefSeat = seat;
    this.emit({ k: 'thief', seat });
    const thief = new Thief(this);
    this.thieves.push(thief);
    playVoice(this, 'thief');
    let grabbed: { c: CupcakeData; loc: Loc }[] = [];
    let bag: FrostingId | null = null;
    thief.run(
      LAYOUT.customerSlotsX[seat],
      (): ThiefOutcome => {
        // he does not grab while the player is frozen by a bite: that would be unfair
        if (this.time.now < this.lockUntil) return 'wait';
        // at most one ready cupcake; if there is none yet he waits for one
        const loot = this.thiefLoot().slice(0, CONFIG.thiefSteals);
        if (loot.length === 0) {
          // no cupcake to take: he grabs a piping bag, and that flavor is gone for the rest of the night
          bag = this.pickBag();
          if (!bag) return 'wait';
          this.emit({ k: 'stealBag', id: bag });
          this.takeBag(thief, bag);
          sfx(this, 'nope', 0.5, 0.7);
          return this.guard ? 'caught' : 'steal';
        }
        this.emit({ k: 'steal', item: loot[0].c, from: loot[0].loc });
        for (const { c, loc } of loot) {
          this.flyCupcake(c, this.locPos(loc), { x: thief.x, y: thief.y - 20 }, 320);
          this.removeFrom(loc);
        }
        this.time.delayedCall(320, () => thief.holdCupcake(loot[0].c));
        if (this.selected && loot.some(({ loc }) => loc.kind === this.selected?.kind && loc.i === this.selected?.i)) this.select(null);
        else this.refreshItems();
        // with a guard he is caught red-handed: the guard walks over and the cupcake goes back (see thiefCaught)
        if (this.guard) {
          grabbed = loot;
          sfx(this, 'nope', 0.5, 0.7);
          return 'caught';
        }
        this.stats.stolen += loot.length;
        sfx(this, 'nope', 0.5, 0.7);
        return 'steal';
      },
      () => {
        this.thieves = this.thieves.filter((t) => t !== thief);
        if (this.thiefSeat === seat) this.thiefSeat = null;
      },
      () => this.thiefCaught(thief, grabbed, bag),
    );
    return true;
  }

  /** Which piping bag the thief takes (null = he already has tonight's share). */
  private pickBag(): FrostingId | null {
    if (this.takenBags.size >= CONFIG.thiefBags) return null;
    const open = FROSTINGS.filter((f) => (!f.extra || this.day.open(f.id)) && !this.takenBags.has(f.id));
    return open.length ? open[Math.floor(Math.random() * open.length)].id : null;
  }

  private bagSpot(id: FrostingId): Spot {
    return this.bags[FROSTINGS.findIndex((f) => f.id === id)];
  }

  /** The bag leaves the pocket, flies to the thief and stays in his hand. */
  private takeBag(thief: Thief, id: FrostingId): void {
    this.takenBags.add(id);
    const spot = this.bagSpot(id);
    spot.show(false);
    this.flyBag(id, spot, { x: thief.x, y: thief.y - 20 }, () => thief.holdBag(bagKey(id)));
  }

  private flyBag(id: FrostingId, from: Pos, to: Pos, onDone: () => void): void {
    const img = this.add.image(from.x, from.y, bagKey(id)).setDepth(DEPTH.hand);
    img.setScale(100 / img.height);
    this.tweens.add({
      targets: img,
      x: to.x,
      y: to.y,
      duration: 420,
      ease: 'Quad.easeInOut',
      onComplete: () => {
        img.destroy();
        onDone();
      },
    });
  }

  /**
   * The thief has a cupcake in his hand and the guard is here: the guard walks over and catches him (+$5),
   * the thief turns sad, puts the cupcake back on the tray and slinks away.
   */
  private thiefCaught(thief: Thief, grabbed: { c: CupcakeData; loc: Loc }[], bag: FrostingId | null = null): void {
    const guard = this.guard;
    if (!guard || this.phase === 'ended') {
      thief.vanish();
      return;
    }
    // he comes up to the counter next to the thief, on the door side when there is room (he grows as he gets closer)
    const gx = thief.x - 150 > 80 ? thief.x - 150 : thief.x + 150;
    guard.approach(gx, 1300, () => {
      if (this.phase === 'ended') return;
      this.earned += CONFIG.guardBonus;
      this.stats.caught++;
      guard.hop(22, 160);
      guard.say(T.guardCatch[Math.floor(Math.random() * T.guardCatch.length)]);
      burst(this, thief.x, thief.y - 30, 'star_01', { count: 10, tint: 0xffe066, gravity: 140 });
      coinFlight(this, { x: thief.x, y: thief.y }, this.shop.jarPos, 3, () => sfx(this, 'coin', 0.22));
      sfx(this, 'serve_ok', 0.5);
      this.time.delayedCall(950, () => {
        thief.getCaught();
        this.time.delayedCall(500, () => {
          for (const { c, loc } of grabbed) this.flyCupcake(c, { x: thief.x, y: thief.y - 20 }, this.locPos(loc), 420, () => this.putBack(c, loc));
          if (bag) {
            this.flyBag(bag, { x: thief.x, y: thief.y - 20 }, this.bagSpot(bag), () => {
              this.takenBags.delete(bag);
              this.bagSpot(bag).show(true);
              this.sendSnap();
              sfx(this, 'place', 0.4);
            });
          }
        });
        this.time.delayedCall(1800, () => {
          thief.vanish();
          guard.retreat(1100);
        });
      });
    });
  }

  /** The cupcake the thief gave back: onto its old spot, or onto any free tray spot if that one was taken meanwhile. */
  private putBack(c: CupcakeData, loc: Loc): void {
    if (this.phase === 'ended') return;
    if (loc.kind === 'plate' && !this.plates[loc.i]) this.plates[loc.i] = c;
    else if (loc.kind === 'tray' && !this.tray[loc.i]) this.tray[loc.i] = c;
    else {
      const free = this.tray.findIndex((x) => !x);
      if (free < 0) return;
      this.tray[free] = c;
    }
    sfx(this, 'place', 0.4);
    this.refreshItems();
  }

  // ---------------------------------------------------------------- co-op: two devices, one shop

  /** Host: tell the partner something happened (money, a wrong cupcake, a bite, the thief, the end...). */
  private emit(ev: CoopEvent): void {
    if (this.room && !this.guest) this.room.send('ev', ev);
  }

  /** Host: the whole shop state for the partner's screen. */
  private sendSnap(): void {
    if (!this.room || this.guest) return;
    const snap: Snap = {
      e: this.elapsed,
      m: this.earned,
      p: this.plates,
      t: this.tray,
      x: [...this.takenBags],
      o: this.ovens.map((o) => (o.cupcake ? { c: o.cupcake, el: o.elapsed } : null)),
      c: this.customers.map((c) => (c ? { id: c.uid, d: c.def.id, or: c.order, pa: c.patience } : null)),
    };
    this.room.send('snap', snap);
  }

  /** Listen to the room for this night (both sides) and handle the partner coming and going. */
  private bindCoop(r: CoopRoom): void {
    bindRoom(
      this,
      r,
      {
        act: (a: Action) => {
          if (!this.guest && this.role) this.apply(a, otherRole(this.role));
        },
        snap: (s: Snap) => {
          if (this.guest) this.applySnap(s);
        },
        ev: (ev: CoopEvent) => {
          if (this.guest) this.onCoopEvent(ev);
        },
        go: () => {
          if (this.guest && this.phase === 'intro') this.closeIntro?.();
        },
        pause: () => this.pauseLocal(),
        resume: () => this.resumeLocal(),
        hello: (h: { inNight: boolean }) => {
          // the partner (re)joined during the night: send them into it if needed, then carry on together
          if (this.guest || this.phase === 'ended') return;
          if (!h.inNight) r.send('start', { night: this.nightIndex, seed: this.seed, hostRole: this.role, late: true });
          this.sendSnap();
          this.resumeLocal();
          r.send('resume');
        },
        bye: () => this.partnerGone(),
      },
      (here) => {
        if (here) {
          if (this.guest) r.send('hello', { inNight: true });
        } else this.partnerGone();
      },
    );
  }

  /** The partner left or lost the connection: both wait (the pause menu shows it and offers to leave). */
  private partnerGone(): void {
    if (this.phase === 'ended') return;
    this.pauseLocal(true);
  }

  /** Guest: draw the shop as the host sees it (keeping objects that did not change, so drags are not cut). */
  private applySnap(s: Snap): void {
    this.elapsed = s.e;
    this.earned = s.m;
    this.takenBags = new Set(s.x);
    FROSTINGS.forEach((f, i) => {
      if (!f.extra || this.day.open(f.id)) this.bags[i]?.show(!this.takenBags.has(f.id));
    });
    s.p.forEach((c, i) => {
      if (i < this.plates.length && !sameCupcake(this.plates[i], c)) this.plates[i] = c;
    });
    s.t.forEach((c, i) => {
      if (i < this.tray.length && !sameCupcake(this.tray[i], c)) this.tray[i] = c;
    });
    s.o.forEach((o, i) => this.ovens[i]?.mirror(o?.c ?? null, o?.el ?? 0));
    s.c.forEach((sc, slot) => {
      const cur = this.customers[slot];
      if (cur && (!sc || sc.id !== cur.uid)) {
        cur.leave('happy');
        this.customers[slot] = null;
      }
      if (sc && !this.customers[slot]) {
        const def = monsterById(sc.d);
        if (!def) return;
        const c = new Customer(this, slot, LAYOUT.customerSlotsX[slot], def, this.day.patience, sc.or, (cust) => this.onCustomer(cust));
        c.uid = sc.id;
        this.customers[slot] = c;
        sfx(this, 'customer_arrive', 0.25);
        if (def.sprite) this.time.delayedCall(250, () => playVoice(this, def.sprite as VoiceId));
      }
      if (sc) this.customers[slot]!.patience = sc.pa;
    });
    // my selection is gone (the partner used that cupcake), unless I just picked it and the host is catching up
    if (this.selected && !this.peek(this.selected) && this.time.now > this.keepSelectionUntil) this.select(null);
    else this.refreshItems();
  }

  /** Guest: something happened on the host's side; show it here too. */
  private onCoopEvent(ev: CoopEvent): void {
    const cust = (slot: number, cid: number) => {
      const c = this.customers[slot];
      return c && c.uid === cid ? c : null;
    };
    switch (ev.k) {
      case 'pay': {
        const c = cust(ev.slot, ev.cid);
        if (!c) return;
        this.customers[ev.slot] = null;
        c.lock();
        if (c.kind === 'ghost') this.serveGhost(c, ev.item, ev.pay, ev.tip);
        else this.serveHappy(c, ev.item, ev.from, ev.pay, ev.tip);
        return;
      }
      case 'wrong': {
        const c = cust(ev.slot, ev.cid);
        if (c) this.stormOff(c, ev.item, ev.from);
        return;
      }
      case 'left': {
        const c = cust(ev.slot, ev.cid);
        if (!c) return;
        sfx(this, 'customer_left', 0.4);
        c.leave(ev.angry ? 'angry' : 'happy');
        this.customers[ev.slot] = null;
        return;
      }
      case 'frost':
        this.frostFx(ev.plate, ev.id);
        return;
      case 'top':
        this.topFx(ev.plate);
        return;
      case 'trash':
        this.trashFx();
        return;
      case 'perfect':
        this.perfectFx(ev.oven);
        return;
      case 'bite': {
        const c = cust(ev.slot, ev.cid);
        c?.lunge(CONFIG.biteSec * 1000);
        if (ev.target === this.role) this.time.delayedCall(LUNGE_ARRIVE_MS, () => this.bite());
        return;
      }
      case 'fire':
      {
        const to = this.locPos(ev.loc);
        cust(ev.slot, ev.cid)?.breatheFire(to.x, to.y);
        this.fireFx(ev.loc);
      }
        return;
      case 'thief':
        this.guestThief(ev.seat);
        return;
      case 'steal': {
        const t = this.thieves[0];
        if (!t) return;
        this.thiefOutcome = 'steal';
        this.flyCupcake(ev.item, this.locPos(ev.from), { x: t.x, y: t.y - 20 }, 320);
        this.time.delayedCall(320, () => t.holdCupcake(ev.item));
        return;
      }
      case 'stealBag': {
        const t = this.thieves[0];
        if (!t) return;
        this.thiefOutcome = 'steal';
        this.takeBag(t, ev.id);
        return;
      }
      case 'end':
        this.endDay(T.dayOver, ev.end);
        return;
    }
  }

  /** Guest: the thief walks in as on the host's screen; he grabs when the host says so. */
  private guestThief(seat: number): void {
    const thief = new Thief(this);
    this.thieves.push(thief);
    this.thiefOutcome = null;
    playVoice(this, 'thief');
    thief.run(
      LAYOUT.customerSlotsX[seat],
      (): ThiefOutcome => this.thiefOutcome ?? 'wait',
      () => {
        this.thieves = this.thieves.filter((t) => t !== thief);
      },
      () => thief.vanish(),
    );
  }

  /** Pause here (the partner paused, or left: then `waiting` says so on the pause menu). */
  private pauseLocal(waiting = false): void {
    if (this.phase !== 'playing') return;
    if (this.scene.isPaused()) {
      if (waiting) this.scene.get('Pause').events.emit('coop-waiting', true);
      return;
    }
    this.drag = null;
    this.ovens.forEach((o) => (o.held = false));
    this.dragGfx.setVisible(false);
    this.refreshItems();
    this.scene.pause();
    this.scene.launch('Pause', { coop: true, waiting });
  }

  private resumeLocal(): void {
    if (!this.scene.isPaused()) return;
    this.scene.stop('Pause');
    this.scene.resume();
  }

  // ---------------------------------------------------------------- end of day

  /** End the day: when time runs out, or early when all 3 stars are earned (then `title` says so). */
  private endDay(title: string = T.dayOver, given?: NightEnd): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    // co-op: both show the same result (the host's numbers)
    const end: NightEnd = given ?? { mode: this.mode, seed: this.seed, earned: this.earned, stats: this.stats, night: this.nightIndex };
    this.emit({ k: 'end', end });
    this.select(null);
    // no new customers; everyone at the counter leaves
    this.customers.forEach((c, i) => {
      c?.leave('happy');
      this.customers[i] = null;
    });
    this.thieves.forEach((t) => t.destroy());
    this.thieves = [];
    this.thiefSeat = null;
    sfx(this, 'win', 0.4);
    const t = this.add
      .text(W / 2, H / 2 - 30, title, { fontFamily: FONT, fontSize: '92px', color: '#ffffff', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 12 })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay)
      .setScale(0.3);
    this.tweens.add({ targets: t, scale: 1, duration: 450, ease: 'Back.easeOut' });
    this.time.delayedCall(1500, () => fadeOutThen(this, () => this.scene.start('Summary', end)));
  }
}
