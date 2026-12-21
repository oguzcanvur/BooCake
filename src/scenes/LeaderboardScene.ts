import Phaser from 'phaser';
import { DEPTH, FONT, H, W } from '../config';
import { fadeIn, fadeOutThen } from '../fx';
import { playerName, renamePlayer, topScores, type BoardRow } from '../net/leaderboard';
import { Shop } from '../objects/Shop';
import { leagueSeed } from '../systems/league';
import { T } from '../text';
import { makeButton } from '../ui/button';
import { askName } from '../ui/nameInput';
import { drawPanel } from '../ui/panel';

type Tab = 'today' | 'all';

const PANEL = { w: 760, h: 640 };
/** 12 rows (top 10, "...", my row) have to end above the name line. */
const ROW_H = 31;

/**
 * Midnight League leaderboard (online): today's challenge or all time, top 10, my own row highlighted (and
 * shown under the list when I am further down). "Change name" renames all my rows.
 */
export class LeaderboardScene extends Phaser.Scene {
  private tab: Tab = 'today';
  private list!: Phaser.GameObjects.Container;
  private status!: Phaser.GameObjects.Text;
  private nameText!: Phaser.GameObjects.Text;
  private tabButtons: { destroy: () => void }[] = [];
  /** Answers of an older request are ignored (switching tabs quickly). */
  private request = 0;

  constructor() {
    super('Leaderboard');
  }

  init(data: { tab?: Tab }): void {
    this.tab = data.tab ?? 'today';
    this.tabButtons = [];
  }

  create(): void {
    fadeIn(this);
    new Shop(this).update(0.3);
    this.add.rectangle(W / 2, H / 2, W, H, 0x0a0618, 0.6).setDepth(DEPTH.bubble);
    const cy = H / 2 - 4;
    const g = this.add.graphics().setDepth(DEPTH.hud).setPosition(W / 2, cy);
    drawPanel(g, PANEL.w, PANEL.h);
    const top = cy - PANEL.h / 2;
    this.add
      .text(W / 2, top + 44, T.leaderboardTitle, { fontFamily: FONT, fontSize: '40px', color: '#ffb4d9', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 7 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 1);

    this.list = this.add.container(W / 2, top + 150).setDepth(DEPTH.hud + 1);
    this.status = this.add
      .text(W / 2, cy, '', { fontFamily: FONT, fontSize: '24px', color: '#ffe08a', fontStyle: 'bold', align: 'center', wordWrap: { width: 600 } })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 2);
    this.nameText = this.add
      .text(W / 2, top + PANEL.h - 100, '', { fontFamily: FONT, fontSize: '19px', color: '#c9bdf0', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 1);

    const bottom = top + PANEL.h - 48;
    makeButton(this, W / 2 - 150, bottom, 260, 56, T.changeName, () => void this.changeName(), { color: 'blue', fontSize: 22, depth: DEPTH.hud + 2 });
    makeButton(this, W / 2 + 150, bottom, 260, 56, T.back, () => fadeOutThen(this, () => this.scene.start('Menu')), { color: 'grey', fontSize: 22, depth: DEPTH.hud + 2 });

    this.drawTabs(top + 96);
    this.showName();
    void this.loadRows();
  }

  private drawTabs(y: number): void {
    this.tabButtons.forEach((b) => b.destroy());
    this.tabButtons = (
      [
        ['today', T.boardToday],
        ['all', T.boardAllTime],
      ] as [Tab, string][]
    ).map(([id, label], i) =>
      makeButton(
        this,
        W / 2 + (i === 0 ? -130 : 130),
        y,
        240,
        48,
        label,
        () => {
          if (this.tab === id) return;
          this.tab = id;
          this.drawTabs(y);
          void this.loadRows();
        },
        { color: this.tab === id ? 'yellow' : 'grey', fontSize: 22, depth: DEPTH.hud + 2 },
      ),
    );
  }

  private showName(): void {
    const name = playerName();
    this.nameText.setText(name ? T.boardYouAre(name) : T.boardNoNameYet);
  }

  private async loadRows(): Promise<void> {
    const id = ++this.request;
    this.list.removeAll(true);
    this.status.setText(T.boardLoading);
    try {
      const rows = await topScores(this.tab === 'today' ? leagueSeed() : null, 10);
      if (id !== this.request || !this.scene.isActive()) return;
      this.status.setText(rows.length === 0 ? T.boardEmpty : '');
      this.drawRows(rows);
    } catch {
      if (id !== this.request || !this.scene.isActive()) return;
      this.status.setText(T.boardOffline);
    }
  }

  private drawRows(rows: BoardRow[]): void {
    const top = rows.filter((r) => r.rank <= 10);
    const meBelow = rows.find((r) => r.is_me && r.rank > 10);
    const shown = meBelow ? [...top.slice(0, 10), null, meBelow] : top.slice(0, 10);
    const w = PANEL.w - 120;
    shown.forEach((r, i) => {
      const y = i * ROW_H;
      if (!r) {
        this.list.add(this.add.text(0, y, '...', { fontFamily: FONT, fontSize: '20px', color: '#c9bdf0', fontStyle: 'bold' }).setOrigin(0.5));
        return;
      }
      const bg = this.add.graphics();
      bg.fillStyle(r.is_me ? 0xffe08a : 0x000000, r.is_me ? 0.28 : i % 2 ? 0.1 : 0.18);
      bg.fillRoundedRect(-w / 2, y - ROW_H / 2 + 2, w, ROW_H - 4, 10);
      this.list.add(bg);
      const color = r.is_me ? '#ffe08a' : r.rank <= 3 ? '#ffd6ec' : '#ffffff';
      const style = { fontFamily: FONT, fontSize: '20px', color, fontStyle: 'bold' };
      const medal = r.rank === 1 ? '1st' : r.rank === 2 ? '2nd' : r.rank === 3 ? '3rd' : `${r.rank}.`;
      this.list.add(this.add.text(-w / 2 + 20, y, medal, style).setOrigin(0, 0.5));
      this.list.add(this.add.text(-w / 2 + 100, y, r.name, style).setOrigin(0, 0.5));
      this.list.add(this.add.text(w / 2 - 20, y, r.score.toLocaleString('en-US'), style).setOrigin(1, 0.5));
    });
  }

  private async changeName(): Promise<void> {
    const name = await askName(playerName());
    if (!name || !this.scene.isActive()) return;
    try {
      await renamePlayer(name);
    } catch {
      // saved here anyway; the leaderboard picks it up with the next race
    }
    this.showName();
    void this.loadRows();
  }
}
