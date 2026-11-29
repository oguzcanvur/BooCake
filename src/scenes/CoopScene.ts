import Phaser from 'phaser';
import { sfx } from '../audio';
import { DEPTH, FONT, H, W } from '../config';
import { CONFIG, NIGHT_COUNT } from '../data/gameConfig';
import { fadeIn, fadeOutThen } from '../fx';
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  CoopRoom,
  bindRoom,
  codeFromUrl,
  inviteLink,
  leaveRoom,
  otherRole,
  randomCode,
  room,
  session,
  setRoom,
  type Role,
} from '../net/coop';
import { Shop } from '../objects/Shop';
import { coopProgress } from '../systems/save';
import { T } from '../text';
import { makeButton } from '../ui/button';
import { drawPanel } from '../ui/panel';

type Screen = 'choose' | 'host' | 'keypad' | 'join';

interface CoopData {
  /** Join this room right away (opened from an invite link, or typed on the keypad). */
  join?: string;
  /** Come back to the host's lobby with the room still open (after "Leave" is not pressed). */
  screen?: Screen;
}

/** The start message: which night, the shared seed, and the host's job (the guest gets the other one). */
export interface CoopStart {
  night: number;
  seed: number;
  hostRole: Role;
  late?: boolean;
}

/**
 * "Two Bakers" lobby: host a room (code + invite link) or join one (link or on-screen keypad). The host picks the
 * night and the jobs and starts; both devices then open the same night (the host runs it, the guest mirrors it).
 */
export class CoopScene extends Phaser.Scene {
  private screenName: Screen = 'choose';
  private parts: { destroy: () => void }[] = [];
  private status!: Phaser.GameObjects.Text;
  private code = '';

  constructor() {
    super('Coop');
  }

  init(data: CoopData): void {
    this.screenName = data.join ? 'join' : (data.screen ?? 'choose');
    this.code = data.join ?? '';
    this.parts = [];
  }

