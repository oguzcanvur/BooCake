import Phaser from 'phaser';
import { sfx } from '../audio';
import { DEPTH, FONT, H, W } from '../config';
import { setupCamera } from '../fx';
import { leaveRoom, room } from '../net/coop';
import { T } from '../text';
import { makeButton } from '../ui/button';
import { drawPanel } from '../ui/panel';

interface PauseData {
  /** Co-op night: both devices pause together; "Leave game" instead of restart / menu. */
  coop?: boolean;
  /** Co-op: paused because the partner left or lost the connection. */
  waiting?: boolean;
}

/**
 * Pause menu, opened on top of the Night scene (which is paused underneath, so customers' patience,
 * the ovens, timers and animations all stand still). Resume, restart the day, or go back to the menu.
 * In a co-op night the partner's game pauses too; Resume continues both. If the partner left, it waits for them.
 */
export class PauseScene extends Phaser.Scene {
  private coop = false;
  private waiting = false;

  constructor() {
    super('Pause');
  }

  init(data: PauseData): void {
    this.coop = !!data.coop;
    this.waiting = !!data.waiting;
  }

  create(): void {
    setupCamera(this);
    this.add.rectangle(W / 2, H / 2, W, H, 0x0a0618, 0.6).setInteractive();

    const panelW = 460;
    const panelH = 400;
    const cy = H / 2;
    const g = this.add.graphics().setPosition(W / 2, cy);
    drawPanel(g, panelW, panelH);
    const title = this.add
      .text(W / 2, cy - panelH / 2 + 48, T.paused, { fontFamily: FONT, fontSize: '46px', color: '#ffb4d9', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 7 })
      .setOrigin(0.5);

    const d = DEPTH.hud;
    if (this.coop) {
      const note = this.add
        .text(W / 2, cy - 40, T.coopWaiting, { fontFamily: FONT, fontSize: '26px', color: '#ffe08a', fontStyle: 'bold', align: 'center', wordWrap: { width: 400 } })
        .setOrigin(0.5);
      const resume = makeButton(this, W / 2, cy - 40, 300, 66, T.resume, () => this.resume(), { color: 'green', fontSize: 28, depth: d });
      const setWaiting = (w: boolean) => {
        this.waiting = w;
        note.setVisible(w);
        title.setText(w ? T.coopPartnerLeft : T.paused).setFontSize(w ? 30 : 46);
        resume.setPosition(W / 2, w ? -500 : cy - 40);
      };
      setWaiting(this.waiting);
      this.events.on('coop-waiting', setWaiting);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off('coop-waiting', setWaiting));
      makeButton(this, W / 2, cy + 90, 300, 62, T.coopLeave, () => this.leave((night) => night.scene.start('Menu'), true), { color: 'grey', fontSize: 24, depth: d });
    } else {
      makeButton(this, W / 2, cy - 40, 300, 66, T.resume, () => this.resume(), { color: 'green', fontSize: 28, depth: d });
      makeButton(this, W / 2, cy + 44, 300, 62, T.restartDay, () => this.leave((night) => night.scene.restart(night.sys.settings.data)), { color: 'yellow', fontSize: 24, depth: d });
      makeButton(this, W / 2, cy + 122, 300, 62, T.mainMenu, () => this.leave((night) => night.scene.start('Menu')), { color: 'grey', fontSize: 24, depth: d });
    }

    // P or Esc also resumes
    this.input.keyboard?.on('keydown-P', () => this.resume());
    this.input.keyboard?.on('keydown-ESC', () => this.resume());
  }

  private resume(): void {
    if (this.waiting) return;
    sfx(this, 'ui_click', 0.4);
    // co-op: the partner continues too
    if (this.coop) room?.send('resume');
    this.scene.resume('Night');
    this.scene.stop();
  }

  /** Close the pause menu and do something with the (still paused) Night scene. */
  private leave(then: (night: Phaser.Scene) => void, coop = false): void {
    if (coop) leaveRoom();
    const night = this.scene.get('Night');
    this.scene.stop();
    night.scene.resume();
    then(night);
  }
}
