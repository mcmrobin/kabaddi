# Sadugudu · சடுகுடு 🤼🌴🪔

### ▶ [Play now: mcmrobin.github.io/kabaddi](https://mcmrobin.github.io/kabaddi/)
Works in any modern browser on PC, Mac and phones. On a phone it plays in landscape and full screen, with touch controls on screen.
Tap **⬇ INSTALL GAME** in the menu to add it to your home screen: it then opens full screen and solo play works offline.

A pixel-art **village Kabaddi** game with a Tamil nostalgic theme: an evening match on a red-earth maidhanam,
lime-powder court lines, a temple wall with red and white stripes, a gopuram and palmyra palms against the dusk,
serial lights, tube lights, the loudspeaker horn and the whole street sitting around to watch.
**Therku Theru (தெற்குத் தெரு)** take on **Vadakku Theru (வடக்குத் தெரு)**: South Street against North Street.

* **Play the computer**, or **play friends on the same Wi-Fi**: up to 14 people, 7 a side, the computer fills empty places.
* Players connect **directly, browser to browser** (WebRTC). There is no game server, no account and no sign-up.
* Pure **HTML5 Canvas + vanilla JavaScript ES modules + CSS**. No build step, no dependencies to install.
* Every sprite, the scene and every sound (whistle, parai drum, crowd, the "ka-ba-di" chant) are generated in code.