  create(): void {
    fadeIn(this);
    new Shop(this).update(0.3);
    this.add.rectangle(W / 2, H / 2, W, H, 0x0a0618, 0.6).setDepth(DEPTH.bubble);
    const g = this.add.graphics().setDepth(DEPTH.hud).setPosition(W / 2, H / 2 - 10);
    drawPanel(g, 900, 600);
    this.add
      .text(W / 2, H / 2 - 260, T.coopTitle, { fontFamily: FONT, fontSize: '52px', color: '#ffb4d9', fontStyle: 'bold', stroke: '#140d24', strokeThickness: 8 })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 1);
    this.status = this.add
      .text(W / 2, H / 2 + 175, '', { fontFamily: FONT, fontSize: '22px', color: '#ffe08a', fontStyle: 'bold', align: 'center', wordWrap: { width: 800 } })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 1);
    this.show(this.screenName);
  }

  // ---------------------------------------------------------------- screens

  private clear(): void {
    this.parts.forEach((p) => p.destroy());
    this.parts = [];
    this.status.setText('');
  }

  private text(x: number, y: number, s: string, size: number, color = '#ffffff', wrap = 800): Phaser.GameObjects.Text {
    const t = this.add
      .text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold', align: 'center', wordWrap: { width: wrap } })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 1);
    this.parts.push(t);
    return t;
  }

  private button(x: number, y: number, w: number, h: number, label: string, onClick: () => void, color: 'green' | 'blue' | 'red' | 'yellow' | 'grey' = 'blue', size = 28): void {
    this.parts.push(makeButton(this, x, y, w, h, label, onClick, { color, fontSize: size, depth: DEPTH.hud + 2 }));
  }

  private show(screen: Screen): void {
    this.clear();
    this.screenName = screen;
    if (screen === 'choose') this.chooseScreen();
    else if (screen === 'host') void this.hostScreen();
    else if (screen === 'keypad') this.keypadScreen();
    else void this.joinScreen();
  }

  private back(): void {
    leaveRoom();
    fadeOutThen(this, () => this.scene.start('Menu'));
  }

  private chooseScreen(): void {
    this.text(W / 2, H / 2 - 175, T.coopIntro, 26, '#efe4ff');
    this.button(W / 2, H / 2 - 60, 420, 84, T.coopHost, () => this.show('host'), 'green', 34);
    this.button(W / 2, H / 2 + 50, 420, 84, T.coopJoin, () => this.show('keypad'), 'blue', 34);
    this.button(W / 2, H / 2 + 230, 220, 60, T.back, () => this.back(), 'grey', 26);
  }

  // ---------------------------------------------------------------- host

  private async hostScreen(): Promise<void> {
    // a room that is still open (coming back from a night) is kept; otherwise a new one
    let r = room && room.isHost && room.status === 'open' ? room : null;
    if (!r) {
      r = new CoopRoom(randomCode(), true);
      setRoom(r);
      this.status.setText(T.coopConnecting);
      try {
        await r.connect();
      } catch {
        this.status.setText(T.coopNoConnection);
        leaveRoom();
        this.button(W / 2, H / 2 + 230, 220, 60, T.back, () => this.show('choose'), 'grey', 26);
        return;
      }
      if (!this.scene.isActive()) return;
    }
    const host = r;

    this.text(W / 2, H / 2 - 190, T.coopShareCode, 24, '#efe4ff');
    this.text(W / 2, H / 2 - 128, host.code.split('').join(' '), 72, '#ffe08a');
    this.text(W / 2, H / 2 - 62, T.coopShareHow, 20, '#c9bdf0');
    const link = inviteLink(host.code);
    this.text(W / 2, H / 2 - 30, link, 19, '#ffffff', 840);
    this.button(W / 2, H / 2 + 22, 230, 54, T.coopCopyLink, () => {
      void navigator.clipboard?.writeText(link).then(
        () => this.flash(T.coopCopied),
        () => undefined,
      );
    }, 'yellow', 24);

    // night and job: the host picks; the guest sees it (and gets the other job)
    const maxNight = CONFIG.unlockAllNights ? NIGHT_COUNT - 1 : coopProgress.unlocked;
    session.night = Math.min(session.night, maxNight);
    const settings = this.text(W / 2, H / 2 + 92, '', 24, '#ffffff');
    const sendLobby = () => host.send('lobby', { night: session.night, hostRole: session.hostRole });
    const refresh = () => {
      const night = CONFIG.coop.nights[session.night];
      settings.setText(T.coopHostSettings(session.night + 1, night.name, T.coopRoleName(session.hostRole)));
      sendLobby();
    };
    this.button(W / 2 - 360, H / 2 + 92, 64, 54, '<', () => {
      session.night = (session.night + maxNight) % (maxNight + 1);
      refresh();
    }, 'grey', 28);
    this.button(W / 2 + 360, H / 2 + 92, 64, 54, '>', () => {
      session.night = (session.night + 1) % (maxNight + 1);
      refresh();
    }, 'grey', 28);
    refresh();

    const partner = () => this.status.setText(host.partnerHere ? T.coopFriendHere : T.coopWaitFriend);
    partner();
    bindRoom(this, host, { hello: () => sendLobby() }, () => {
      partner();
      sendLobby();
    });

    this.button(W / 2 - 250, H / 2 + 240, 220, 60, T.back, () => this.back(), 'grey', 24);
    this.button(W / 2, H / 2 + 240, 220, 60, T.coopSwap, () => {
      session.hostRole = otherRole(session.hostRole);
      refresh();
    }, 'blue', 24);
    this.button(W / 2 + 250, H / 2 + 240, 220, 60, T.coopStart, () => {
      if (!host.partnerHere) {
        this.flash(T.coopWaitFriend);
        return;
      }
      const start: CoopStart = { night: session.night, seed: Math.floor(Math.random() * 2 ** 31), hostRole: session.hostRole };
      host.send('start', start);
      fadeOutThen(this, () => this.scene.start('Night', { mode: 'coop', night: start.night, seed: start.seed, role: start.hostRole }));
    }, 'green', 28);
  }

  /** A short message in the status line that goes back to the partner state after a moment. */
  private flash(msg: string): void {
    const prev = this.status.text;
    this.status.setText(msg);
    this.time.delayedCall(1600, () => {
      if (this.status.active && this.status.text === msg) this.status.setText(prev);
    });
  }

  // ---------------------------------------------------------------- join

  private keypadScreen(): void {
    this.text(W / 2, H / 2 - 190, T.coopEnterCode, 28, '#efe4ff');
    const boxes = this.text(W / 2, H / 2 - 120, '', 64, '#ffe08a');
    let typed = '';
    const draw = () => boxes.setText(Array.from({ length: CODE_LENGTH }, (_, i) => typed[i] ?? '_').join(' '));
    draw();
    // the letters as buttons (the game is played with the mouse or a finger only)
    const cols = 11;
    const letters = CODE_ALPHABET.split('');
    letters.forEach((ch, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = W / 2 - ((cols - 1) * 66) / 2 + col * 66;
      const y = H / 2 - 30 + row * 64;
      this.button(x, y, 58, 54, ch, () => {
        if (typed.length < CODE_LENGTH) typed += ch;
        draw();
      }, 'grey', 26);
    });
    this.button(W / 2 - 250, H / 2 + 240, 220, 60, T.back, () => this.show('choose'), 'grey', 24);
    this.button(W / 2, H / 2 + 240, 220, 60, T.coopDelete, () => {
      typed = typed.slice(0, -1);
      draw();
    }, 'red', 24);
    this.button(W / 2 + 250, H / 2 + 240, 220, 60, T.coopJoinGo, () => {
      if (typed.length !== CODE_LENGTH) return;
      this.code = typed;
      this.show('join');
    }, 'green', 28);
  }

  private async joinScreen(): Promise<void> {
    const code = this.code || codeFromUrl() || '';
    this.text(W / 2, H / 2 - 150, code.split('').join(' '), 64, '#ffe08a');
    this.status.setText(T.coopConnecting);
    const backBtn = () => this.button(W / 2, H / 2 + 240, 220, 60, T.back, () => this.back(), 'grey', 24);

    let r = room && !room.isHost && room.code === code && room.status === 'open' ? room : null;
    if (!r) {
      r = new CoopRoom(code, false);
      setRoom(r);
      try {
        await r.connect();
      } catch {
        if (!this.scene.isActive()) return;
        this.status.setText(T.coopNoConnection);
        leaveRoom();
        backBtn();
        return;
      }
    }
    if (!this.scene.isActive()) return;
    const guest = r;
    const settings = this.text(W / 2, H / 2 - 40, '', 24, '#ffffff');

    bindRoom(
      this,
      guest,
      {
        lobby: (l: { night: number; hostRole: Role }) => {
          const night = CONFIG.coop.nights[l.night];
          if (night) settings.setText(T.coopHostSettings(l.night + 1, night.name, T.coopRoleName(otherRole(l.hostRole))));
        },
        start: (st: CoopStart) => {
          fadeOutThen(this, () => this.scene.start('Night', { mode: 'coop', night: st.night, seed: st.seed, role: otherRole(st.hostRole), late: !!st.late }));
        },
        bye: () => this.status.setText(T.coopPartnerLeft),
      },
      (here) => {
        if (here) {
          this.status.setText(T.coopJoined);
          guest.send('hello', { inNight: false });
        } else this.status.setText(T.coopPartnerLeft);
      },
    );
    if (guest.partnerHere) {
      this.status.setText(T.coopJoined);
      guest.send('hello', { inNight: false });
    }

    // nobody hosts this code (or the room is full): say so after a few seconds
    this.time.delayedCall(4500, () => {
      if (!this.scene.isActive() || room !== guest) return;
      if (guest.full) this.status.setText(T.coopFull);
      else if (!guest.partnerHere) this.status.setText(T.coopNoRoom);
      else return;
      sfx(this, 'nope', 0.4);
    });
    backBtn();
  }
}
