# Changelog

[Русский](CHANGELOG.md) · **English**

## 1.6.3

- **The skip button no longer flashes when the episode changes.** While the new episode was loading, the button could appear
  for a second from the previous episode's marks.

## 1.6.2

- **Leaving the whole-tab player no longer scrolls the page to the top.** After <kbd>T</kbd> or <kbd>Esc</kbd> you stay at the
  same place, by the player.

## 1.6.1

- **The home page no longer falls apart next to HDrezka Improvement.** That script's new grid put two cards in a row and pushed
  the hot series updates below the whole list. You get three cards per row again, with the updates on the right.
- The IMDb rating isn't repeated when that script already shows it under the card, and it no longer covers the type label.

## 1.6.0

- **New episode notifications.** Series pages now have a "Notify me about new episodes" button. When an episode comes out in
  the dub you chose, the browser shows a notification. It works while the browser is open and you are signed in to rezka.
- **Actual video quality.** If you picked 1080p but the video is really 720p, the gear menu says so.
- **Catalog.** Cards show Kinopoisk and IMDb ratings. Titles you've watched are dimmed, and the ones you've started show where
  you stopped. You can hide films and series from chosen countries: Modules → Catalog.
- **Easier viewing.** Hold Space to speed the video up to 2×. <kbd>T</kbd> expands the player to the whole tab and
  <kbd>Esc</kbd> brings it back. Volume is remembered for each series.
- The whole gear menu now fits in the regular-size player: the bottom rows used to need scrolling.
- The new `alarms` and `notifications` permissions are used only for episode notifications.

## 1.5.2

- **Volume leveling works with single-file mp4 video.** If an episode played as a single mp4 file instead of segments, you used
  to see "isn't available for this video". Now the sound is leveled there too. If you turn it on in the middle of such an
  episode, the video reopens at the same second: the last frame stays on screen for a couple of seconds.
- You can turn volume leveling on before starting an episode: the extension no longer refuses.

## 1.5.1

- **Server failures barely show.** If the video server doesn't deliver a segment, the extension takes the same segment from
  the backup server right away, and the player keeps its loader while there is video in the buffer.
- **Faster fallback to mp4.** If neither server responds, the player no longer waits up to 30 seconds with an empty buffer.
  The last frame stays on screen while the mp4 opens.
- **Faster return.** The player goes back to segmented loading in half a second, as soon as the server is back. It used to
  wait for a pause or a whole minute.

## 1.5.0

- **No ads.** Episodes and films start right away, without the countdown video ad, and there is no ad in the middle of
  an episode either. Banners around the player and at the bottom of the screen and the site's ad background are gone.
- New "No ads" module in the settings: video ads and banners can be switched separately. Reload the page after switching.

## 1.4.1

- **The next episode starts by itself.** After the countdown, <kbd>Enter</kbd>, <kbd>N</kbd> or the "Next episode" button,
  the new episode used to load but stay paused until you pressed Space.
- **Skip buttons sit higher.** They no longer cover the player's own buttons in the bottom right corner.
- **"Check for updates" button.** On the log and settings page, next to RU / EN. It also tells you if the extension
  still needs a restart.

## 1.4.0

- **Progress on episode buttons.** A bar shows how much you've watched, a check mark means finished; hover to see where
  you stopped and how much is left. Season buttons show how many of their episodes you've finished.
- **Brightness and contrast.** Player gear menu → "Picture": step-by-step controls and a "For dark scenes" preset.
- **Share your marks.** Send your own marks to the open IntroDB and SkipDB databases so others can skip the intro too.
  Only when you press the button; SkipDB can be connected without an account.
- **Welcome tutorial.** A short 4-step tutorial the first time you open the extension popup.
- **New version notices.** A card on the page and in the popup with the key changes.

## 1.3.0

- **English interface.** The whole extension (player buttons, gear menu, toasts, popup, log and settings) is
  now available in English. The language follows your browser (Russian for ru/uk/be/kk); to switch it by hand,
  use the **RU / EN** toggle in the top right corner of the log and settings page.
- <kbd>Enter</kbd> presses the skip button while it is on screen: intro, recap, credits, "Next episode".
- After the sleep timer stops an episode at the credits, the next-episode countdown no longer appears.

## 1.2.0

- **CDN failure recovery.** If the video playlist fails to load, the extension retries the request for up to
  8 seconds, so the player never notices. If the player has already fallen back to a single mp4 file (a buffer of
  a few seconds and stalls until the episode ends), the extension checks the CDN every 30 seconds. As soon as the
  CDN recovers, it switches back to chunked loading at the same second, without reloading the page.
- The on-page network indicator is now hidden by default. Show it with <kbd>Alt</kbd>+<kbd>L</kbd>, or turn on
  Modules → On-page indicator → Show right away.
- The extension's name and description are available in Russian and English.

## 1.1.0

- Colored segment marks on the player's seek bar.
- Countdown to the next episode on the credits (after a season's last episode it moves to the next season).
- New gear-menu items: Sleep timer, Volume leveling, My marks.
- Hotkeys: <kbd>S</kbd>, <kbd>N</kbd>, <kbd>Shift</kbd>+<kbd>←</kbd>/<kbd>→</kbd>, <kbd>[</kbd> <kbd>]</kbd>.
- Your own marks for episodes without timestamps; if an episode has no marks, the intro from a neighbouring
  episode is used (shown as "≈").
- Playback speed is remembered per series.
- The extension icon shows a badge with the number of segments found.
- Settings and marks sync through your Chrome account.

## 1.0.0

- Skips intros, recaps, credits and previews using timestamps from IntroDB and SkipDB.
- Per-dub offset for the marks.
- Parallel video prefetch.
- Network and player log with charts and a breakdown of each stall, plus an on-page indicator.
