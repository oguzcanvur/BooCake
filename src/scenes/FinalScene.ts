import Phaser from 'phaser';
import { BG_PARTY } from '../assets';
import { sfx } from '../audio';
import { DEPTH, FONT, W } from '../config';
import { NIGHT_COUNT as DAY_COUNT } from '../data/gameConfig';
import { fadeIn, fadeOutThen } from '../fx';
import { nightStars } from '../systems/GameState';
import { progress, saveGame } from '../systems/save';
import { T } from '../text';
import { makeButton } from '../ui/button';
import { drawStar } from '../ui/icons';

/** Shown after the last night: the Halloween party picture with every monster of the town at the table. */
export class FinalScene extends Phaser.Scene {
  constructor() {
    super('Final');
  }

  create(): void {
    // the run is complete: the menu offers a new game instead of Continue (stars and decoration stay)
    progress.finished = true;
    saveGame();
    fadeIn(this, 600);
    sfx(this, 'win', 0.6);

    // the picture is 4:3: fill the width and cut mostly the ceiling, so the whole table stays in view
    this.add.image(0, -200, BG_PARTY).setOrigin(0).setScale(W / 1600);
    // it is already as colorful as it should be: no extra canvas boost here (see index.html)
    this.game.canvas.style.filter = 'none';
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => (this.game.canvas.style.filter = ''));

    this.bannerTitle(T.finalTitle);

    // a dark box behind the sentence and the stars, so they read well over the busy ceiling
    const box = this.add.graphics().setDepth(DEPTH.hud - 1);
    const message = this.add
      .text(W / 2, 40, T.finalText, { fontFamily: FONT, fontSize: '28px', color: '#ffffff', fontStyle: 'bold', stroke: '#2b1d4f', strokeThickness: 7 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);

    const boxW = message.width + 56;
    box.fillStyle(0x2b1d4f, 0.82).fillRoundedRect(W / 2 - boxW / 2, 12, boxW, 104, 24);
    box.lineStyle(3, 0xffd166, 0.9).strokeRoundedRect(W / 2 - boxW / 2, 12, boxW, 104, 24);

    // one star per completed night, the gold ones filled in from the left
    let total = 0;
    let completed = 0;
    for (let d = 0; d < DAY_COUNT; d++) {
      total += nightStars(d);
      if (nightStars(d) > 0) completed++;
    }
    const starX = (d: number): number => W / 2 - 32 + (d - (DAY_COUNT - 1) / 2) * 48;
    for (let d = 0; d < DAY_COUNT; d++) {
      const s = this.add.graphics().setPosition(starX(d), 86).setDepth(DEPTH.hud);
      drawStar(s, 0, 0, 17, d < completed, 3);
      s.setAlpha(0);
      this.tweens.add({ targets: s, alpha: 1, scale: { from: 1.8, to: 1 }, delay: 500 + d * 180, duration: 350, ease: 'Back.easeOut' });
    }
    this.add
      .text(starX(DAY_COUNT - 1) + 60, 86,`${total}/${DAY_COUNT * 3}`, { fontFamily: FONT, fontSize: '22px', color: '#ffd166', fontStyle: 'bold', stroke: '#2b1d4f', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);

    this.confetti();

    // the buttons sit on the empty floor in the two corners, clear of the table
    makeButton(this, 160, 674, 260, 58, T.league, () => {
      fadeOutThen(this, () => this.scene.start('Night', { mode: 'league' }));
    }, { color: 'green', fontSize: 26, depth: DEPTH.hud + 2 });
    makeButton(this, W - 160, 674, 260, 58, T.menu, () => fadeOutThen(this, () => this.scene.start('Menu')), {
      color: 'blue',
      fontSize: 26,
      depth: DEPTH.hud + 2,
    });
  }

  /** The title bent along the blank banner painted in the picture, letter by letter. */
  private bannerTitle(title: string): void {
    // the middle line of the banner (a curve that sags in the middle), in screen coordinates
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(379, 198), new Phaser.Math.Vector2(480, 238), new Phaser.Math.Vector2(580, 193));
    const style = { fontFamily: FONT, fontSize: '25px', color: '#5a2a4a', fontStyle: 'bold' };
    const letters = [...title].map((ch) => this.add.text(0, 0, ch, style).setOrigin(0.5).setDepth(DEPTH.hud));
    const width = letters.reduce((sum, l) => sum + l.width, 0);
    let along = (curve.getLength() - width) / 2;
    for (const letter of letters) {
      const u = (along + letter.width / 2) / curve.getLength();
      const at = curve.getPointAt(u);
      const dir = curve.getTangentAt(u);
      letter.setPosition(at.x, at.y).setRotation(Math.atan2(dir.y, dir.x)).setAlpha(0);
      this.tweens.add({ targets: letter, alpha: 1, delay: 300, duration: 400 });
      along += letter.width;
    }
  }

  private confetti(): void {
    this.add
      .particles(0, -20, 'fx_star_01', {
        x: { min: 0, max: W },
        speedY: { min: 90, max: 220 },
        speedX: { min: -50, max: 50 },
        lifespan: 4200,
        frequency: 90,
        quantity: 1,
        scale: { start: 0.22, end: 0.07 },
        alpha: { start: 1, end: 0.2 },
        rotate: { min: 0, max: 360 },
        tint: [0xffe066, 0xff8fc7, 0x8fffd0, 0xb98cff],
        blendMode: 'ADD',
      })
      .setDepth(DEPTH.bubble + 1);
  }
}