Read the story behind it: [The computer in your pocket: do you still need the server?](https://robinsons.page/blog/no-server-webrtc/)

![The same match on two screens: the host's laptop, and a guest's phone with touch controls](docs/screenshots/laptop-and-phone.png)

This is a proof of concept by [Robin](https://robinsons.page): how far WebRTC goes without a game server, and how fast a game comes together with AI-assisted coding.

## Contents

- [Screenshots](#screenshots)
- [1. Run it locally](#1-run-it-locally)
- [2. Host it on GitHub Pages](#2-host-it-on-github-pages)
- [3. How to play](#3-how-to-play)
- [4. LAN multiplayer: how the connection works](#4-lan-multiplayer-how-the-connection-works)
- [5. Folder structure](#5-folder-structure)
- [6. Author](#6-author)
- [7. Licence, credits and disclaimer](#7-licence-credits-and-disclaimer)

## Screenshots

| Menu | A raid |
| --- | --- |
| ![The menu: play the computer, host or join a LAN game, difficulty and match length](docs/screenshots/title.png) | ![A match against the computer: a South Street player starts a raid](docs/screenshots/raid.png) |
| **Invite a player** | **Lobby** |
| ![The host's lobby with an invite QR code for a guest to scan](docs/screenshots/invite.png) | ![The lobby with two players connected, one on each side, and the computer filling the other places](docs/screenshots/lobby.png) |

---

## 1. Run it locally

ES modules need an HTTP server (opening `index.html` via `file://` will not work).

```bash
cd kabaddi
python3 -m http.server 8000      # then open http://localhost:8000
# or
npx serve -l 8000 .               # same thing with Node
```

> Camera scanning of QR codes needs a secure page: `https://` (GitHub Pages) or `http://localhost`.
> When you test from another device against `http://<your-ip>:8000`, use the copy/paste codes instead of the camera.

## 2. Host it on GitHub Pages

The repo ships a workflow, [`.github/workflows/pages.yml`](.github/workflows/pages.yml), that copies the static files into `public/`
and publishes them. In the repo's **Settings → Pages**, set **Source** to **GitHub Actions**, then push to `main`:
GitHub publishes the game at `https://<your-github-username>.github.io/<repo>/`.
Nothing else runs on GitHub: the page is only downloaded from there, the match itself runs between the players' devices.

A [`.gitlab-ci.yml`](.gitlab-ci.yml) does the same on GitLab Pages (`https://<your-gitlab-username>.gitlab.io/<project>/`).

## 3. How to play

| | Keyboard | Phone |
| --- | --- | --- |
| Move | arrows / WASD | left thumb (joystick) |
| Chant while raiding (hold) | Space (or Z) | **CHANT** |
| Tackle / grab the raider | X (or K, Enter) | **TACKLE** |
| Swap to another teammate | Q (or Tab, E) | **SWAP** |
| Pause / menu | P / Esc | ❚❚ |
| Mute · Fullscreen | M · F | ♪ · (always full screen) |

**Rules** (simplified from standard Kabaddi):

* Teams take turns to **raid**. The raider must keep chanting (hold CHANT) the whole time he is in the other half,
  shown above him as **சடுகுடு / கபடி**. Let go over there and the cant is lost: out. His **breath bar** runs down while he is across.
* The raider scores **one point per defender he touches** and gets back over the midline. Those defenders are out.
* He must cross the **baulk line**, or he is out. Crossing the dotted **bonus line** when 6 or more defenders are on court earns **+1**.
* **Defenders** grab the raider with TACKLE when he is close. A grab can slip, and every defender who touched him is out
  if he escapes. Hold him until the red struggle bar fills: **+1**, or **+2 (super tackle)** with 3 or fewer defenders.
* The **lobbies** (the strips along the long sides) only count as in-court during a struggle. Step out of bounds and you are out.
* Points **revive** out players in the order they went out. Get the whole other side out for an **all out: +2**.
* Two empty raids in a row and the third one is **do or die**: score or the raider is out.
* Two halves (2, 3 or 5 minutes, set in the menu). The clock runs during raids.

With **Auto chant** on, the chant is held for you (easier for small children and one-thumb play).

## 4. LAN multiplayer: how the connection works

* **One player hosts**: HOST LAN GAME → **INVITE A PLAYER**. The host's screen shows a QR code and a link.
* **The guest scans the QR with their phone camera** (or opens the link). The game opens on their phone and shows a **reply QR code**.
* **The host taps SCAN REPLY** and points their camera at it (or pastes the reply code). The two are now connected directly.
* Repeat for every extra player. Two players start on opposite sides; from the third player on, each one picks a side.
  The host can move anyone with ⇄. Everyone can **SWAP** between the players of their own side during the match.
* **Same computer, several tabs**: open the host in one tab and JOIN LAN GAME in another. They find each other automatically.

Why two codes? A browser cannot look for other players on your Wi-Fi by itself, and with no server in the middle the two
devices must swap their connection details once, in both directions. The invite and the reply are short
(roughly 110 to 200 characters) so they fit comfortably in a QR code.

What stays on your network: the game uses **no STUN or TURN servers**, so it only ever offers local network addresses.
Game traffic goes straight between the devices over the Wi-Fi. Internet play is not supported (on purpose, for now).

**Phones: landscape and full screen**

On a phone or tablet the game only runs in landscape: hold it upright and a **rotate** screen covers the game
(a solo match pauses). In landscape it asks for one tap to go **full screen** and locks the screen sideways
(browsers only allow full screen after a tap). Leaving full screen brings the tap screen back.
The installed app always opens full screen. iPhone Safari has no full-screen mode for web pages,
so there the game asks you to rotate and offers **Add to Home Screen** for full screen.
Browsers that refuse full screen (some apps open links in their own small browser) still let you play.

**Troubleshooting**

* *Stuck on "Connecting…"*: both devices must be on the same Wi-Fi. Guest networks and some office or hotel Wi-Fi block
  devices from talking to each other ("client isolation"); a phone hotspot works as a fallback.
* *Camera does not open*: allow camera access, and use the `https://` GitHub Pages address.
* *The host reloaded the page*: old invites stop working. Make a new invite.

## 5. Folder structure

```text
kabaddi/
├── index.html              # stage, UI layer, rotate / full-screen gate for phones
├── style.css               # pixel UI, lobby, touch controls
├── manifest.webmanifest    # install as an app: full screen, landscape, icons
├── sw.js                   # service worker: latest version online, cached copy offline
├── .github/workflows/      # GitHub Pages deploy (pages.yml)
├── .gitlab-ci.yml          # GitLab Pages deploy (copies files into public/)
├── assets/fonts/           # Noto Sans Tamil (Tamil subset) + OFL licence
├── assets/icons/           # app icons (home screen, install)
├── docs/screenshots/       # the screenshots in this README
├── vendor/                 # qrcode-generator (MIT), jsQR (Apache-2.0)
├── tools/sim.mjs           # node tools/sim.mjs: computer-vs-computer balance check
└── src/
    ├── main.js             # app shell: menus, solo, host and guest flows, main loop
    ├── config.js           # court sizes, rules, teams, Tamil call-outs, author
    ├── input.js            # keyboard + on-screen joystick and buttons
    ├── audio.js            # synthesised whistle, parai drum, crowd, chant
    ├── game/
    │   ├── match.js        # the authoritative Kabaddi simulation (runs on the host)
    │   ├── ai.js           # computer raider and defender brains
    │   └── geom.js         # court geometry helpers
    ├── net/
    │   ├── peer.js         # WebRTC data channels, invite / reply, same-device pairing
    │   ├── compactSdp.js   # packs an offer/answer into a short code and back
    │   └── qr.js           # QR drawing and camera scanning
    └── render/
        ├── render.js       # court, players, HUD, banners, effects
        ├── background.js   # the village scene, painted once
        ├── sprites.js      # pixel-art players, coloured per team and skin tone
        └── font.js         # 5x7 bitmap font + crisp Tamil text (from Thoothukudi Deva)
```

The host runs the match at 60 steps a second and sends snapshots to the guests 30 times a second over an unreliable
data channel; guests send their controls back. Lobby messages and match events (touches, points, whistles) use a
reliable channel.

## 6. Author

Built by **Robin** · [robinsons.page](https://robinsons.page) · [Blog post](https://robinsons.page/blog/no-server-webrtc/) · [LinkedIn](https://www.linkedin.com/in/chellakumar-mark-robinson-manonmani-09762722)

## 7. Licence, credits and disclaimer

* **Code**: MIT, see [`LICENSE`](LICENSE). © 2026 Robin.
* **Font**: Noto Sans Tamil, SIL Open Font License 1.1, see [`assets/fonts/OFL.txt`](assets/fonts/OFL.txt).
* **QR libraries**: qrcode-generator by Kazuhiko Arase (MIT) and jsQR by Cosmo Wolfe (Apache-2.0), see [`vendor/`](vendor/).
* **Art, music and sound**: drawn and synthesised in code in this repo (MIT).
* Sister project: [Thoothukudi Deva](https://mcmrobin.github.io/thoothukudi_deva/), a retro platformer by the same author.

**Disclaimer.** Sadugudu is an unofficial, non-commercial fan project and a love letter to street Kabaddi in Tamil Nadu.
It is not affiliated with, endorsed by or sponsored by any league, federation, game studio or brand.
The characters and the village are original. If you think something here should be changed, please open an issue.
