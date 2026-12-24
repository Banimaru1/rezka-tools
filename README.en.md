<div align="center">

<img src="icons/128.png" width="96" alt="Rezka Tools">

# Rezka Tools: HDrezka browser extension

**HDrezka without ads: skip intros and credits, a sleep timer and steadier video loading**

[![Release](https://img.shields.io/github/v/release/Banimaru1/rezka-tools?color=0ea5e9)](https://github.com/Banimaru1/rezka-tools/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-34d399)](https://developer.chrome.com/docs/extensions/mv3/)
[![License: MIT](https://img.shields.io/badge/license-MIT-a78bfa)](LICENSE)

[Русский](README.md) · **English** · [Website](https://banimaru1.github.io/rezka-tools/en/)

</div>

A free, open-source extension for watching series and films on HDrezka (rezka) in Chrome, Opera, Edge, Yandex Browser
and Brave. It removes ads, skips intros and starts the next episode by itself.

---

<table>
<tr>
<td width="300" valign="top"><img src="docs/img/en/popup.png" width="300" alt="Extension popup"></td>
<td valign="top">

### Features

- ⏭️ **Skips intros, "previously on" recaps, credits and previews.** A site-styled button right in the
  player, or fully automatic skipping. Segments are shown as colored marks on the seek bar.
- ▶️ **Next episode on the credits.** A countdown with a Cancel button; after a season's last episode it
  moves on to the next season.
- 🚫 **No ads.** No video ad before or during an episode, no banners and no ad background on the site.
- 🌙 **Sleep timer** right in the player's gear menu: 15 min to 1.5 hours, "until the end of the episode" or
  "2–3 more episodes". The sound fades out and the video pauses.
- 🔔 **New episode notifications** for the dub you choose: a button on the series page.
- 🎞️ **Actual video quality.** Picked 1080p but the video is really 720p? The gear menu tells you.
- ⭐ **Kinopoisk and IMDb ratings on cards.** Watched titles are dimmed, and you can hide countries you don't want.
- 📺 **Progress on episode buttons**: a bar shows how much you've watched, a check mark means finished.
- 🔊 **Volume leveling**: quiet dialogue gets louder and explosions get quieter. 🔆 **Brightness and contrast** for dark scenes.
- ✏️ **Your own marks** for episodes the databases don't cover. If an episode has no marks, the intro from a
  neighbouring episode is used (shown as "≈").
  You can send your marks to the shared databases to help others.
- 🚀 **Faster loading.** Upcoming video chunks are downloaded ahead of time, several at once, so playback
  stalls less often.
- 🛟 **CDN failure recovery.** When the video server stumbles, the extension takes the video from the backup server
  right away. If neither responds, the player doesn't get stuck in slow mode for the rest of the episode: normal loading
  comes back by itself, at the same second, without reloading the page.
- ⌨️ **Hotkeys**, 🐢 **per-series speed and volume**, ☁️ **sync** between computers.
- 📊 **Network and player log** with charts and a breakdown of what caused each stall.

</td>
</tr>
</table>

> The interface is available in English and Russian. It follows your browser's language; to switch it, use the
> **RU / EN** toggle in the top right corner of the log and settings page.

## Installation

1. Download `rezka-tools-x.y.z.zip` from the [latest release](https://github.com/Banimaru1/rezka-tools/releases/latest)
   and unzip it into a folder you will keep (for example, `Documents\RezkaTools`).
2. Open `chrome://extensions` and turn on **Developer mode** (the switch in the top right corner).
3. Click **Load unpacked** and select the unzipped folder.
4. Open any episode on rezka. Marks and a skip button appear in the player. Click the extension icon to see the
   episode's timestamps and settings.

Works in Chrome and Chromium-based browsers (Edge, Yandex Browser, Opera, Brave, Cent Browser and others).

**Updating:** download the new archive, unzip it **into the same folder**, overwriting the old files, then click
Reload for the extension in `chrome://extensions`. Your settings and marks are kept.

## Screenshots

### Player

- Colored marks on the seek bar: <kbd>🟣 recap</kbd> <kbd>🟡 intro</kbd> <kbd>🟠 credits</kbd> <kbd>🟢 preview</kbd>.
- A site-styled "Skip intro" button, and a countdown to the next episode on the credits.
- In the gear menu, next to Quality and Speed: Sleep timer, Volume leveling, Picture, My marks and Fill the tab.

### Log

Every viewing session: buffer, CDN speed, ping and errors, plus an explanation of why the video stalled.

<img src="docs/img/en/log.png" alt="Network and player log">

### Modules

Every feature can be turned off or tuned separately.

<img src="docs/img/en/modules.png" alt="Module settings">

## Hotkeys

They work on an episode page when the cursor isn't in a text field. You can turn them off in the settings
of the Player and Viewing modules.

| Keys | Action |
|---|---|
| <kbd>Enter</kbd> | press the skip button while it is on screen (intro, recap, credits, "Next episode") |
| <kbd>S</kbd> | skip the current segment (intro, recap, credits) |
| <kbd>N</kbd> | next episode |
| <kbd>Shift</kbd>+<kbd>←</kbd> / <kbd>Shift</kbd>+<kbd>→</kbd> | jump back / forward 85 s (configurable) |
| hold <kbd>Space</kbd> | speed the video up to 2× until you let go (click the player first) |
| <kbd>T</kbd> / <kbd>Esc</kbd> | expand the player to the whole tab / back |
| <kbd>[</kbd> / <kbd>]</kbd> | slower / faster (0.5× to 2×) |
| <kbd>Alt</kbd>+<kbd>L</kbd> | show / hide the on-page network indicator (hidden by default) |

## Where the timestamps come from

They come from two open databases, looked up by the IMDb ID on the rezka page:

| Database | Data license |
|---|---|
| [IntroDB](https://introdb.app) | ODbL |
| [SkipDB](https://skipdb.tv) | ODbL 1.0 + Service Provider Reciprocity |

Both are queried at the same time. When both have a mark, the SkipDB one is used if SkipDB has fitted it to the
episode's length; otherwise the one with the higher confidence wins. The extension doesn't store or redistribute
either database. It only requests the marks for the current episode and caches them for 6 hours.

**Are the marks off?** Dubbing studios often add their own intro at the start of an episode. Set an offset once
per dub in the popup, and it applies to every episode with that dub.

**No marks for an episode?** Add them yourself: gear menu → My marks. "Send to the databases" in the same menu
publishes them to IntroDB and SkipDB so others can skip the intro too. Connect a database in the extension popup
("Help others"): IntroDB needs a free account and a key, SkipDB works without an account.

## FAQ

**How do I remove ads on HDrezka?** Install the extension and reload the page: the video ad before an episode, the
banners and the ad background are gone. To turn it off, go to Modules → No ads.

**How do I skip intros automatically?** Turn on instant intro skipping in the extension popup; the switch for recaps
is there too. For credits, go to Modules.

**How do I find out about new episodes?** Sign in to rezka, choose a dub and click "Notify me about new episodes" on the
series page. The extension checks every 3 hours while the browser is open. The list of series is in the extension popup.

**Does it work on mirrors?** Yes, if the site address contains `rezka` or `hdrezka`.

**Is there a Firefox or mobile version?** Not yet, only Chromium-based desktop browsers.

## Privacy

- The extension has no server of its own and collects no statistics. By itself it only contacts IntroDB and SkipDB
  for timestamps (IMDb ID, season, episode, episode length), GitHub every 12 hours to check for a new version (you
  can turn the Updates module off), and rezka with its CDN, including for card ratings and the episode lists of the series
  you asked to be notified about; the log also measures ping through gstatic.com.
- Your marks go to IntroDB and SkipDB **only when you press "Send"**: IMDb ID, season, episode, segment times and
  video length. These databases are open, so what you send becomes public. Database keys stay on your computer
  and are never synced.
- What you watched, volumes and the list of series for notifications stay **on your computer only**.
- The log stays **on your computer only** (IndexedDB) for 14 days and contains no link tokens.
- With sync on, your settings, dub offsets, own marks and per-series speed are stored in your Chrome account
  (`chrome.storage.sync`). You can turn the Sync module off.

<details>
<summary><b>Why the extension needs these permissions</b></summary>

- `storage`, `unlimitedStorage`: settings and the log, kept on your computer.
- `alarms`, `notifications`: check on a schedule whether a new episode is out and show a notification.
- `scripting`: hooks into the player's requests on rezka pages (log, prefetch, failure recovery).
- `webRequest` and access to all sites: rezka runs on dozens of mirrors and streams video from different CDNs;
  the log records errors and speeds for those requests.

</details>

<details>
<summary><b>Logging your PC's connection</b></summary>

`tools\netwatch.cmd` (included in the release archive) pings your router, 1.1.1.1, 8.8.8.8 and the CDN every
2 seconds and writes a CSV file. You can overlay it on the log chart ("Наложить лог ПК…") to see whether Wi-Fi,
your ISP or the video server is at fault.

</details>

## For developers

The extension is built from independent modules: adding a feature takes one file plus a line in the module
catalog. Details: [docs/architecture.en.md](docs/architecture.en.md). Version history:
[CHANGELOG](CHANGELOG.en.md).

## License

The code is [MIT](LICENSE). The timestamps belong to IntroDB and SkipDB, which distribute them under the ODbL.

Rezka Tools is an independent project, not affiliated with HDrezka, IntroDB, SkipDB or IMDb. It neither hosts nor
distributes any video; it only improves the player on a page you have opened.
