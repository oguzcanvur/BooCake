// ALL gameplay numbers live here (times, prices, goals, the night table, the league), so the game is easy to balance.
// Change a value, save, and play: nothing else needs to be touched.

export type SpecialId = 'vampire' | 'ghost' | 'thief' | 'dragon';

/** An ingredient id (dough, frosting or topping) from data/recipes.ts. */
export type IngredientId = string;

/** A special monster at a planned moment of the night (seconds after the start). Always the same, so it can be learned. */
export interface SpecialVisit {
  id: SpecialId;
  at: number;
}

/**
 * Customer waves inside one night: the gap between customers (seconds) in the calm start, the steady middle and
 * the short rush at the end. `WAVE_SPLIT` says where each part begins.
 */
export type Waves = [calm: number, middle: number, rush: number];

export interface NightConfig {
  /** Name shown on the map, the intro card and the summary. */
  name: string;
  /** Length of this night in seconds. */
  length: number;
  /** Money to earn during this night (not the running total). */
  goal: number;
  /** Seconds a customer waits before leaving. */
  patience: number;
  /** Most customers at the counter at the same time (there are 3 seats). */
  seats: number;
  /** Seconds between customers in the calm start, the middle and the rush. */
  waves: Waves;
  /** Special monsters and the exact moment each one arrives (nothing random). */
  specials: SpecialVisit[];
  /** Extra ingredients that join the table on this night (and stay for the next nights). */
  newIngredients: IngredientId[];
}

/** Where the middle part and the rush begin, as a share of the night's length. */
export const WAVE_SPLIT = { middle: 0.3, rush: 0.8 };

/**
 * The 7 campaign nights. The ghost joins on night 2, the vampire on night 3 and the thief on night 4; each one
 * then comes on every later night. Night 7 is the busiest one and ends with the Halloween party.
 * (The thief comes at `at` at the earliest: he waits for a ready cupcake.)
 */
const NIGHTS: NightConfig[] = [
  // 1: only the basic cupcake loop, two seats, a customer about every 20 s
  {
    name: 'Opening Rehearsal',
    length: 60,
    goal: 15,
    patience: 80,
    seats: 2,
    waves: [21, 20, 19],
    specials: [],
    newIngredients: [],
  },
  // 2: the ghost (harmless and funny) and the first new flavors
  {
    name: 'Ghost Shift',
    length: 100,
    goal: 25,
    patience: 74,
    seats: 2,
    waves: [17, 14, 12],
    specials: [
      { id: 'ghost', at: 30 },
      { id: 'ghost', at: 70 },
    ],
    newIngredients: ['redvelvet', 'cream', 'choco', 'cherry', 'bat'],
  },
  // 3: the vampire (garlic can be bought before this night), third seat; all flavors are open from here
  {
    name: 'Blood Moon',
    length: 105,
    goal: 30,
    patience: 68,
    seats: 3,
    waves: [15, 12, 10],
    specials: [
      { id: 'ghost', at: 22 },
      { id: 'vampire', at: 45 },
      { id: 'ghost', at: 72 },
      { id: 'vampire', at: 88 },
    ],
    newIngredients: ['lemon', 'matcha', 'caramel', 'ghost'],
  },
  // 4: the thief (the guard can be bought before this night)
  {
    name: 'Sticky Fingers',
    length: 105,
    goal: 36,
    patience: 64,
    seats: 3,
    waves: [13, 10, 8],
    specials: [
      { id: 'ghost', at: 20 },
      { id: 'vampire', at: 40 },
      { id: 'thief', at: 50 },
      { id: 'ghost', at: 66 },
      { id: 'thief', at: 82 },
      { id: 'vampire', at: 90 },
    ],
    newIngredients: [],
  },
  // 5: all three, a faster crowd
  {
    name: 'Midnight Rush',
    length: 110,
    goal: 42,
    patience: 60,
    seats: 3,
    waves: [12, 9, 7],
    specials: [
      { id: 'ghost', at: 18 },
      { id: 'vampire', at: 36 },
      { id: 'thief', at: 52 },
      { id: 'ghost', at: 70 },
      { id: 'thief', at: 85 },
      { id: 'vampire', at: 96 },
    ],
    newIngredients: [],
  },
  // 6: the dragon joins the three
  {
    name: 'Full Moon',
    length: 115,
    goal: 48,
    patience: 58,
    seats: 3,
    waves: [11, 8, 6],
    specials: [
      { id: 'ghost', at: 16 },
      { id: 'dragon', at: 24 },
      { id: 'vampire', at: 32 },
      { id: 'thief', at: 48 },
      { id: 'ghost', at: 66 },
      { id: 'dragon', at: 74 },
      { id: 'vampire', at: 82 },
      { id: 'thief', at: 95 },
    ],
    newIngredients: [],
  },
  // 7: the night of the Halloween party
  {
    name: 'Halloween Party',
    length: 120,
    goal: 58,
    patience: 56,
    seats: 3,
    waves: [10, 7, 5],
    specials: [
      { id: 'ghost', at: 14 },
      { id: 'dragon', at: 21 },
      { id: 'vampire', at: 28 },
      { id: 'thief', at: 40 },
      { id: 'ghost', at: 55 },
      { id: 'dragon', at: 62 },
      { id: 'vampire', at: 68 },
      { id: 'thief', at: 80 },
      { id: 'thief', at: 88 },
      { id: 'ghost', at: 94 },
      { id: 'dragon', at: 100 },
      { id: 'vampire', at: 106 },
    ],
    newIngredients: [],
  },
];

