# BooCake v1.0

A cozy time-management game: run a tiny bakery and bake cupcakes for monsters before they get angry.

- **Course:** CENG 361 Innovative Game Design
- **Team:** Karya ALTUNDAL, Oğuzcan VUR, Ceren CANDEMİR
- **Version:** 1.0
- **Demo video:** https://youtu.be/hnyWtg4-7iQ
- **Play online (same version):** https://oguzcanvur.github.io/BooCake/

## Platform and requirements

- Any computer with a modern web browser: **Chrome, Edge or Firefox** (Windows, macOS or Linux). Safari works too.
- Tablets and phones also work (hold the phone sideways).
- No installation and no game editor. Mouse or touch only; no keyboard needed.
- **Internet:** not needed for the campaign or the Midnight League race. It is only needed for two extras: the online **Leaderboard** and **Play together** (two devices).
- Screen: 1280×720 or larger looks best. The game scales to fit any window.

## How to launch

1. Unzip `Team_Game_Build.zip` anywhere (for example, the Desktop).
2. Double-click **`BooCake.html`**. It opens in your default browser.
   - If it opens in another program, right-click it, choose **Open with**, then pick a browser.
3. Click **Play**.

Progress is saved automatically in this browser. To start over, use **New game** in the menu (click it twice).

## Objective

Every night has a money **goal**. Reach it before the clock runs out to clear the night (1–3 stars), and the next night on the map opens. The campaign has **7 nights**, from a short tutorial night to the Halloween Party.

## Controls (mouse or touch)

1. **Click a dough bowl.** The dough goes into a free oven and bakes in about 4 seconds; after about 10 seconds it burns.
   - Take it out while the bar is in the **gold zone** for a **Perfect** cupcake (+$2).
2. **Click the baked cake.** It moves to a free plate.
3. **Click a frosting bag, then a topping jar.** They go on the selected plate.
4. **Click the customer** (or drag the cupcake onto them) to serve the cupcake they ordered.
   - The faster you serve, the bigger the tip.
   - A wrong cupcake makes the customer angrier.
5. **Tray:** a cake can wait on the tray above the ovens.
6. **Trash can:** click it to throw away the selected (burnt or wrong) cake.
7. **Pause:** the button at the top right (or the P / Esc keys).

**Special monsters** come at planned moments. The night's intro card says who comes and when:
- The ghost is harmless.
- The vampire bites: you cannot click for a moment.
- The thief steals a ready cake.
- The dragon burns one.

Between nights, the **Shop** sells upgrades: garlic, a guard, an extra oven, extra plates and a Turbo Oven. Decorations are unlocked with stars.

## Other modes

- **Midnight League:** a 2-minute race with the same kitchen and the same customers for everyone today. Score = money and bonuses minus mistakes. With internet, the score goes to the online leaderboard (you type a name; no password).
- **Play together:** two players on two devices share one bakery (Baker and Decorator). One player clicks **Host a game** and sends the invite link; the other opens it. Needs internet on both devices.

## Known issues

- **The online features need the Supabase server to be awake.** These are the Leaderboard and Play together. The free server sleeps after 7 days without use; the team wakes it before the showcase. While it sleeps, the game says "Can't reach the leaderboard" / "Can't connect", and everything else works.
- **Full screen on iPhone:** Safari does not allow full screen for web pages. Use Share → Add to Home Screen instead.
- **Saves are per browser:** progress kept in one browser does not appear in another browser or on another computer.
- **Sound starts after the first click:** browsers block sound until then.
- **Balance:** the later nights may still feel hard for first-time players.
- **Play together** was tested with two browsers on one computer. It was not tested on phones or on a school or campus network.

## Second-computer test (fill in before submitting)

| Date | Tester | Computer / OS | Browser | Unzipped and launched? | Played a round? | Restarted? | Notes |
|------|--------|---------------|---------|------------------------|-----------------|------------|-------|
|      |        |               |         |                        |                 |            |       |

## Credits

- Code and design: the team, with AI assistance (Claude by Anthropic) for programming.
- Pictures: made by the team with AI image tools.
- Sound effects and particles: Kenney (CC0).
- Font: Fredoka (SIL Open Font License).
- Music and character voices: generated in code.

Full list: `CREDITS.md` in the source package.
