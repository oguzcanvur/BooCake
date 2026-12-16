import Phaser from 'phaser';
import { THIEF_KEYS } from '../assets';
import { sfx } from '../audio';
import { DEPTH, FONT, LAYOUT, W } from '../config';
import { NIGHT_COUNT as DAY_COUNT } from '../data/gameConfig';
import { NORMAL_MONSTERS, SPECIAL_MONSTERS } from '../data/monsters';
import { fadeIn, fadeOutThen } from '../fx';
import { MonsterView } from '../objects/MonsterView';
import { Shop } from '../objects/Shop';
import { nightStars } from '../systems/GameState';
import { progress, saveGame } from '../systems/save';
import { T } from '../text';
import { makeButton } from '../ui/button';
import { drawStar } from '../ui/icons';

/** Shown after the last night: the Halloween party, with every monster of the town behind the counter. */
export class FinalScene extends Phaser.Scene {
  constructor() {
    super('Final');
  }

  create(): void {
    // the run is complete: the menu offers a new game instead of Continue (stars and decoration stay)
    progress.finished = true;
    saveGame();
    fadeIn(this, 600);
    new Shop(this).update(0.12);
    sfx(this, 'win', 0.6);
    this.guests();

    const title = this.add
      .text(W / 2, 76, T.finalTitle, { fontFamily: FONT, fontSize: '72px', color: '#ffd166', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 12 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);
    this.tweens.add({ targets: title, scale: { from: 0.7, to: 1 }, duration: 600, ease: 'Back.easeOut' });
    this.add
      .text(W / 2, 142, T.finalText, { fontFamily: FONT, fontSize: '26px', color: '#ffffff', fontStyle: 'bold', stroke: '#2b1d4f', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);

    // stars earned over all nights: gold if the night was completed
    let total = 0;
    for (let d = 0; d < DAY_COUNT; d++) {
      total += nightStars(d);
      const s = this.add.graphics().setPosition(W / 2 + (d - (DAY_COUNT - 1) / 2) * 62, 192).setDepth(DEPTH.hud);
      drawStar(s, 0, 0, 20, nightStars(d) > 0, 3);
      s.setAlpha(0);
      this.tweens.add({ targets: s, alpha: 1, scale: { from: 1.8, to: 1 }, delay: 500 + d * 180, duration: 350, ease: 'Back.easeOut' });
    }
    this.add
      .text(W / 2, 228, `${total}/${DAY_COUNT * 3}`, { fontFamily: FONT, fontSize: '22px', color: '#ffd166', fontStyle: 'bold', stroke: '#2b1d4f', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);

    this.confetti();

    makeButton(this, W / 2 - 170, 590, 300, 66, T.league, () => {
      fadeOutThen(this, () => this.scene.start('Night', { mode: 'league' }));
    }, { color: 'green', fontSize: 30, depth: DEPTH.hud + 2 });
    makeButton(this, W / 2 + 170, 590, 300, 66, T.menu, () => fadeOutThen(this, () => this.scene.start('Menu')), {
      color: 'blue',
      fontSize: 30,
      depth: DEPTH.hud + 2,
    });
  }

  /** Every monster of the town in one row, taking turns to hop. */
  private guests(): void {
    const wolf = NORMAL_MONSTERS[0];
    // one of each picture character, then the thief (his own picture)
    const sprites = ['wolf', 'witch', 'ghost', 'vampire', 'mummy', 'zombie'] as const;
    const hop: (() => void)[] = [];
    sprites.forEach((sprite, i) => {
      const def = sprite === 'ghost' || sprite === 'vampire' ? SPECIAL_MONSTERS[sprite] : { ...wolf, sprite };
      const view = new MonsterView(this, 110 + i * 176, LAYOUT.customerY, def, { counter: true, scale: LAYOUT.customerScale * 0.9 });
      view.root.setDepth(DEPTH.monster);
      view.enter();
      hop.push(() => view.hop(20, 160));
    });
    const thief = this.add
      .image(110 + sprites.length * 176, LAYOUT.counterTop + 60, THIEF_KEYS.stand)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.monster);
    thief.setScale(250 / thief.height);
    hop.push(() => this.tweens.add({ targets: thief, y: thief.y - 20, duration: 160, yoyo: true, ease: 'Quad.easeOut' }));
    let next = 0;
    this.time.addEvent({ delay: 420, startAt: 0, loop: true, callback: () => hop[next++ % hop.length]() });
  }

  private confetti(): void {
    this.add
      .particles(0, -20, 'fx_star_01', {
        x: { min: 0, max: W },
        speedY: { min: 90, max: 220 },
        speedX: { min: -50, max: 50 },
        lifespan: 4200,
        frequency: 45,
        quantity: 1,
        scale: { start: 0.26, end: 0.08 },
        alpha: { start: 1, end: 0.2 },
        rotate: { min: 0, max: 360 },
        tint: [0xffe066, 0xff8fc7, 0x8fffd0, 0xb98cff],
        blendMode: 'ADD',
      })
      .setDepth(DEPTH.bubble + 1);
  }
}
