import Phaser from 'phaser';
import { DEPTH, FONT, H, W } from '../config';
import { THIEF_KEYS } from '../assets';
import { SPECIAL_MONSTERS } from '../data/monsters';
import { fadeIn, fadeOutThen } from '../fx';
import type { CupcakeData } from '../objects/cupcake';
import { cupcakeImage } from '../objects/cupcakeArt';
import { MonsterView } from '../objects/MonsterView';
import { Shop } from '../objects/Shop';
import { T } from '../text';
import { makeButton } from '../ui/button';
import { drawPanel } from '../ui/panel';

/** "How to Play": four short steps, each with a picture. */
export class HowToScene extends Phaser.Scene {
  constructor() {
    super('HowTo');
  }

  create(): void {
    fadeIn(this);
    new Shop(this).update(0.3);
    this.add.rectangle(W / 2, H / 2, W, H, 0x0a0618, 0.7).setDepth(DEPTH.bubble);

    const panelW = 1020;
    const panelH = 580;
    const panel = this.add.container(W / 2, H / 2 - 20).setDepth(DEPTH.hud);
    const g = this.add.graphics();
    drawPanel(g, panelW, panelH);
    panel.add(g);
    panel.add(
      this.add
        .text(0, -panelH / 2 + 48, T.howToTitle, { fontFamily: FONT, fontSize: '46px', color: '#ffb4d9', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 7 })
        .setOrigin(0.5),
    );

    // a picture for each step
    const raw: CupcakeData = { dough: 'chocolate', bake: 'raw', tone: 0 };
    const baked: CupcakeData = { dough: 'vanilla', bake: 'ready', tone: 0.3 };
    const done: CupcakeData = { dough: 'strawberry', bake: 'ready', tone: 0.2, frosting: 'mint', topping: 'sprinkles' };
    const top = -panelH / 2 + 100;
    const rowH = 114;

    T.howToSteps.forEach((text, i) => {
      const y = top + i * rowH + rowH / 2;
      const row = this.add.graphics();
      row.fillStyle(0x000000, 0.18);
      row.fillRoundedRect(-panelW / 2 + 28, y - rowH / 2 + 6, panelW - 56, rowH - 12, 18);
      panel.add(row);

      // number badge
      const badge = this.add.graphics();
      badge.fillStyle(0xff8fc7, 1);
      badge.fillCircle(-panelW / 2 + 76, y, 26);
      panel.add(badge);
      panel.add(this.add.text(-panelW / 2 + 76, y - 1, String(i + 1), { fontFamily: FONT, fontSize: '30px', color: '#2b1d4f', fontStyle: 'bold' }).setOrigin(0.5));

      // picture
      const cup = (c: CupcakeData, cx: number, cy: number, s: number) => panel.add(cupcakeImage(this, c, cx, cy, s));
      const px = -panelW / 2 + 160;
      if (i === 0) {
        cup(raw, px, y + 6, 0.8);
        cup(baked, px + 64, y + 6, 0.8);
      } else if (i === 1) {
        cup(baked, px, y + 16, 0.8);
        cup(done, px + 64, y + 16, 0.8);
      } else if (i === 2) {
        cup(done, px + 32, y + 16, 0.8);
      } else {
        const vamp = new MonsterView(this, 0, 0, SPECIAL_MONSTERS.vampire);
        const thief = this.add.image(0, 0, THIEF_KEYS.stand).setOrigin(0.5, 0.6);
        const dragon = new MonsterView(this, 0, 0, SPECIAL_MONSTERS.dragon);
        panel.add([vamp.root, thief, dragon.root]);
        vamp.root.setPosition(px - 15, y - 16).setScale(0.4);
        thief.setPosition(px + 34, y + 5).setScale(0.149);
        dragon.root.setPosition(px + 80, y - 11).setScale(0.355);
      }

      panel.add(
        this.add
          .text(-panelW / 2 + 290, y, text, { fontFamily: FONT, fontSize: '23px', color: '#ffffff', fontStyle: 'bold', wordWrap: { width: panelW - 345 } })
          .setOrigin(0, 0.5),
      );
    });

    makeButton(this, W / 2, H / 2 + panelH / 2 + 10, 260, 66, T.back, () => fadeOutThen(this, () => this.scene.start('Menu')), {
      color: 'blue',
      fontSize: 30,
      depth: DEPTH.hud + 2,
    });
  }
}