export const CONFIG = {
  /** Price of a correct cupcake, plus a tip that depends on the customer's mood when served. */
  price: 5,
  tips: { happy: 5, uneasy: 2, angry: 0 },
  /** Patience above this fraction = happy; above the second = uneasy; below = angry. */
  // customers stay happy for the first half of their patience and only get angry in the last fifth
  mood: { happyAbove: 0.5, uneasyAbove: 0.2 },

  /** A wrong cupcake is thrown away and the customer loses this fraction of their full patience. */
  wrongOrderPatiencePenalty: 0.2,

  /** Oven: seconds until cooked, and until burnt. (Cooked between cookSec and burnSec.) */
  oven: { slots: 1, cookSec: 4.25, burnSec: 10 },
  /**
   * The golden "perfect" moment on the oven bar (seconds after the dough went in; it starts when the cake is cooked,
   * and the white line on the bar is drawn in its middle): a cake taken out inside it
   * says "Perfect!" and pays this much extra when it is served.
   */
  perfectBake: { from: 4.25, to: 5.75, bonus: 2 },
  /** Plates the player starts with (more can be bought in the shop, see MAX_EXTRA_PLATES). */
  plates: { slots: 2 },
  /** How many finished cupcakes the ready tray holds. */
  traySlots: 2,

  /** Vampire bite: the player cannot click for this long. */
  biteSec: 3,
  /** The dragon at the counter breathes fire and burns one cupcake, once per visit, no sooner than `firstSec` after it arrives. */
  dragonFire: { firstSec: 4 },
  /** Money left behind by a thief caught by the security guard. */
  guardBonus: 5,
  /** The thief steals at most this many cupcakes from the ready tray. */
  thiefSteals: 1,
  /** With no ready cupcake, the thief takes a piping bag instead; at most this many bags per night. */
  thiefBags: 1,
  /** Share of regular customers (from night 2 on, and in the league) who say "Surprise me, I trust you!". */
  surpriseChance: 0.15,
  /** Seconds of warning (a banner) before a planned special monster arrives. */
  specialWarningSec: 5,
  /** Ghosts are patient: their patience drains at this speed (and a ghost that gives up is not counted as lost). */
  ghostPatienceFactor: 0.7,
  /** +/- seconds of randomness on the customer gap (small, so the waves stay smooth). */
  intervalJitter: 1,
  /** Seconds between the start of a night and the first customer. */
  firstCustomerSec: 1.5,

  /** Stars: share of the goal needed for 1, 2 and 3 stars. The night always runs to the end. */
  stars: [1.0, 1.3, 1.6],

  /**
   * Shop prices (permanent upgrades). Playing exactly the goals gives $15 + $25 = $40 before night 3
   * (garlic $30 fits) and $70 before night 4
   * (garlic + guard = $70 fits if nothing was bought before; both work for one night only).
   */
  shop: { garlic: 30, guard: 40, oven: 50, plate: 30, turbo: 55 },
  /** Turbo Oven upgrade: every oven bakes this many times faster (cook, perfect moment and burn all come sooner). */
  turboOven: { speed: 1.4 },

  /** Nights open one after another (the next one opens when the previous goal is reached). */
  nights: NIGHTS,
  /**
   * While the game is being tested: every night on the map can be played without finishing the ones before it
   * (money and records still work as usual). Set to false before handing the game in.
   */
  unlockAllNights: false,

  /**
   * Midnight League: a replayable 2-minute race. Everyone gets the same equipment, and the same seed gives the
   * same customers, orders and special monster times, so scores can be compared.
   */
  league: {
    name: 'Midnight League',
    length: 120,
    patience: 56,
    seats: 3,
    waves: [11, 8, 6] as Waves,
    /** With nobody at the counter the next customer comes within this many seconds. */
    emptyCounterSec: 1.5,
    /** The same kitchen for everyone, whatever was bought in the campaign. */
    gear: { ovens: 2, plates: 4, garlic: false, guard: false, turbo: false },
    /** Every flavor is on the table (6 doughs x 6 frostings x 6 toppings = 216 recipes). */
    ingredients: ['redvelvet', 'lemon', 'matcha', 'cream', 'choco', 'caramel', 'cherry', 'bat', 'ghost'] as IngredientId[],
    /** Planned special monsters: each one comes once inside its window (seconds); the seed picks the moment. */
    specials: [
      { id: 'ghost', from: 10, to: 16 },
      { id: 'dragon', from: 22, to: 30 },
      { id: 'vampire', from: 38, to: 46 },
      { id: 'thief', from: 54, to: 62 },
      { id: 'ghost', from: 70, to: 76 },
      { id: 'dragon', from: 82, to: 90 },
      { id: 'vampire', from: 96, to: 104 },
    ] as { id: SpecialId; from: number; to: number }[],
    /** "Par" money for the stars on the bar (no wallet money is earned in the league). */
    par: 60,
    /** Score = money x perDollar + happy serves x happyServe + best streak x streak - lost x lost - burnt x burnt. */
    score: { perDollar: 100, happyServe: 150, streak: 100, lost: 300, burnt: 100 },
  },

  /**
   * "Two Bakers": the 2-player co-op story on two devices (docs/multiplayer-plan.md). The same 7 nights as the
   * campaign (same flavors and monsters at the same moments), tuned for two pairs of hands: more customers and
   * bigger goals. Everyone gets the same kitchen; campaign upgrades do not count here.
   */
  coop: {
    name: 'Two Bakers',
    gear: { ovens: 2, plates: 4, garlic: false, guard: false, turbo: false },
    nights: NIGHTS.map((n) => ({
      ...n,
      // two players: goals x1.7 (rounded to $5), customers about a third more often, always 3 seats
      goal: Math.round((n.goal * 1.7) / 5) * 5,
      seats: 3,
      waves: n.waves.map((w) => Math.max(6, Math.round(w * 0.68))) as Waves,
    })) as NightConfig[],
    /** How often the host sends the whole shop state to the partner (on top of one right after every action). */
    snapshotMs: 100,
  },
};

export const NIGHT_COUNT = CONFIG.nights.length;
