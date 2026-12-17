# Soundtracks — Roadmap

> Rewritten 2026-10-17. The previous roadmap (165 KB: shipped history, specs,
> monetization plans, feasibility research) is archived at
> [`archive/ROADMAP-2026-10.md`](archive/ROADMAP-2026-10.md). Look there for
> *why* something was built or rejected; plan from this file.

## What this is

A personal music journal. Three kinds of entry, all first-class:

- **A song that brought something back** — the original idea.
- **New music you're exploring** — present tense, most days.
- **A journal entry with a song attached** — the song is the anchor; the
  writing is the point.

It is built for Josh first: for fun, and super slick. Friends are welcome but
nothing is designed around them (they tried it; they didn't stay).

**North star: Josh opens it most days, and it feels good to.** Every item
below should move that, or it doesn't belong on this page.

## Principles

- **An entry is a song plus whatever you feel like writing**, from nothing to
  pages. Photos, people, mood and place are optional and stay out of the way.
- **Fewer, better surfaces.** Cutting a feature that doesn't earn its place is
  progress.
- **Pull, don't nag.** The app should come to you with something worth
  reacting to. Never notify on the *absence* of activity (the 2026-07 "Still
  there?" spam: an absence condition stays true forever).
- **The no-app recipient gets the whole memory.** `/m/` delivers the card,
  preview and photos; any install ask is secondary and never a gate.
- **AI may ask, organize, resurface and narrate. It never writes the
  reflection.** Your words are the asset.
- **Never paywall capture or your own history.**
- **Every surface is a screen or a quick pick** (no pageSheet cards).

## Next: 1.5 and the updates before it (Josh's picks, 2026-11-17)

Theme: it comes to you. Picked from the full roadmap read once 1.4 was in
TestFlight with testers and submitted for review. 1.5 was refined into
`docs/PLAN-1.5.md` and is now built (build 20 on TestFlight; see the 1.5
status below). **Order: the audit and its
security/performance fixes first, before any new feature, OTA ones
included.** The audit is a reusable project skill (`/audit`, in
`.claude/skills/audit/`, private like its reports in `.claude/audits/`):
before every App Store submission, before merging a `native/*` branch into
`main`, monthly, and after large changes.

**1.4.1 (native), in `native/1.4.1` off `native/1.4`** (`native/1.4` keeps
serving OTAs to build 12 until 1.4.1 ships; JS work there merges forward):
the "…" as the same native menu as long-press, accurate permission prompts,
universal links (associated domains + AASA), audio unducks by deactivating
after the film, crash guards (context menu, ShazamKit tap, share patch),
image orientation for on-device AI, lighter film preload and poster
timeout, Shazam/Spotify races, library sort. If App Review rejects build 12
over the prompts, this becomes 1.4.0 build 13 instead.
**Decided 2026-11-18 (Josh):** build 13 goes in as **1.4.0 (13)** and
replaces build 12 in App Review once it passes on his phone (its prompts are
the review risk). If 12 is approved first, 13 ships as 1.4.1. The min-build
gate goes straight to 13 once it's live in the store (not 10): about 8
people are still on 1.2.0 and auto-update hasn't moved them; DB-2 and the
shared view follow that raise.
Status 2026-11-18: all of it written and a release simulator build
compiles. Still to do: Josh approves the prompt wording, turns on
Associated Domains for the store App ID and makes soundtracks.app the
primary domain on Vercel (done 2026-11-18: apex serves the AASA directly, www 308s to apex); album invite links (/c/…)
now open the join screen and www links are accepted; links are claimed by
the store app only (not β). Then a device build and TestFlight.
**Insights, step 1 (Josh 2026-11-20, OTA with the three-tab layout):** what
the journal says about you, computed on the phone from the browse metadata
already loaded (`lib/insights.ts`, tested; no streaks). You shows a preview
(totals line + top three artists as artwork, "See all"); `app/insights.tsx`
has Most written about (artists with artwork → artist screen), Featuring
(tagged people → their moments) and Moods (ranked words with a quiet ink
bar → mood browse); a section with nothing to say is left out, and under 3
moments it says insights show up as the journal grows.
- Principle (Josh): **powerful and digestible**. One idea per section, a
  line you can take in at a glance; depth only when you tap in.
- [ ] Next, in order (decided 2026-11-20, as OTAs while 1.4.1 is in review):
  1. **Save more song data at capture** from the lookup already made: genre
     (Apple's genreNames), release date, artist id, album id, ISRC, duration,
     plus how the moment was captured (now playing, Shazam, search, share,
     widget, nudge). Nullable columns (old builds ignore them) and a one-time
     backfill from the server (needs Josh's go). Library data (play counts,
     date added) stays on device: insights may read it locally, never upload.
     **Built 2026-11-20 (merged into native/1.4.1; migration applied to
     prod via PR 117, which also hides capture_source in the shared view):** `20261120120000_song_metadata.sql` adds nullable
     `song_genre` (iTunes primaryGenreName), `song_release_date`,
     `song_artist_id`, `song_album_id`, `song_duration_ms` and
     `capture_source` (CHECK: now_playing, identify, search, share, widget,
     nudge, last_week, from_before, draft, other). Create and edit save them
     from the lookup (`lib/songMetadata.ts`; Spotify songs stay null);
     `captureSourceFor()` (`lib/captureSource.ts`) picks the source; writes
     and the browse read retry without the columns until the migration is
     applied, so the OTA can go first. `fetchBrowseMetadata` carries
     `songGenre`/`songReleaseDate` for Insights. Backfill:
     `scripts/backfill-song-metadata.mjs` turns an exported
     `[{id, song_apple_music_id}]` list into reviewed `update` SQL (no
     Supabase access). ISRC isn't in the iTunes lookup: deferred to a
     MusicKit catalog read later. Backfill applied 2026-11-20 (Josh's go):
     184 of 207 moments now have genre, release date, ids and length (one
     update per song from the iTunes lookup); 21 have non-catalog ids and 2
     no Apple id, so they stay empty. `capture_source` is only set going
     forward. `types/database.ts` regenerated 2026-11-23.
  2. **Songs that keep coming back** *(built 2026-11-20)*: Insights section,
     songs in 2+ moments with a when-line ("2019 · 2023 · this year"), hidden
     when nothing repeats (`comingBack`, `comingBackWhen` in lib/insights.ts).
  3. **Your soundtrack with a person** *(built 2026-11-20)*: header on the
     person screen ("N moments together · since …", artists you share or
     recently together as covers, mood words; lib/personSoundtrack.ts);
     BrowseScreen gained optional `header` and `summary`.
  4. **When you write** *(built 2026-11-20)*: time of day, weekday, busiest
     month as patterns ("Mostly in the evening, often on Sundays"); never
     days missed. Also built: **What resonates**, top genres and release
     decades ("Mostly pop and hip-hop/rap", "Mostly the 2010s, with a soft
     spot for the 70s"); rules and thresholds in lib/insights.ts.
     **Tap through (Josh 2026-11-23):** genre, decade and time-of-day rows
     open their moments (`app/browse/insight.tsx`, chips to switch, like
     Rediscover's mood and year screens); `insightGroups()` counts exactly
     as the rows do, so the number and the screen agree.
     Rows that open something carry a chevron, like any ListRow.
  5. **Eras, version 2:** found in the data, not the calendar: slide a ~6-week
     window; where one artist dominates, extend the era while they keep
     dominating; it ends when someone else takes over or moments thin out
     (real dates, "Mar 12 – May 30 · Bon Iver"); sparse journals fall back to
     years. Open: can an era be a mood or genre; one headliner per stretch.
  - Then: what resonates (favorite genres and periods, needs 1), memories vs
    now, your words, places, moods through the year, narrated observations
    (on-device AI narrates; never writes the reflection).
**Three tabs, Yours / Shared (decided with Josh 2026-11-20, OTA to build 16
before submitting):** Journal | Albums | Rediscover; the tab bar no longer
swipes. Journal and Albums each swipe between Yours and Shared ("Shared" =
from other people: moments friends sent you; albums others invited you to),
and the switch hides for someone with no friends and nothing shared. The
"new from friends" row became a dot on the Shared label. The header lost
"Select" (long-press → Select everywhere) and the list/calendar/map toggle
(one view button with a native menu); an avatar opens You (a pushed screen:
profile, friends and friend link, Year in review, settings). The + is only
on the Journal and inside an album (adds to it); Albums has "New album".
Album tiles long-press to Invite / Rename / Delete or Leave; moments in an
album long-press to Select / Remove from album / Share (Share only on your
own), with a select bar (Add to album, Remove from album).
**Blank Journal after switching accounts (fixed 2026-11-19, OTA to build 16
and 1.4.0):** signing out from Settings and back in left the Journal blank
until relaunch (an old tab navigator stayed mounted under sign-in). The auth
gate now dismisses to a one-screen stack before every redirect;
`.maestro/switch-account.yaml` covers it, and the e2e sign-in declines the
simulator's paste prompt (the script also empties its clipboard per flow).
**Friends and albums missing after switching accounts (2026-11-20, on
native/1.4.1, not yet OTA'd):** You showed no albums or friend count and Send
to a person had nobody until relaunch. Sign-out emptied the query cache only at
the end of its teardown, unconditionally, and TanStack's `clear()` silently
cancels in-flight queries, leaving a mounted screen with no data and no error.
The auth listener now empties it in the same tick the account changes
(`lib/accountBoundary.ts`, tested), and the teardown never clears once another
account has signed in. `.maestro/switch-account.yaml` now seeds "Road trip" and
checks You lists it after the switch.
**Fields and fills (2026-11-19, in build 16):** the color audit
(`.claude/reviews/2026-11-19-color-audit.md`) found one opaque tan fill on
every field, chip and secondary button that read beige on paper and vanished
on sheets (Send pills, picker search). Now one translucent `fill` token; the
field's icon, placeholder and clear share one AA gray; the caret is
Terracotta Text; 1pt focus edge; `clearable` search fields; missing artwork
is a flat tile with a note (the old gradient is gone); action sheets in ink;
dark `elevated` sits above the sheet; unused tokens deleted. Still to do
(over the air, later): over-image glass tokens, the shadow token, lint rules
for hex literals; with a later binary, an app-wide ink tint for Alerts and
widget colors.

**1.5 (a new native build), in `native/1.5` off `main`:**
**Status 2026-11-26:** all of it is built. 1.5.0 build 20 is on TestFlight
(2026-11-24, a Mac build from `native/1.5`); its server side (the voice,
capture-key and `your_day` migrations, `capture-key` and `quick-capture`)
is live on production and staging. Josh is testing build 20 now; build 21
follows with the audit fixes, then submission.
Scope (Josh, 2026-11-23): Memory widget, voice entries with the recordings
kept, "Save this song" saved in the background (Siri, Shortcuts, Action
button), Journaling Suggestions, offline saves, and
a polish pass. Not the part of the song set automatically (not accurate
enough; picking it by hand works).
Journaling Suggestions needs no request to Apple (a capability, set in
`app.config.ts`).
The working plan, with how each piece is built and the open decisions:
`docs/PLAN-1.5.md`.
- [ ] **Siri: "save this song"** — an App Intent (Siri, Shortcuts, the
  Action button) saves what's playing without opening the app, screen off;
  Siri says what it saved and nothing follows (no notification, by
  decision). **Built 2026-11-25 on `native-1.5/bgsave`:** a per-device
  capture key in the keychain (not the session), the `capture-key` and
  `quick-capture` edge functions, migration `20261125000000_capture_keys`,
  the intent and Siri phrases. Migration and both functions live on
  production and staging (2026-11-24). It saves the song in the Music app
  (not Spotify) without opening the app, and may run on a locked phone
  (Josh, 2026-11-26). Works on build 20 against production (2026-11-30),
  but only as "Save this song to Soundtracks": Siri sends "Remember…" to
  Reminders, so build 21 renames it "Save this song" (phrases without
  "remember"). A paused song still counts; saving doesn't pause the music.
  Build 21 adds a "Save this song" control (Control Center, Lock Screen,
  Action button; iOS 18+) that saves the same way without opening the app
  (a `LiveActivityIntent` run in the app's process; `docs/PLAN-1.5.md` §3).
- [ ] **Journaling Suggestions** — Apple's system picker (as in Apple's
  Journal) offering the day's songs, photos and places, with consent.
  iOS 17.2+. **Built 2026-11-24 on `native-1.5/journaling`:** long-press +
  → Start from → "Your day (Apple)" (hidden where the picker can't run),
  `modules/journaling-suggestions`, mapping in `lib/yourDay.ts`,
  `capture_source 'your_day'` (migration
  `20261126000000_capture_source_your_day`, live on production and
  staging). Waiting on a try on a phone (build 20; the picker doesn't run
  in the simulator).
- [ ] **Voice entries** — your voice, kept as a recording (Josh,
  2026-11-23; no transcription, decided 2026-11-24: voice-to-text is the
  keyboard's dictation, a separate feature): your voice plays on the
  moment and in the film (ducking the song through createMixRestore), and
  feeds "Your life as a radio show" later. Voice is more personal than a
  photo, so recordings go in a private bucket with signed URLs (not the
  public moment-photos bucket), owner-only until shared, a length cap, and
  deleted with the moment. A recording is audio you play back, not text.
  **v1 built 2026-11-23** on `feat/voice-entries` (record, save, play).
  Ships in the 1.5 build, not over the air (decided
  2026-11-23): build 16's microphone text says the app only listens while
  identifying a song, so 1.5 carries the new text ("…and to record what you
  say about a moment"). `20261124120000_voice_entries.sql` is live on
  production and staging; delete-account (v14) clears `moment-voice`.
  Recording pauses other apps' music (decided 2026-11-26). A "Voice" chip in capture
  and a "Your voice" row in Edit open `components/VoiceRecorderSheet.tsx`:
  record up to 3:00 (mono AAC, about 0.5 MB a minute), play back, record
  again, delete. Drafts keep the take on the phone (`lib/voiceFiles.ts`);
  the save uploads it with the photos to the private `moment-voice` bucket
  (`lib/voiceStorage.ts`). The owner's moment shows "Your voice · 0:42"
  under the reflection, played through a signed URL; it pauses the song and
  the song stops it. Deleted with the moment (and the account); never in
  the shared view. The film built 2026-11-24 (JS only): the owner's voice
  comes in 2.5 s after the song, over it with the song ducked
  (`hooks/useFilmVoice.ts`, rules in `lib/filmPlayback.ts`), plays once to
  its end while the photos loop, and gives the song back once on every way
  out (`quietVoice()`); details in `docs/PLAN-1.5.md` section 2. The duck
  under full Apple Music needs a check on a phone (build 20). No
  transcription (`docs/PLAN-1.5.md` decision 7).
- [ ] **Memory widget** — one moment a day on the Home Screen, opening
  into the film. Built 2026-11-23 on `native-1.5/widget`, in build 20
  (waiting on a check on Josh's phone; build 21 fixes the tinted look and
  raises artwork to 512 px): picks (`lib/widgetPicks.ts`,
  tested), the App Group writer (`lib/widgetData.ts` +
  `writeWidgetData`/`clearWidgetData`/`reloadWidgets` on
  `modules/now-playing`), small, medium and Lock Screen views
  (`targets/widget/MemoryWidget.swift`), `?film=1` on the moment screen,
  and Settings → Privacy → "Show my words on the widget" (off; never with
  the app lock on, though song, artist and date still show: Josh,
  2026-11-26). Cleared on sign-out.

**Over the air on 1.4 meanwhile:**
- [x] **Drafts you can see** (decided 2026-11-18): built 2026-11-18 on native/1.4 (`.maestro/drafts.yaml`), OTA to 1.4 the same day (group 8419f305) after all three flows passed.: closing capture with
  writing asks "Keep as a draft?" (Keep draft / Discard); long-press + →
  Start from gets "Continue a draft" (with a count, lists every draft) when
  any exist; plain + opens blank, with no hint (Josh, 2026-11-18: a hint
  would clutter the top; drafts live in long-press only); a continued draft
  shows "Draft from …"; crashes and iOS kills still save silently. No hidden
  long-press on Save (long-press always opens a menu).
  Swipe back (Josh 2026-11-23): iOS's back swipe can't be held mid-way, so
  it finished, showed the Journal, then jumped back to ask. While there's
  something to keep, the native swipe is off and a left-edge swipe asks in
  place; after "Keep draft" or "Discard" it leaves.
  The "Continue a draft" row names the draft's song too ("Dad's truck ·
  Harvest Moon").
- [x] **Select moments** (decided 2026-11-18): built 2026-11-18 on native/1.4 with the card menu (Edit, Share, Add to album, Select, Delete; `.maestro/select.yaml`), OTA to 1.4 the same day (group 8419f305) after all three flows passed.: "Select" in the card's
  long-press menu and in the Journal header enters selection mode; tap to
  tick; a bottom bar with Add to album and Delete ("Delete 5 moments?",
  photos deleted too). Journal first, album screens next. The menu stays
  the long-press; selection is one of its actions (as in Photos and Files).
- [ ] **Offline saves** (docs/PLAN-1.5.md §5, over the air). **Engine built
  2026-11-23** on `feat/offline-saves`: the per-user outbox (`lib/outbox.ts`,
  files kept in Documents/capture-outbox by `lib/outboxFiles.ts`), the flush
  with backoff and rejected items (`lib/outboxFlush.ts`), `hooks/useOutbox.ts`,
  and `saveMoment` taking a caller-picked id so a retry of a landed save
  succeeds. **UI wired 2026-11-23** (same branch, JavaScript only, ships over
  the air to build 16): capture picks the moment id up front and, with no
  connection or a save that fails for a reason a retry fixes, queues it,
  drops its draft and closes with "Saved on your phone. It'll go up when
  you're back online."; the Journal shows waiting moments above the first
  month (`components/OutboxCard.tsx`; refused ones get Try again / Discard);
  `startOutboxFlushing` runs in the signed-in root (`lib/outboxSaved.ts`
  refreshes the caches and the Journal and sends `moment_created` with
  `from_outbox`); Settings asks before signing out with moments waiting.
  Needs the phone checks in docs/PLAN-1.5.md §5 before it goes out.
- [ ] **The part of the song** (on the polish list after build 16, Josh
  2026-11-19; decided 2026-11-23: one point, not a stretch, no looping, no
  lyrics). **Built 2026-11-23** (`lib/songPart.ts`, `components/SongPartSheet.tsx`,
  column `song_part_ms` in PR 124): a "Part" chip in capture and a "Part of
  the song" row in Edit open a scrubber with "Play from here" and "Use
  0:00" (the second you're hearing); drafts keep it; a new song clears it.
  The moment's autoplay, Play, the card's play button and resurfaced
  memories start full playback there (`playFull(…, startAt)`, a dropped
  seek retried in the first 4 s); the detail screen says "Play from 2:41"
  and marks it on the progress bar. A preview still starts at its top.
  Earlier notes: where in the song the moment
  lives ("the bridge at 2:41"); full playback starts there (`seekToTime`
  exists). Over the air: mark it with a scrubber in capture/Edit, one new
  nullable column (also returned by `moment_view_for`). Previews are a
  fixed 30 s clip, so without full playback it's a label only. Grabbing the
  second automatically from Now Playing needs the system player's position
  (native, 1.5).
  Lyrics: MusicKit gives apps no lyrics, and showing them needs a licence
  (e.g. Musixmatch's commercial API). Without one, the person types the
  line themselves ("the line that got me"), which is their own words and
  needs no licence.
- [x] **Swipe between moments** *(built 2026-11-20, `lib/momentSequence.ts`;
  flips within the Journal or album it was opened from, swipe down closes,
  seek bar and photo strip keep their drags; checked in the simulator, needs
  Josh's phone)* (polish after 16, Josh 2026-11-19): left and
  right on a moment flip to the previous/next one in the list it came from.
  Horizontal is taken today (swipe right closes, the seek bar drags, the
  photo strip scrolls), so close moves to a swipe down (like Apple Music's
  player) and the strip and seek bar keep their own drags. JS only; test
  on device.
- [ ] **Play the month** (polish after 16, Josh 2026-11-19): in Rediscover →
  Browse by, a play button on a year or month runs through its moments in
  order, the song under each reflection (preview playback + the film's
  pieces).
- [ ] One song across the years: moments with the same song as chapters.
- [ ] Songs you used to love + Replay playlists as starting points.
- [ ] From before weekly reminder (local, follows How often).

**Quality and security (first):**
- [x] A fresh full audit (`/audit`), replacing the 2026-10 review.
  Audit 2026-11-17: ~67 open (1 critical, 6 high), private report in
  `.claude/audits/`.
  Audit 2026-11-26 (1.5 diff): 0 critical, 0 high, 8 medium; private report in .claude/audits/; fixes in progress before build 21.
  Audit 2026-12-08 (1.5 diff, build 24): 0 critical, 3 high, 15 medium; private report in .claude/audits/; the highs go out as an OTA to build 24 before release.
- [ ] Its fixes, in order: security now (server), client fixes over the
  air, a 1.4.1 native build, DB-2 after the min-build raise, then code
  quality. Server security batch done 2026-11-18 (main PR 108; Expo
  enhanced push security on and verified: the 2026-11-18 10am run delivered
  with the access token). Client
  batch done 2026-11-18 on native/1.4, OTA to 1.4 the same day (first
  publish rolled back: Delete froze on moment detail; fixed with a confirm
  host per modal screen, a bug build 12 already had as a silent no-op): drafts can't be
  wiped by pre-filled captures (being re-tested on TestFlight), app lock can't lock you out, sign-out
  clears every on-device record, library read once, smaller play-count
  store, calendar windowed, whole-library queries paged, film restores
  the song on every exit and loads fewer videos, 10 more components
  under the React Compiler (97 compiled). Old PostHog tap events left as
  they are (owner's call). Next: 1.4.1 native items (plus the "…" menu as the same native
  iOS menu as long-press, Josh 2026-11-18), then code quality.
- [x] UI consistency pass (2026-11-18), from a code inventory of every
  surface plus the new Maestro moment-actions flow (`.maestro/actions.yaml`,
  run locally with `scripts/e2e-local.sh actions` before each OTA): add to
  album applies as you tap, sheets wait for the previous one to close,
  every loading screen has a way out, one ✕ on the left to leave a task,
  confirms in one house style, long-presses open the native menu, Edit
  moment asks before discarding, deleting a moment stops its song. OTA to
  1.4 the same day (group 420e532c), checked by Josh on TestFlight; the "…"
  as a native menu goes in 1.4.1.
- [x] **Sharing and social review with Josh** (2026-11-18; private notes
  and numbers in `.claude/reviews/2026-11-18-sharing.md`). Finding: sharing
  is built well ahead of use (direct sends and shared albums essentially
  unused; links the only real use). **Decided (Josh): sharing is intimate,
  not a social feed. The one thing to make excellent is sending a moment to
  the person who was there.** Friends inbox, albums and weddings stay but
  stop growing. Share stays its own button on moment detail (revisit later).
- [ ] Sharing work, in order (decided 2026-11-18):
  - **First: a shared view.** Everyone but the owner reads a moment through
    one function that returns only what the owner shares (today recipients
    read the moments table directly, so no field can be hidden and the link
    token can be forwarded). Step 1 the app reads through it (OTA + 1.4.1);
    step 2, after the min-build raise, the table becomes owner-only (with
    DB-2). New sharing features read through it from day one.
    *Step 1 built 2026-11-19 (migration `20261119000000_shared_view`, ships
    through CI; JS in 1.4.1):* `moment_view_for` shapes every non-owner read
    (no place, people or link token; linked-media ids blanked);
    `get_moment_view` (detail for a moment you don't own) and
    `get_shared_with_me` (the inbox) are new; the album RPC and both /m/ link
    RPCs return the shaped fields under their old keys (location now null).
    App: `lib/momentView.ts`; non-owners get no Share button, link, card or
    album row. Old builds still read the table directly until step 2.
  - **Person picker** *(built 2026-11-19, JS in 1.4.1; review in
    `.claude/reviews/2026-11-19-friend-pickers.md`)*: one
    `components/PersonPicker.tsx` (inline: 5 rows, search past 8, "Show all"
    opens the full list in the sheet; list: virtualized with search) and a
    shared `Avatar`. Used by the share sheet's "Send to a person" (recent
    sends first, then A–Z), the Friends screen, album members and
    Rediscover's People. Friends are one React Query cache
    (`hooks/useFriends.ts`); `fetchFriends` pages in a stable order with no
    500 cut, looks profiles up 100 ids at a time and throws instead of
    showing "Unknown"; a reverse-pair duplicate shows once; a failed album
    member load shows an error. "Who was there" suggests past names and
    friends' names ignoring case and reuses the existing spelling.
    Migration `20261119120000_friendship_pair_unique` (one row per pair,
    removes existing reverse duplicates) and the matching
    accept-friend-invite change are written, **not applied**. Held for the
    sharing design: linking a name to a friend's account, a "Was there"
    section in the picker, telling a friend they were named.
  - Retire the pre-occasions album guest form (`/c/{code}/contribute`, its
    flag and edge function); switched off for every album 2026-11-18 (main PR 109).
  - The /m/ link page as the hero: opens the app (universal links, 1.4.1),
    "Open in app" / "Get the app" otherwise; the share card gets a small
    link or QR; occasion pages point to the app.
  - What travels with a share: no GPS or people's names by default; only
    the owner can pass a moment on. *(Built with the shared view, step 1.)*
  - Friend links rotate on unfriend, which also unsends past shares.
  - Albums: unshare, new invite code, and on leaving, choose whether your
    moments go with you.
  - "Keep this": save a moment someone sent you into your own journal.
  - Analytics: record which share option was used.
  - **Built 2026-11-20; server live 2026-11-21 (PRs 118, 119, 120 merged,
    migrations applied, notify-social deployed, link page live):**
    who was there linked to friends (`moment_people_links`, owner-only,
    unfriend drops links; PeopleInput friend suggestions with @username,
    "Who is 'Sam'?" to link a chip, Rediscover People grouped by the real
    person, "Was there" first in Send to a person). **Album invites** from the
    friend picker (PR 119: `collection_friend_invites`, owner-only invite of
    accepted friends into a shared album, push "<Name> invited you to an
    album", Join / Not now at the top of Albums → Shared; the inviter can't
    see who said Not now, and Not now sticks). **/m/ link page as the hero**
    (PR 118). **DB-2** written on `db/db-2`. Its two blockers are handled
    (2026-11-23, PR 122 + OTA): album covers in the app read through
    `get_album_artworks` and the web album pages (`/c/`, contribute hub,
    polling route, and the link preview via PR 123) through
    `get_public_album_moments` by invite code, each
    returning only what its screen shows; both fall back to the old direct
    read until the migration is applied. DB-2 itself is live
    (2026-11-23): min-build 16, then PR 128.
  - **Who was there → friends (right after 1.4.1, over the air; decided
    2026-11-19):** typing a name suggests matching friends (photo, name,
    @username, so two Sams are told apart) and past names, plus "Add 'Sam'
    as a name". Picking a friend links the name to their account in its
    own table, private to the owner (Sam is never told unless sent the
    moment). Rediscover People groups by the real person; the share
    picker puts "Was there" first. Old moments stay text (link from Edit);
    unfriending keeps the text and drops the link.
  - Later, if direct sends get used: album activity pushes; "the people who
    were there" as 1.5's social bet.
- [x] DB-2 (RLS hardening step 2). **Done 2026-11-23:** min_supported_build raised to 16 (production and staging), DB-2 applied (PR 128, `20261124000000_db2_owner_only.sql`) after `supabase/tests/db2_checks.sql` passed on staging.
- [ ] Database hygiene from the Supabase advisors (2026-11-17): ~~pin the
  search_path on the four occasion slug/song functions~~ (done 2026-11-18),
  ~~recheck why `get_public_profiles` is callable without signing in~~
  (checked 2026-11-23: kept on purpose; the signed-out web album page needs
  the owner's name, it returns only id, name, avatar and username for ids
  you already have, and ids can't be guessed), move `pg_trgm` out of public. (Leaked-password protection needs the Pro plan:
  Authentication → Providers → Email.)
- [x] Weekly Health green again (2026-11-30): it had failed since 2026-10-26
  because Supabase renamed its SECURITY DEFINER lint (new cache keys), so
  the accepted RPCs looked new. `scripts/advisors-baseline.json` now lists
  them, including the five the signed-out web pages call. The moment-photos
  write policies, worded differently on production and staging, are the
  same on both again (`20261130120000_photo_policies_align`).

## What makes it an 11/10 (Josh, 2026-11-17)

Josh's list, in his order. Use it to judge what goes into each phase.

1. **Dialed-in suggestions for songs, photos and moments**, so logging is
   easy and intuitive. (Last week, From before and the on-device AI are
   the start.)
2. **Incredible presentation of a moment.** The moment film is the start;
   it may eventually mean real video editing.
3. **Song suggestions and recommendations from your taste**, maybe.
4. **Good summaries and insights** drawn from logged moments and music
   data (Year in review is the start).
5. **Incredible, beautiful output:** export, a printed book, printables,
   sharing.

Claude's additions, for Josh to accept or cut:

6. **The song brings the memory back.** When a song you've logged plays,
   its moment is there: on the now-playing screen in the app, a widget, a
   Live Activity. Of everything here, this is the most distinctive: the
   app is closed when most listening happens, so first find out what iOS
   allows here.
7. **Capture in three seconds, from anywhere:** Lock Screen, Control
   Center, Action button, Siri/Shortcuts ("save this song"), the
   share sheet, Shazam. Write later, from a gentle "finish this one".
8. **It lasts decades.** Your journal outlives phones and this app:
   reliable backup, a full export you can read without the app (PDF plus
   photos and data), and linked photos that survive a library cleanup.
   People only pour years into something they trust to keep.
   Josh: this includes account security and data protection, without
   pretending to be SOC 2. Today the operator can read every reflection in
   the database, which may matter eventually. Options, roughly in cost
   order: a written promise and audit log for operator access; then
   client-side encryption of the reflection text (key in iCloud Keychain).
   That has a price: server-side search, `/m/` links and push text could no
   longer read the words, so decide what stays readable first.
9. **Craft you can feel:** haptics, motion, sound, and speed, everywhere.
   Every screen opens instantly, nothing jumps, and the song is always a
   tap from playing.
10. **The people who were there.** A shared moment collects each person's
    side of the same night (your words, their photos), without becoming a
    social feed. Josh tried this once (tagging and reactions, since
    retired) and it wasn't executed well; a new attempt starts from why.

More ideas (Claude, 2026-11-17). Josh liked Journaling Suggestions, the
part of the song, and CarPlay/Siri capture, plus voice entries (recordings
or on-device speech to text, already under Phase 2):

- **Apple's Journaling Suggestions** (`JournalingSuggestions`, iOS 17.2+):
  the system picker Apple's Journal uses, offering songs, photos, places,
  workouts and people from the user's day with their consent. Feeds point 1
  directly; needs an entitlement, and the picker is Apple's UI.
- **The part of the song.** Save where in the song the moment lives ("the
  bridge at 2:41"); playback starts there. Cheap and very personal.
- **CarPlay and Siri capture.** Driving is when songs hit hardest; "Hey
  Siri, save this song" while the screen is off.
- **Calendar context on device** (EventKit): "at Sam's wedding" suggested
  from the event that day, like weather and place are now.
- **Letters to later:** a moment sealed until a date you pick, resurfaced
  then.
- **A memory on the Home Screen:** a widget that shows one moment a day,
  artwork and a line of your words, opening straight into the film.

"WOW" ideas (Claude and Josh, 2026-11-17). Keep these; Josh liked them all.
The starred ones bring the app to you, which serves the north star:

- ★ **Your life as a radio show.** A station of your moments in date order,
  with your own words between songs (a voice memo, or the reflection read
  aloud): "Summer 2019, Big Sur…", then Holocene. For long drives.
- ★ **Places that play.** Pass the spot where you logged a moment: "You
  were here in 2021. This was playing." On device, with iOS region
  monitoring (about 20 places at once, so the strongest ones). The most
  realistic form of "the song brings the memory back", since iOS won't
  tell the app what's playing in the background.
- ★ **Your eras.** The app finds the periods on its own ("Your Bon Iver
  era, spring 2019 to winter 2020", "The Lisbon summer") with a title, a
  cover from your photos and the songs that defined them: a table of
  contents for your life. The era clustering from the Music Memory
  Engine, done on device without the questionnaire.
- **A film cut to the beat.** The moment film cuts on the song's beats
  (beat detection on the 30-second preview, on device), and photos move
  with its energy. Looks professionally edited, with no editing.
- **Trip mode.** "I'm going somewhere" collects what you played and the
  photos you took; home again, a finished trip film and a draft moment
  per day, waiting for your words.
- **One song across the years.** A song logged more than once gets a page
  of every moment with it over the years, and hearing it again adds the
  next chapter.
- **The album of your year, as a real object.** A vinyl-style sleeve: a
  cover from your photos, your moments as the tracklist, your words as
  liner notes, and an NFC tag or code that plays the year. Pressing the
  songs themselves needs licences, so the object is the sleeve and the
  code.
- **Your past self's voice.** A voice memo from the time plays over the
  intro when you reopen the moment years later (pairs with "the part of
  the song").
- **Live Photos and wallpapers.** Export the moment film as a Live Photo
  for the Lock Screen; the memory moves when pressed.
- **A Soundtracks code** (Josh's idea). Our own scannable mark for a
  moment, in the spirit of a scannable music code but ours in look,
  for example a strip drawn from the song's own waveform. It goes on share
  cards, prints, the year sleeve and stickers, and opens `/m/`. The
  no-app recipient must still get there: either a styled QR code the
  stock Camera reads, or the custom mark plus a short URL under it. Each
  code maps to the moment's existing share token.

## Where things stand (2026-12-16)

- **Released (2026-12-16):** 1.5.0 build 24 is live on the App Store and
  `native/1.5` is merged into `main`; OTAs for build 24 come from `main`.
  Its first OTA (`09aa61fa`, 2026-12-16) carried the systems-design fixes,
  password reset / Change password, and sharing in from YouTube Music,
  YouTube and `spotify.link`. Build 16 is frozen at OTA `0e5f8977`.
- **Android:** phase A runs on the emulator (`android/phase-a`): theme and
  dark mode, platform copy, back button, Now playing from any app through
  Notification access (`modules/media-sessions`). Native theme config and
  the splash fix are on `android/phase-a-config`. Not yet: Apple sign-in on
  Android, shared photos, quiet-hours channel, Play/Firebase accounts.
- **Clean pass (`design/clean-pass`, 2026-12-16, JS only):** rows lose
  their cover light ("colour lives inside shapes; the page is paper"), and
  the three tabs get one collapsing large-title header (`TabScreen`).
  Then the owner's picks from the mocks: the 3+2 header (month label over a
  paper fade, Jump to a month, actions floating on discs on a small scroll
  up), song colours in crisp shapes (calendar days with split cells and an
  ink today ring, the progress line, the share card's mat and band; rules in
  `lib/coverColor.ts`), Your year in colour (from a calendar month's title,
  with a share card) and long-press a calendar day to peek.
- **Chips retired (`design/chips`, 2026-12-16, JS only):** short picks are words (`WordPicker`), long lists are check rows (`CheckRow`), Jump to is a 12-month grid (`MonthGrid`); design-lint rejects `<Chip`.
- **Shipped (2026-12-16):** the clean pass and chips went to build 24 in one
  OTA (`27626445`, from `main` b34ef67). All E2E flows passed first.
- **Parked, with the next step:**
  - SwiftUI moment page trial (`native/swiftui-trial`): install on a phone
    (needs a cable), then keep or drop.
  - Android: the not-yet list above; branches pushed, nothing in flight.
  - Spotify sign-in: back on (`SPOTIFY_SIGN_IN` in
    `lib/listeningService.ts`) once the owner's Premium is renewed.
  - Watch: one unreproduced report of the Journal not taking taps after
    returning from a moment with a preview playing.
  - Ideas: song colours in the Jump to grid; the two-colour share card on
    covers that really have two colours.

### Earlier (2026-12-03)

- **Store:** 1.4.1 (build 16) live, OTAs from `main`. **1.5.0 build 21**
  (runtime `5f681df2…`) is on TestFlight and passed Josh's device checks,
  but Josh held submission until the UX/UI pass was done.
- **The frame (build 22, `design/frame` → `native/1.5`, 2026-12-02/03):**
  every screen reviewed against Apple Journal, Day One, Apple Music, Retro,
  Threads and the HIG, and rebuilt where it fell short: the system tab bar
  (Liquid Glass on iOS 26) with capture as its trailing circle and the mini
  player as its bottom accessory; one SF Symbols family; the Journal's
  serif months and day column; capture's glass toolbar (prompts in it,
  details read in the entry, "More ways to start" instead of holding +);
  song search (capsule field, top result, list above the keyboard); You,
  Insights and Rediscover as pages, not settings rows; real glass buttons;
  the dashed "Add the first song" album; grouped Settings; Apple first on
  sign-in; one link-error pattern. Same native fingerprint as build 21: no
  new native code, but it ships as build 22 so the reviewed binary carries
  it. Not seen yet: onboarding (needs a fresh account) and the pre-iOS 26
  fallbacks (the classic tab bar and the floating mini player).
- **Submitted (2026-12-08):** 1.5.0 build 23 (build 22 had bundled before
  the last fix) is in App Review.
- **Found while making the 1.5 screenshots (2026-12-08, `fix/glass-legible`,
  JS only):** over a moment's photo hero the glass buttons nearly vanished
  and the status bar stayed dark. Glass buttons now carry a paper tint with
  an ink icon (`glass`/`onGlass` tokens), and the status bar turns light
  while the hero is under it (`lib/heroStatusBar.ts`: the moment is a
  transparentModal, so the screen underneath has to carry the style).
  Capture's writing didn't grow: the field is uncontrolled (the RN crash
  workaround from October) and stayed at its minimum height, so every line
  past the third was hidden while typing (past the sixth in 1.4, whose
  minimum was taller). The text was always saved. An unseen copy of the
  writing now sets the height. And a failed profile refresh (opening You on
  a bad connection, or the read-back after a profile edit) wiped the
  loaded profile, so You read "Add your name" with no photo or friend link
  until the next good fetch; a refresh now keeps what's loaded.
- **App Store screenshots for 1.5** (2026-12-08, `docs/app-store/screenshots`):
  all nine retaken on the redesign except Year in review. Song search
  replaces the "Start from" frame, Insights is the page itself, and the
  widget frame keeps its card over the new capture.
- **Small fixes for build 24** (2026-12-08): capture shows "Listening…" in
  the song block instead of a line that pushed the writing down;
  Rediscover's "From <month>" prefers months with two or more moments but
  rotates through all of them until there are four (`lib/rewindMonth.ts`),
  and a one-moment month is a single wide card, not a shelf of one; Journal
  rows' cover light is centered behind the cover and title instead of hard
  against the left edge (the playing row keeps the side light). "Closing a moment stops the song" was the
  simulator's 30-second preview ending, not a bug.
- **Retention diagnosis and first-run signals** (2026-12-08). Of 86 people,
  41 never saved a moment, 35 saved on one day only and 10 wrote on two or
  more days (mostly the first friends-and-family cohort). Fixes and
  measurement for build 24:
  - Song search no longer dead-ends when Apple Music access is denied: it
    searches the iTunes catalog instead (no permission, same songs and ids,
    previews still play). Before, it showed a full screen saying "Music
    access is required" with only a Settings button.
  - New events, never with anyone's words: `music_access_result`,
    `capture_abandoned` (song/reflection/photos held, time open, the draft
    choice), `moment_save_failed` (a coarse kind, `errorKind()` in
    `lib/errors.ts`), `notification_opened` (type and source),
    `onboarding_capture_skipped`, and `moment_created` for onboarding's two
    saves, which never sent it. `song_searched` says which catalog answered.
  - Measure: new signups who save in their first session, and how many
    deny Apple Music.
- **Not only Apple Music** (2026-12-08, build 24). Onboarding asks "What do
  you listen on?" (Apple Music, Spotify, YouTube Music, Amazon Music, Tidal,
  Something else; `app/onboarding/listen.tsx`, after the promise). Kept on the
  phone per account (`lib/listeningServiceStore.ts`), changed in You → Music
  service, which now lists all six. Only an Apple Music listener is asked for
  Music access (in onboarding, with the reason on screen); everyone else
  searches the open iTunes catalog with no prompt, hears previews unless they
  already allowed Music, and gets "Open in <service>" on a moment (a search
  link, or the song itself for Apple Music and Spotify ids; checked by hand
  2026-12-08). Spotify sign-in is off everywhere (`SPOTIFY_SIGN_IN`): Spotify's
  Personal tier serves five allowlisted accounts and needs the owner to have
  Premium (lapsed 2026-12-08); Business needs a registered company
  (deferred). No one on production was connected to Spotify. Spotify
  fixes: search asks for 10 results (Spotify's new cap; 20 failed every
  search), and Premium reads as unknown now that `/me` has no `product`.
  Events: `listening_service_chosen` (+ person property
  `listening_service`), `song_opened_in`.
- **Screen recordings** (build 24, native: `@posthog/react-native-plugin`
  3.0, posthog-react-native 4.90). All text and every image masked, system
  pickers masked, no console or network logs. They start only once
  recording is on in the PostHog project. Privacy policy updated; the App
  Store privacy label needs "Product Interaction" checked for it.
  **OTA to build 24 (2026-12-09):** recordings are opt-in (Settings →
  Privacy → "Share screen recordings", off by default, per account on the
  device; `components/ReplayController.tsx`, `lib/replayConsent.ts`) and
  pause behind the app lock; maps and Photos videos are wrapped in
  `PostHogMaskView`; screen events name the route pattern, never the path
  or its params (`lib/screenEvent.ts`); the native SDK no longer sends the
  push token or its own notification taps. Playback, search, now-playing,
  Spotify links and Your day never ask for Apple Music access before the
  account's music service is read, and only Apple Music listeners (or
  accounts that never answered) are asked.
- **Next, in order:** build 24 from `native/1.5` and submit it with the new
  screenshots (Josh pulled 23 to swap them).

## Where things stood (2026-11-26)

- **Store:** 1.4.1 (build 16) live since 2026-11-23, with OTAs from `main`
  (by hand, `scripts/publish-ota.sh`). The min-build gate is 16 on
  production and staging (2026-11-23), and DB-2
  (`20261124000000_db2_owner_only`) is live on both.
- **1.5:** 1.5.0 build 20 is on TestFlight (2026-11-24, a Mac build from
  `native/1.5`, runtime `c6d38937…`). Build 18 was rejected (ITMS-90626:
  "Apple" in App Intent text); build 19 was a 1.4.1 build by mistake. The
  server side is live on production and staging: migrations
  `20261124120000_voice_entries`, `20261125000000_capture_keys`,
  `20261126000000_capture_source_your_day`; edge functions `capture-key`
  and `quick-capture`; delete-account v14 clears `moment-voice`.
- **Needs a check on a phone (build 20):** the Memory widget (small,
  medium, Lock Screen; light, dark, tinted), Siri "Save this song"
  (unlocked and locked), voice recording and the voice in the film, and
  Your day.
- **Next, in order:** Josh's pass on build 20 → the audit fixes → build 21
  (tinted widget artwork, Siri replies, Your day picker robustness, widget
  artwork at 512 px, podspec cleanup) → the App Store privacy label adds
  Audio Data → submission. EAS cloud builds return 2026-12-01.

## Where things stood (2026-11-20)

- **Email sign-up lands signed in (2026-12-16):** prod auto-confirms emails,
  but sign-up signed new users back out and told them to wait for a
  confirmation link that was never sent; 4 of 13 email sign-ups since June
  left there, unidentified in PostHog. Sign-up now keeps its session and goes
  to onboarding like Apple (the banner stays only if confirmation is turned
  on). JS-only, for an OTA to build 16 and 1.5.

- **Fixes from the systems-design review (2026-12-15):** editing a shared
  moment (and Copy link) uploads full-size originals; delete cleans up from
  the deleted row; edits reach Journal rows past the first page; queued saves
  keep their capture time and report album failures; repeated timeouts back
  off; app lock fails closed. On `native/1.5` (PRs 162/163, plus cleanup) and
  ported to `main` for build 16. 1.5 (build 24) submitted for review 2026-12-15.

- **Streak milestones retired (2026-12-04):** no streak pushes from
  `send-notifications`, the switch is gone from Notifications, and the
  celebration screen promises only what's sent (anniversaries, Last week,
  at most one a day). A streak counts the days you didn't write.

- **Store:** 1.4.0 (build 12) live since 2026-11-19, with OTAs from `main`
  (blank-Journal fix 73bdcb83). **1.4.1 (build 16) submitted to App Review
  2026-11-20** from `native/1.4.1`, new 6.3" screenshots with photos.
- **On build 16 by OTA (TestFlight until approval):** three tabs with
  Yours / Shared, You behind the avatar, Insights (artists, people, moods,
  songs you keep coming back to), your soundtrack with a person, swipe
  between moments, song details saved at capture, account-switch and album
  fixes, the color/fill fix. Last group 80d8fd23.
- **Server (prod):** shared view (step 1), friendship pair index, push
  logging, song-metadata columns + backfill (184 of 207 moments).
- **Next, in order:** 1.4.1 approved → merge `native/1.4.1` into `main` →
  raise min-build to 16 (Josh's go) → DB-2 (moments owner-only, shared view
  step 2) → who-was-there linked to friends → Insights: when you write, then
  eras v2, what resonates (genres/periods) → the rest of sharing (link page
  as hero, friend link rotation, album basics, Keep this, share analytics)
  → retire the guest-form code. 1.5 (native): memory widget, Lock Screen
  capture, offline saves (exact second from Now Playing dropped 2026-11-23). EAS cloud builds
  return 2026-12-01.
- **PostHog identity (2026-12-17):** the auth listener reset PostHog on every
  launch with nobody signed in, so each new install became two people (the
  install, then the sign-up and first moment) and app_env dropped off about
  half of all events until the next cold launch. Now `syncAnalyticsIdentity()`
  (`lib/posthog.ts`, rule in `lib/analyticsIdentity.ts`) resets only when PostHog
  holds a different signed-in person, and registers app_env again after.
  Install-to-first-moment funnels are only trustworthy from this OTA on.
- **Upload retries (2026-11-25):** a photo upload that hits a dropped
  connection or a storage 408/429/5xx is sent up to twice more
  (`lib/uploadRetry.ts`). A new user lost their second onboarding moment to
  one dropped thumbnail request (Sentry REACT-NATIVE-1M/1N). OTA-able.
- **Growth (2026-11-20):** goal ~100 active users, free channels first
  (short video, Apple featuring nomination, App Store keywords, a few Reddit
  builder posts). Short-video pipeline built: `scripts/video/make.py` records
  the app on the simulator with sample moments and renders 9:16 clips with
  headlines and an end card (`marketing/videos/README.md`). Posting stays
  manual or via Buffer; songs are added from each platform's sound library.

## Where things stood (2026-11-17)

- **1.3.1 (build 10) is live** on the App Store: the "Pressed S" icon and
  the Phase 1 look as a store build. 1.3.0 (build 9) went out 2026-11-13.
- **1.4.0 (build 12) is cut and in TestFlight** (2026-11-17, from
  `native/1.4` at `1f0c3c0`; built locally with `eas build --local`, uploaded
  with `eas submit` using the stored API key): Expo SDK 58, Face ID lock,
  PDF export, SF Symbols, React Compiler, working Control Center controls,
  Last week, From before, on-device AI, linked photos and video, the moment
  film, the iOS context menu, notification choices. Device-verified on
  Josh's iOS 27.2 phone; an iPhone SE / iOS 18.3 simulator pass is done.
  Next: Josh on the TestFlight build over his App Store app (the
  production variant: Apple Sign-In, `soundtracks://`, widgets), internal
  testers (invited 2026-11-17), then screenshots and App Review with the
  What's New in `docs/app-store/whats-new-1.4.md`. Screenshots for 1.4
  are done (2026-11-17, `docs/app-store/screenshots/` at 6.9" and in
  `6.3-inch/`, the required size): Journal, a moment, Hold + (Start from),
  capture, the widget (unchanged), Rediscover's On this day (two demo
  anniversaries moved to the day for the shot, then put back), Year in
  review, dark. `scripts/frame-screenshots.py` now writes both sizes. A
  film shot needs photos on the demo account. App Review signs in as
  founder@, which now holds a copy of the demo account's 8 moments.
  First OTA to 1.4 (2026-11-17, Josh's go): From before's "Picks" label,
  published by hand from `native/1.4` (`eas update --branch production
  --environment production --platform ios`, `EXPO_PUBLIC_APP_ENV=production`,
  local `.env` set aside) to runtime `233cbaf8…`, which only build 12 has;
  the promote workflow can't do this before 1.4 is live on the App Store.
- [ ] Sentry source maps for OTA bundles are broken on SDK 58:
  `sentry-expo-upload-sourcemaps` can't find `@expo/env`, and `expo export`
  needs `--source-maps`. The promote workflow's upload step will fail
  quietly (continue-on-error) once 1.4 is on main; fix before then. Merge `native/1.4` into
  `main` only once 1.4 is approved and out, so OTAs keep reaching 1.3.1
  until then. Josh's moments are consolidated (2026-11-17): founder@'s 27
  moments and its College and Footy albums moved to his personal account
  (photo files copied into his folder by a one-off script he ran with a
  temporary key, then the old copies deleted); 9 test moments deleted.
  founder@ stays as an empty account (support address, second account for
  sharing tests). When 1.4 is live, the privacy page's "we plan to add an
  export feature" should mention the PDF export.
- **Live over the air on 1.3.1** (Promote to Production, `956aa3e`): the
  design sweep (one set of shared components everywhere), the moment
  resume fix, the Share card screen, ordered photos, and the data
  freshness fixes (screens refresh when the app returns from the
  background).
- **On `main`, not promoted yet:** Edit moment opens full screen. It was
  pushed over the moment overlay, so iOS showed it as a page-sheet card
  (found in the 1.4 dark-mode pass).
- **Large text (2026-11-16):** checked at XXXL and AX3. Fixed: the inline
  screen title (cap 1.5x) and tab labels (cap 1.2x) no longer truncate;
  list rows stack their detail under the label and drop line limits at
  accessibility sizes; avatar initials stay inside their circles; the You
  Albums header wraps instead of colliding.
- **Usage (prod, test accounts excluded):** 82 users; 3 created a moment in
  the last 30 days, 6 in the last 90. 0 occasions. Retention, not
  activation, is still the bottleneck; Phase 2 ("Pull") is aimed at it.
- **Staging is paused** (Supabase free plan), so the beta (Soundtracks β)
  can't run and E2E Smoke runs against production with
  `e2e@soundtracks.test` (see `DEPLOY.md`). Restore staging and dispatch
  with `backend=staging` to go back.

## Now

### Ship 1.2.0
- [x] App Review approval → released (automatic release, 2026-10).
- [x] Watched through 1.3.0/1.3.1; superseded by the 1.3.x releases.

### Next native build (1.4)
Each item below changes the native build (the fingerprint), so they ship
together in one App Store version, not over the air. They're built on the
long-lived branch `native/1.4` and merged to `main` only when the 1.4 build
is cut: merging earlier would stop every OTA from reaching 1.3.1.
- [x] React Compiler (2026-11-16): `experiments.reactCompiler` +
  `babel-plugin-react-compiler`. 77 components/hooks compile; 65 are skipped
  and run as before (`node scripts/react-compiler-check.js` lists why:
  try/finally and throw-in-try the compiler can't lower yet, Reanimated
  `.value` writes, refs read in render). Follow-up: move shared values to
  `.get()/.set()` and fix the ref reads so those compile too.
- [x] SF Symbols (2026-11-16): `expo-symbols` behind one `components/Icon`
  (Ionicons names kept, mapped in `lib/iconSymbols.ts`, Ionicons on Android),
  sized to the old glyphs and scaling with text size up to 1.3x; every direct
  Ionicons use replaced, and design-lint now rejects new ones.
  Dark-mode pass on the 1.4 simulator build (2026-11-16): icons, sheets
  and screens read correctly; Place moved to `mappin.and.ellipse` (the bare
  `mappin` was lighter than its neighbours). Mood's face draws filled on
  iOS 26 whichever face symbol is used; left as is.
- [x] Face ID app lock (2026-11-16): Settings → Privacy → Lock with Face ID
  (`expo-local-authentication`; Touch ID or the passcode where there's no
  Face ID). Off by default, per device; turning it on or off asks first.
  Locks on launch and after a minute in the background (a quick trip to
  the music app doesn't count), and covers the app switcher snapshot. The
  cover is a react-native-screens `FullWindowOverlay`, kept mounted and
  remounted on foreground and route changes so it sits above native modals
  (`contexts/AppLockContext.tsx`, rules in `lib/appLock.ts`, tested).
  Verified on a local simulator build: on/off, cold-start lock, failed
  face, cancel then retry, the grace period, and the lock over an open
  moment.
- [x] **Last week** (1.4, built 2026-11-17, works on Josh's phone): the
  week just ended, handed back as material for moments. Josh's calls: no
  modal on open; a ruled row at the top of the Journal from Sunday 6pm,
  staying all week (using it doesn't clear it, only the next week or its
  ✕); named "Last week". The screen (pushed, so capture stacks on top and
  returns there) lists each day newest first: songs added (an album add is
  one row), played a lot (weekly counts from an on-device snapshot of play
  counts taken the first time the app opens each week; lifetime counts the
  first week), streamed (Apple Music's recently played via MusicKit, new
  `getRecentlyPlayed`, logged with when each song first appeared since iOS
  gives no dates), and that day's camera photos (no screenshots). A song
  opens capture filled in; a saved one shows "Saved" and opens its moment;
  a photo starts a moment with it, and either is dated when it happened
  (added, last played, first seen, or taken). Capture offers "Photos from Saturday",
  nothing attached until tapped, behind a switch on the Photos and music
  screen while Josh decides. Asks for library + photos access once, never
  again after a no. All on device; only the "Saved" check reads moments.
  `lib/lastWeek.ts` (tested), `lib/lastWeekData.ts`, `hooks/useLastWeek.ts`,
  `components/LastWeekRow.tsx`, `app/last-week.tsx`,
  `components/DayPhotosSuggestion.tsx`. Native: `getRecentlyPlayed`,
  `libraryAccessStatus`, album fields on library songs.
- [x] Polish from Josh's pass (2026-11-17): long-pressing a moment now
  uses the iOS context menu (the card lifts, the page blurs, Edit and
  Delete attach to it; `modules/context-menu`, a UIContextMenuInteraction
  around the card, actions reported after the menu closes so Delete's
  confirm can present; builds without it keep MomentActionMenu). The film
  cross-fades without the dip to black: each item is a layer keyed by its
  index (the outgoing one is never remounted, a video keeps its last
  frame), the items either side load ahead invisibly, and a fade waits up
  to 600ms for the new picture. The Journal's search icon is gone (it only
  opened Rediscover's search). Data: 21 moments from Feb–Aug 2026 stored
  their artwork as an embedded PNG (avg 2.5 MB, in every timeline fetch);
  backfilled to Apple's artwork links on production (2026-11-17, Josh's
  go; 20 matched, "DO IT" isn't in the catalog and shows the placeholder).
  Then: check-in days became a quick pick ("Days · Every day", weekdays
  with checkmarks, like Repeat in Clock) after a row of day chips looked
  wrong; a one-time hint over the + ("Hold + for Last week, From before
  and more", `components/CaptureHint.tsx`, once per device, gone after the
  first long-press); a linked video on someone else's moment shows a video
  icon, not play, and the film says it stays in its owner's Photos. (Then,
  on Josh's call: someone else's linked videos are left out entirely,
  `withoutOthersVideos`.) From the iPhone SE / iOS 18.3 pass (everything
  runs; native menu, film, capture menu fine): the Start from sheet's rows
  are inset like other sheets (icons sat on the screen edge), and the
  Journal shows one offer at a time (the check-in offer waits while Last
  week's ask is up; on an SE the two filled the first screen).
- [x] Notification choices (built 2026-11-17; Josh: "why not just do it
  now"). Settings → Notifications is its own screen
  (`app/notification-settings.tsx`) with three groups instead of five
  switches: **Your check-in** (the daily check-in, now with days as well as
  a time; streak milestones), **Things coming back** (On this day, random
  memories, and a new local "Last week is ready" on Sunday at 6pm, only
  for a week that has songs or photos), and **From friends** (shares and
  new friends; "Quiet at night" sends them silently 10pm–8am, never
  dropped). **How often** (daily / a few times a week, the default /
  weekly / off) spaces memories coming back 1, 3 or 7 days apart; Off
  stops every server push except friends'. Random memories now come
  whenever the spacing allows (a moment at least a month old, opening the
  memory card), not only on Mondays. Retired (principle 3, never notify
  about absence): streak reminders, "still there?", the day-7/14 "we miss
  you" pushes, and the Tue/Thu journal prompts (the check-in, which people
  choose, replaces them). Server: migration
  `20261117120000_notification_choices.sql` (`notif_frequency`,
  `notif_social`, `notif_quiet_hours`, `notif_last_week`,
  `last_notified_at`), `send-notifications` (tested),
  `_shared/socialPush.ts` (tested) in `notify-social` and
  `accept-friend-invite`. The server half is live on production since
  2026-11-17 (PR #107, merged to main on Josh's go; CI ran the migration
  and deployed the three functions), so 1.3.1 users get it too (their old
  streak and prompt switches now do nothing); the screen ships with 1.4. Local: `lib/dailyCheckIn.ts` (days, tested),
  `lib/lastWeekReady.ts` (tested).
- [x] Photos ↔ music prototype (built 2026-11-16; became Last week and From before):
  `getLibrarySongs` in the NowPlaying module (`dateAdded`, play count,
  last played) + `expo-media-library` photo counts for ±3 days. Hidden
  screen: long-press the version line in Settings. It shows how many songs
  were added on bulk days (syncs/imports, which would make `dateAdded`
  useless) and the top pairings ("You added Holocene June 3, 2019, the week
  of these 14 photos."). `lib/libraryMoments.ts` (tested),
  `app/dev/library.tsx`. Runs on the simulator (0 songs there); the real
  answer needs a real library.
  **Result on Josh's phone (2026-11-17): the idea works ("real cool").**
  591 songs; 138 (23%) on three bulk days, correctly left out. The best
  pairing was a trip: songs added Aug 8, 2024 with 70 photos of that week.
  What to fix before this becomes a feature:
  - Adding an album gives every song the same date, so the list repeats
    one week's photos for each track. Group by add date: one pairing per
    day, led by its most played song ("and 6 more you added that day").
  - 60 of 60 songs "had photos that week": a ±3 day window always finds
    some. Score the week against Josh's usual photo count, so a trip (70
    photos) beats an ordinary week, and narrow the window.
  - Dates aren't always right: "added" isn't "first heard", and saved or
    received images carry the save date. Count only camera photos (skip
    screenshots and saved images) and word it as a nudge, not a fact.
- [x] Local builds on Xcode 27 (2026-11-16): `plugins/withPodsMinDeploymentTarget`
  lifts pods below iOS 15 (Xcode 27 refuses them) in the Podfile, so
  `eas build --local` and local simulator builds work while EAS's free
  builds are used up. Prebuild with `--clean` (apple-targets fails to
  update an existing project) and run CocoaPods with a UTF-8 locale.
- [x] UIScene lifecycle (2026-11-16; launches on Josh's iOS 27.2 phone;
  on the simulator a cold-start widget link, a warm link and the Face ID
  background lock all work):
  iOS 27 won't launch an app built with the iOS 27 SDK that still makes
  its window in `didFinishLaunching` (the first Xcode 27 device build
  crashed on open). `plugins/withSceneLifecycle` adds a `SceneDelegate`
  and the scene manifest, and forwards cold-start and warm URLs and user
  activities back through the AppDelegate so Linking, the widgets, the
  share extension and the auth confirm link behave as before. Any 1.4
  build made with Xcode 27 needs this. It mirrors Expo SDK 58's own
  `ExpoAppSceneDelegate` (55–57 still don't use scenes) and is deleted by
  the SDK upgrade below.
- [x] Control Center / Lock Screen controls open the capture screen
  (2026-11-17, verified on Josh's phone, app running and fully closed):
  tapping "Capture a song" did nothing, in the store app too. The phone's
  log showed iOS running the intent inside the widget extension and
  dropping the `OpenURLIntent`. The intents now sit in
  `targets/widget/_shared` (built into the app as well) with
  `openAppWhenRun`; iOS still drops a returned `OpenURLIntent`, so the app
  opens the link itself through `ControlLinkOpener`, set at launch by
  `plugins/withControlLinkOpener`.
- [x] Upgrade Expo SDK 54 → 58 (RN 0.81 → 0.88, React 19.3, TypeScript 6)
  inside 1.4 (Josh, 2026-11-17): built on `native/sdk-58`, merged into
  `native/1.4` after a clean device pass the same day. What changed:
  - Every package on its SDK 58 version; third-party: expo-share-intent 9,
    apple-targets 5, Sentry 8, apple-music 1.4. Dropped a stray
    `@expo/cli@54` pin; added `@expo/config-plugins` (react-native-maps'
    plugin deep-imports it) and `react-native-tab-view` (TopTabs needs it).
  - Patches: Apple Sign-In and web browser key-window fixes are upstream
    now (deleted); the share extension's multi-photo fix is re-ported to
    v9 (`patches/expo-share-intent+9.0.0.patch`).
  - Expo's own SceneDelegate replaces `withSceneLifecycle` (deleted).
  - Expo Router 58: no `@react-navigation/*` imports in app code (now from
    `expo-router`); tabs are `TopTabs` from `expo-router/js-top-tabs`
    (TabBar uses `emitter`/`navigateToTab`, and `router.prefetch` replaces
    `preload`); `usePreventRemove` discards via `repeat()`; root
    `unstable_settings.anchor`.
  - React Native: `InteractionManager` → `lib/whenIdle.ts`;
    `absoluteFillObject` → `absoluteFill`; refs typed with
    `ViewInstance`/`ScrollViewInstance`/`TextInputInstance`.
  - `File.move()` is async (export awaited it). Minimum iOS 16.4.
  - The beta's Xcode project is now `Soundtracksb` (SDK 58 keeps the β as
    a "b"); bundle ids are unchanged.
  - Simulator: builds, launches, Face ID, tabs (tap and swipe), moment
    detail with map and preview playback, create, warm and cold links.
  - A share that cold-started the app landed on "This page doesn't exist":
    the share extension's hand-off link reached the router as a page.
    `app/+native-intent.tsx` (rule in `lib/systemPath.ts`, tested) keeps
    it off the router; `useShareIntentHandler` opens the moment as before.
  - **Device pass on Josh's iOS 27.2 phone (2026-11-17), all working:**
    sharing a song (cold and warm) and several photos, widgets and
    controls, Apple Music now playing, saving and reopening a moment,
    export, Edit Profile's discard, the photos prototype, Face ID.
    Not covered: a Spotify share (same path as Apple Music's).
- [x] Version 1.4.0 in `app.config.ts`.
- [x] Refetch on reconnect (2026-11-16): `@react-native-community/netinfo`
  feeds React Query's `onlineManager` (`wireQueryFocus` in
  `lib/appFocus.ts`, `isOnline` tested), and the Journal refetches page 0
  when the connection comes back (10s cooldown for flapping signals).
  Verified on the 1.4 simulator build: launches with NetInfo linked. The
  offline → online cycle itself still needs a device (airplane mode).
- [x] **Export your journal as a PDF** (`expo-print`; Josh chose native PDF
  over an interim text export, 2026-11-16): Settings → Journal → Export your
  journal builds a typeset book (title page, year and month heads, every
  moment oldest first with artwork, when/where/who, moods as words, up to
  four photos, and the words in Newsreader) and opens the share sheet.
  `lib/journalExport.ts` (pure, tested) + `lib/journalExportDevice.ts`.
  On branch `native/1.4`; export worked in the SDK 58 device pass
  (2026-11-17).
- [x] `mailto` in `LSApplicationQueriesSchemes` (2026-11-16): Settings >
  Share feedback checks `canOpenURL` first and goes straight to the
  copy-the-address sheet when there's no mail app.
- [x] Version bump + beta build 33 (PR #45).
- [x] Production build 9 (owner ran it interactively to create the App Store
  widget profile) → submitted to App Store Connect 2026-10-19.
- [x] App Store Connect: 1.3.0 version, build 9, six 6.9" screenshots,
  What's New, new subtitle/keywords/description, **manual release**;
  submitted for review 2026-10-19.
- [x] Approved; released manually 2026-11-13.

### Ship 1.3.1 (the new look)
Build 9 was cut on 2026-10-19, a day before the "Pressed S" icon (#53) and
the review waves (#58–#64) merged, so the store's 1.3.0 doesn't have them.
Beta build 36 does. 1.3.1 is that beta, as a store build. No app code
changed since build 36.
- [x] Version bump to 1.3.1 (release PR).
- [x] Beta builds from the release commit (`preview`, `preview-simulator`);
  the bump moves the preview fingerprint.
- [x] Production build (build 10), submitted to App Store Connect.
- [x] New 6.9" store screenshots of the new look (2026-11-14). Taken from a
  demo account on prod (`demo@soundtracks.test`, notifications off), since
  staging is paused. The widget frame is unchanged. App Store Connect now
  requires the medium iPhone size (1206 × 2622, "6.3-inch"); 6.9" is
  optional. Both sets are in `docs/app-store/screenshots/`. The new Header
  and Search Results creative assets (Oct 2026) are optional; none yet.
- [x] **Josh:** TestFlight pass, 1.3.1 in App Store Connect with the new
  screenshots, submitted and released (live by 2026-11-15).
- [x] *(Superseded: raised straight to 16 on 2026-11-23, with 1.4.1 live.)* Raise the min-build gate to 13 once 1.4 (13) is live (decided
  2026-11-18; was 10), which unblocks DB-2 (RLS hardening
  step 2). Josh, 2026-11-16: wait a few days so people on 1.3.0 auto-update
  first instead of hitting the update-required screen.
- [x] E2E green on `main` so the promote path works for JS fixes (PR #33:
  search-input race fix, Maestro driver-death retry, seed no longer signs out
  testers).

### Design sweep (2026-11): one system, everywhere
Josh found screens still on the old look (the Mood and people sheets, Friends,
Edit Profile, Help, Rediscover search's orange Cancel). An inventory found
~60 hand-rolled buttons, 22 chip styles, 14 text-field styles, 9 sans titles
and 26 uppercase labels. Plan: shared primitives first, then every screen on
them, OTA-only (no native changes).
- [x] Wave 1: tokens (`typography` roles, `scrim`, paper button text) and the
  shared `Button`, `Chip`, `TextField`, `ScreenHeader`, `SectionLabel`; the
  sheet rebuilt (warm scrim that fades, serif title, Done, clipped content);
  ConfirmSheet on `Button`.
- [x] Wave 2 (four parallel workstreams): every screen and sheet on the
  primitives. No terracotta fills or back links, every Text has a DM Sans /
  Newsreader / serif family, no uppercase labels, hairlines in `divider`.
  Friends, Edit Profile (discard guard on back/swipe), Help (rewritten for
  every real capture path), Settings, You, auth, onboarding, Rediscover
  (ink Cancel, "Your artists" on empty search), New album (compact, no
  autofocus), Share (one list, no 92% sheet), album settings, one context
  menu (`MomentActionMenu`), moods as sentence-case words, calendar and map
  off the retired accent, ShareCard on paper/ink.
- [x] Wave 3: friends and profile-edit push with the edge swipe (song,
  artist and album stay full screen: pushed over the moment overlay, iOS
  shows them as a page-sheet card); the map allows the edge swipe; capture and edit-moment photo
  strip: tap to view, hold and drag to reorder (`lib/reorder.ts`); Share
  feedback falls back to a copy-the-address sheet when Mail can't open.
- [x] Guardrail: `scripts/design-lint.mjs` in PR checks (uppercase labels,
  pure colors, literal fonts, system font weights, terracotta fills, glyph
  icons, page sheets, the retired accent); escape hatch needs a reason.
- [x] Share card is its own full screen (`app/share-card.tsx`, a
  fullScreenModal over the moment overlay): Post/Story, photo picker and
  "Share image" moved out of the sheet, which closes and then opens it; the
  moment is handed over through `lib/shareCardStore.ts` (consume-once).
- [x] Edit moment saves photos in strip order (2026-11-14): `updateMoment`
  takes one ordered list of kept and new photos (`lib/photoOrder.ts`), so a
  new photo dragged ahead of a stored one stays there and can be the cover.
  Thumbnails stay index-paired; a legacy moment that gains a photo uses each
  old photo as its own thumbnail so the strip shows every photo.
- [x] Moment screen resumes a paused song (back from the background) instead
  of restarting it, and keeps the progress bar (`lib/playerAction.ts`).
- [x] Follow-ups (2026-11-15): a `ListRow` primitive, now under Settings
  (Notifications switches as `trailing`), You (Friends, Music service and
  its picker), Edit profile (Birth year, Country, both pickers, artist
  results), Rediscover's "Browse by" rows and sheets, the album picker, the
  Share sheet (verbs and friend rows) and album settings (cover, members);
  `switchOn` token; `Chip` onLongPress and `imageUri` (Browse's album
  switcher has its covers back); `Button align="center"` replaces the
  per-screen `alignSelf` overrides.
- [x] Live in production over the air (2026-11-15, `ba196ea`). The `mailto`
  query scheme moved to "Next native build (1.4)".

- [x] E2E Smoke runs against production while staging is paused (2026-11-15):
  this commit's JS swapped into the simulator build, `e2e@soundtracks.test`
  reset as itself under RLS (`scripts/reset-e2e-prod.mjs`); the promote gate
  is unchanged. `backend=staging` returns to the old path.

### Fixes (JS only, can ship OTA)
- [x] **New users landed on an empty Journal after onboarding** (found
  2026-11-13 on 1.3.1). The timeline prefetch runs at sign-up, before the two
  onboarding moments exist. The Journal tab first mounts after onboarding and
  painted that empty prefetch even though onboarding had marked it stale. Now
  a stale flag on first load skips the prefetch (`planFocusFetch` in
  `lib/timelineRefresh.ts`), and the empty state supports pull-to-refresh.
  Checked on a simulator against prod (2026-11-14): both onboarding moments
  show on the first Journal load.
- [x] **Data freshness fixes (2026-11-15)**, from an audit of stale data
  (#96, includes #88). Live in production over the air 2026-11-16
  (`956aa3e`). Checked on a simulator against prod: a moment added or moved
  server-side while backgrounded shows on resume without a pull, in the
  right month on the list and the calendar; a cold relaunch after a delete
  shows no stale row.
  - Refresh on return from the background: React Query's `focusManager`
    follows AppState (`lib/appFocus.ts`), and the Journal refetches on
    foreground after the 30s cooldown.
  - The timeline prefetch has an age limit (`isPrefetchFresh`): one older
    than 30s, or older than the last `markTimelineStale`, is discarded, and
    no new prefetch fires for a user whose timeline is already loaded. An
    old prefetch from a re-run hydration was painting over newer rows.
  - A failed launch network fetch after a cache paint shows the inline
    banner, retries once after 5s, and makes the next focus or foreground
    refresh regardless of the cooldown.
  - The timeline disk cache (first page) is written after every page-0 fetch
    and every local create/edit/delete, not only at launch
    (`writeTimelineCache`, generation-guarded against sign-out).
  - The calendar refetches whenever the list changes, not just on a pull.
  - Onboarding saves invalidate the React Query caches too.
  - A saved or edited moment is placed in its timeline position and deduped
    by id (`insertPendingMoment`), so a backdated moment lands in its month.
  - The profile disk cache is shape-checked (`parseCachedProfile`).
  - The Journal's focus effect no longer re-runs on badge updates (it fired a
    duplicate first fetch during cold start).
  - Rediscover's pull refreshes the archive, rewind and hero as well as On
    This Day; the map uses the standard 2-minute staleTime.

### Phase 1 — Feel
*Cleaner, more intuitive, professional-grade; capture in two taps.*
Owner's read: "doesn't feel great" — colors, generic menu icons, borders,
clutter, navigation.

- [x] **Design critique of every screen** (2026-10-17, on a seeded staging
  journal). Diagnosis: beige bordered boxes everywhere (dark mode already looks
  better because the boxes recede), four section-header styles, a clashing
  orange→purple gradient, emoji moods, generic icons, "Albums" meaning two
  things, form-like capture, detail-screen contrast failing on scroll.
- [x] **Clickable mockups** of Journal, Capture, Entry, Rediscover, You and
  dark mode (design canvas, 2026-10-17); reacted to before any code.

**Decided 2026-10-17:**
- **Three tabs + capture:** *Journal* (timeline; calendar and **map** stay as
  views; search in the header; shared-with-you inline only when it exists),
  *Rediscover* (On This Day, rewinds, later Phase 2), *You* (profile, albums,
  friends, settings).
- **Moods become words:** quiet text tags, no emoji.
- **Let the artwork be the color:** borderless surfaces, one accent used
  sparingly, no gradient, SF Symbols (`expo-symbols`) for icons, serif for
  titles only, long writing in a readable roman, one section-header style.

- [x] **Restructure navigation** to the three tabs above (PR: Phase 1a). Albums
  moved to a pushed `/albums` screen reached from You; the capture button
  floats; shared-album activity badges You as a dot.
- [x] **Tokens and type** (Phase 1a): Newsreader for journal text, AA-passing
  secondary/tertiary text, `divider` and `elevated` tokens, ink active tab.
- [x] **Journal rows** (Phase 1a): every moment list loses the card box;
  tap the artwork to play (equalizer while playing), moods as words,
  floating mini player, list/calendar/map segmented control. (The "Shared
  with me" pills went in Phase 1e; see You.)
- [x] **Visual system refresh:** palette, fewer borders and nested cards, one
  section-header style, serif titles and a reading face (Phases 1a–1f).
- [ ] **One coherent icon set:** SF Symbols (`expo-symbols`) instead of
  Ionicons. Native, so it rides the next binary.
- [x] **Two-tap capture** (Phase 1c): song first, and the Apple Music track
  playing now fills it in by default (a "Playing now" eyebrow says so;
  "Different song" / "Identify" sit under it, and Identify drops its match
  straight in). Then a borderless Newsreader page with "What's this song
  doing for you?", starter chips ("It takes me back to…", "Just found
  this…", "Today I…", "More prompts") while it's empty, and Save in the top
  bar. Details are a chip bar riding the keyboard (Photo, Mood, People,
  Place, date, Album); each opens a quick-pick sheet and then names its
  value. Moods are words in a wrapped picker everywhere. The writing area is
  uncontrolled: a controlled value plus `focus()` in one tick crashed RN
  0.81 natively.
- [x] **Entry screen** (Phase 1b): the blurred artwork lives in a hero band
  that scrolls away, so writing always sits on paper; a paper bar fades in
  under the Dynamic Island; ink date eyebrow with weekday, time of day and
  place; serif title over "Artist · Album"; compact play row with inline
  scrubber; Newsreader roman with real paragraph spacing; moods as words,
  "With Sam and Priya". Photos: clean full-bleed first photo with a "1 / 3"
  count (tap opens the viewer) and a strip of the rest; the swipeable hero
  was dropped because it fights swipe-to-dismiss.
- [x] **A real writing view** for long entries (Phase 1g): "Full page" on
  capture and edit opens `app/write.tsx`, a full-screen page in the reading
  face with the song up top, a word count and Done (hand-off through
  `lib/writingSession.ts`). Capture now keeps a draft (`lib/captureDraft.ts`,
  per user, a week): writing survives Cancel, a crash or iOS killing the app,
  and comes back with "Picked up where you left off · Start fresh".
- [x] **Rediscover** (Phase 1d): On this day leads with its oldest memory as
  a hero (132pt artwork, "7 years ago", Newsreader excerpt) and lists the
  rest as compact rows; Weekly Rewind reads "From September 2026"; the boxed
  mood tiles, gradient person avatars and year pills became four "Browse by"
  rows (Mood, People, Year range, Album), each a quick-pick sheet into the
  existing drill-downs; Surprise me keeps its shuffle. Eyebrow headers,
  borderless search, ink empty-state button.
- [x] **You + Settings** (Phase 1e): You is a quiet header (avatar, name,
  "11 entries since August", gear), **Shared with you** (latest three with
  unread dots, "See all" → `app/shared.tsx`), **Albums** as a two-column
  grid of artwork mosaics with "New album", then Friends and Music service
  rows. The stats dashboard, all-time favorites, this-month and milestone
  badges are gone. Notifications, prompts, invite, help, feedback, sign out
  and delete account moved to `app/settings.tsx`. The Journal's My Moments /
  Shared with me pills are replaced by a "1 new from friends" row that only
  shows when something's unread.
- [x] **Browse drill-downs** (Phase 1f): mood, person, year and album share
  `components/BrowseScreen.tsx`: back, a count eyebrow, a display title
  ("Nostalgic", "With Sam", "2019", the album over its artist), one pill
  switcher that leads with where you came in, and Journal rows. The "When"
  bar (`DistributionBar`) is gone; custom moods now appear in the mood
  switcher. Entry dates outside the current year now carry the year
  everywhere ("Oct 17, 2019"), since these lists have no month headers.
- [x] **Quick fixes:** "1 moments" pluralization (browse drill-downs, Phase
  1d); album covers as an artwork mosaic instead of a gradient placeholder
  (`components/AlbumMosaic.tsx`, on You and the Albums screen, Phase 1e);
  detail screen contrast and Dynamic Island overlap (Phase 1b).
- [x] **Cover light** (Josh, 2026-12-01, picked from subtle/medium/strong
  mockups with 20 covers): every row in a list of moments carries a faint
  light from its own cover, and the playing row and the mini player carry a
  stronger one. Light mode is subtle/medium, dark mode medium/strong. Muted
  covers get none on paper: each cover is measured from a 16×16 copy
  (`lib/artColor.ts`, jpeg-js, no native code). New DESIGN.md rule ("The
  Cover Light Rule"). Shipped 2026-12-01: PR 146, OTA to 1.4.1 build 16
  (update 01a22fce), merged into `native/1.5` for build 21. Build 21 brings it to the medium Memory
  widget (full color only, from the artwork already in the App Group;
  `targets/widget/CoverLight.swift`).
- [x] **More life, from the 2026-12 design audit** (Josh picked the top
  three and the bugs, 2026-12-01; JS only):
  - The arrival: a saved moment slides into the Journal lit (the playing
    light settling to a row's over 1.6s) and the success haptic fires as it
    lands; only at the top of the list, once, Reduce Motion respected
    (`lib/momentArrival.ts`).
  - Capture takes on the song: the chosen song's block sits on its cover
    light (a "capture" strength, 0.6 on night so the title stays readable),
    cross-fading on Different song.
  - The moment hero fades into the page instead of ending in a hard line,
    and breathes while its song plays (`components/MomentHeroBackdrop.tsx`).
  - Fixes: a stuck refresh spinner or gap above lists (Albums → Shared,
    Rediscover; `hooks/usePullToRefresh`, now on every list); tapping
    Yours/Shared could move the underline without the pane; Year in
    review's covers off-center on wide phones; the Story share-card preview
    overflowing; capture's Mood icon filled in dark mode.
  - Still in the audit for later: On this day glows, cool covers on paper,
    lit song/artist/album headers, calendar tiles that develop, Surprise me
    shuffle, covers in Browse and the mood sheet, song search recents, the
    empty album sleeve, the long-press preview's light, a night share card,
    a voice waveform, a muted map.
- [x] **New app icon** (2026-10-20): "Pressed S", an ink record on paper with
  a terracotta label carrying the wordmark's serif S; the orange→purple
  gradient is gone. Light, dark and tinted iOS variants, a green-label beta,
  Android adaptive and favicon, from `scripts/make-app-icon.py`. Native, so
  it rides the next binary; App Store screenshots that show the icon need
  a refresh then.
- [x] **New App Store assets:** six 6.9" screenshots (1320×2868) in
  `docs/app-store/screenshots/` (Journal, entry, capture, widget, On this
  day, dark entry), framed by `scripts/frame-screenshots.py` from simulator
  captures of staging E2E Two. Upload with the next version (screenshots are
  locked while a version is in review). The iOS 27 product-page header is
  still optional and not made.

- [x] **Phase 1 leftovers** (2026-10-20, JS only): Rediscover clears the
  capture button (120pt bottom padding); the entry screen's date, time of
  day and place moved from an uppercase eyebrow to a quiet line under the
  artist; Rediscover and You section headers are serif titles in their own
  case; Browse drill-downs put the count under the title; the auth screens
  use DM Sans everywhere (they fell back to the system font). The album
  detail screen is left for the occasions rebuild.
- **Fingerprint trap:** the root `.gitignore` is part of Expo's native
  fingerprint. Adding one line to it (2026-10-19) made every OTA from main
  unreachable; the rule moved to `.impeccable/.gitignore`.

## Next — Phase 2: Pull
*The app comes to you with something worth reacting to.*

- [x] **Capture from anywhere** *(owner's favorite)*: `targets/widget`
  (via `@bacons/apple-targets`, iOS 17+): Home Screen small (capture) and
  medium (capture + Identify), Lock Screen circular / rectangular / inline,
  and iOS 18 controls "Capture a song" and "Identify a song" for Control
  Center, the Lock Screen buttons and the Action button. Each deep-links to
  `/create` (`?identify=1` starts listening). Rides a binary: the preview
  build first, then the next App Store version.
- [x] **Launch screen** (with the widget, 2026-10-17): the big logo on
  near-white became the app's paper (dark in dark mode) with a small serif
  wordmark, held until routing resolves and faded into the first screen, so
  a cold launch from a widget reads as the app opening onto Capture. It
  used to hide at font load and show a blank spinner screen in between.
- [x] **Daily check-in, v1** (2026-11-16): "What song did you listen to
  today?" at a time you choose (default 9:00 PM), as local notifications
  (no server). Skips any day you've already saved a moment: two weeks are
  scheduled ahead, saving cancels today's, and each app open re-plans them,
  so they run out after two weeks away instead of nagging someone who left.
  Opt in from Settings → Notifications → Daily check-in (switch, time and,
  since 1.4, days) or the
  Journal's one-time offer; a denied notification permission says so and
  links to iOS Settings. Tapping opens Capture with what's playing filled
  in. Settings are per device. `lib/dailyCheckIn.ts` (tested),
  `components/DailyCheckInRow.tsx`, `components/DailyCheckInOffer.tsx`.
- [ ] Daily check-in, next: a voice entry (a recording, in 1.5; no
  transcription, `docs/PLAN-1.5.md` decision 7); later
  a real AI phone call as a paid feature, opening with a song you saved
  ("You saved Space Song a year ago today. What's different now?").
- [x] **Photos ↔ music, the past half** (1.4, built 2026-11-17; the plan
  below became two Rediscover sections instead of a range picker, Josh's
  call): **On this day** adds songs added to the library on today's date in
  past years, with that day's camera photos, after the saved moments (and
  on its own for an empty journal, so a new user has a past on day one).
  **From before** shows up to three old pairings a week (older than 90
  days, album adds as one row, sync days out, already saved and already
  shown left out), scored by the week's photos against the usual week (a
  trip beats an ordinary week) and plays; picked once a week and kept.
  Tapping either opens capture with the song, dated the day it was added,
  offering the same photos the row showed (the day for On this day, the
  week for From before). After Josh's first look: From before says it's
  "From your library and photos. Not in your journal yet.", unsaved
  pairings carry a +, each says why ("The week of 70 photos · played 89
  times"), and a week must have 1.5× the usual photos to be picked (fewer
  than three is fine). Picking from the strip ticks at once; photos already
  on the phone are looked up ahead, iCloud originals load in the background.
  `lib/pastPairings.ts` (tested),
  `lib/pastPairingsData.ts`, `components/PastPairingRow.tsx`. No local
  notification yet. The original plan:
  Josh's second look: From before moved to the end of Rediscover (after
  Surprise me), so searching, browsing and revisiting saved moments aren't
  broken up by unsaved material; it stays always available. A pairing's row
  always starts a new moment (a week can hold several); a saved one also
  offers Open. "Last week" rows work the same way.
- [x] Long-press the + for starting points (Josh's idea, built 2026-11-17):
  a tap still opens capture; holding opens a "Start from" sheet: Identify,
  Search (capture opens straight into song search), Last week, and From
  before (its own screen, `app/from-before.tsx`, same weekly picks).
  `components/CaptureMenu.tsx`.
- [x] Smarter pairings, location and favourites (built 2026-11-17): a new
  native `photoStats` reads PhotoKit metadata per week in one call (count
  without screenshots, favourites, sampled locations). Home is the busiest
  ~11 km cell of a year's photo locations; a week is "away" when most of
  its photos are 60+ km from it, and the town is named ("away in
  Kailua-Kona"). A week qualifies with a photo spike, being away, or 2+
  favourites; all three add to the score and the reason line.
- [x] From before controls (Josh: "no date range? any control?", built
  2026-11-17): the From before screen (long-press + or More in Rediscover)
  has chips (This week, All years, each year), Show more when browsing, and
  ✕ "Not this one" (never suggested again, here or in Rediscover).
- [x] Moment hero fades through the moment's photos (Josh's idea, built
  2026-11-17): ~4.5 s each, still with Reduce Motion, paused after a touch
  or off screen; tap opens the viewer at the photo showing.
  `components/HeroPhotoCycle.tsx`.
- [ ] Video in moments: short clips (≤15 s, 720p, ~2–5 MB) cost real
  storage on the Supabase plan, plus compression, upload progress,
  `expo-video` playback, thumbnails for lists and the PDF, web playback and
  deletion. Live Photos first (small, already taken), video only if asked.
- [x] **On-device AI** (1.4 mega-update, Josh 2026-11-17; built, needs his
  phone): new local module `modules/on-device-ai`. Vision (any iOS): scene
  labels, face count, text coverage; iOS 18+: Apple's aesthetics score and
  "utility" flag. `lib/photoInterest.ts` (tested): boring photos (homework,
  receipts, documents) never suggested and not counted toward a photo
  spike; best photo leads each row; weeks get a kind ("at the beach") and
  a bonus for events and group shots. Analyses cached per photo
  (`lib/photoAnalysisStore.ts`); lists never wait: they filter by what's
  cached and analyse the rest in the background. Foundation Models (iOS 26
  + Apple Intelligence): one short question per pairing from facts only
  (`lib/nudgeQuestion.ts`, tested: must be a question, under 90 chars, not
  in their voice, no invented names), generated ahead of a tap and shown
  as capture's placeholder (`promptQuestion`); templates everywhere else.
- [x] `moments.media_refs` (jsonb, default []) on staging and production
  (2026-11-17, Josh's go): linked photos/video, see the migration's notes.
- [x] **Linked photos and video** (1.4, built 2026-11-17, needs Josh's
  phone): moments reference the owner's
  Photos library by iCloud id (`PHCloudIdentifier`, same across their
  devices); a small thumbnail (video: poster frame) is always uploaded; the
  full file uploads when the moment is shared (friend, album, link, share
  card) so the no-app recipient still gets everything. Plays/shows from
  Photos on the owner's devices; only the owner's links resolve (a shared
  moment never shows the recipient's own photos). Videos: picked from the
  library (never uploaded), poster frame via native `videoPoster`, kind
  "video" with its length; a video that can't be linked is refused with a
  message. Strip tiles badge videos with their length.
- [x] **Moment film viewer** (1.4, built 2026-11-17, needs Josh's phone;
  `components/MomentFilm.tsx`, replaces PhotoViewer on the moment screen):
  photos and videos swipe in taken order,
  pinch to zoom, Stories-style progress, swipe down to close; Play turns
  the moment into a short film with the song (slow drift on photos, videos
  play through). Sound: clips muted by default; the speaker raises the
  clip and ducks the song to 20% (~−14 dB) over 0.3 s, back over 0.8 s;
  clips at 80%; full Apple Music playback (no volume API) is ducked by iOS
  via "duck others" on the app's session (verified on Josh's phone; pause
  is only the fallback) (`duck` in PlayerContext for previews,
  `setDuckOthers` in modules/photos-video, `lib/audioMix.ts` tested); never
  an exported file. One stage: Pause freezes the photo timer, the video
  and the song in place; Play carries on. Videos play through a native
  Photos player (`modules/photos-video`, no copies). Josh: "LETS GOOOO".
- [ ] Video sharing as part of a paid tier (Josh, 2026-11-17: "maybe
  paywall that?"). Fits principle 5: your own videos always play for you
  free; only sending the clip to others costs (storage). In 1.4 a shared
  moment's video goes as its poster ("Plays on the phone it came from");
  don't ship free sharing and take it away later. Needs the tier itself
  (App Store subscription, RevenueCat SDK, paywall, review); design it as a
  bundle (video sharing, prints, occasions), not one feature. On share:
  upload a 720p copy alongside the poster.
- [ ] People, later and opt-in: on-device face grouping you name once,
  linked to moment People. Not in 1.4 (face data is sensitive).
- [ ] Smarter pairings, next: learn from what Josh saves vs ignores; on-device
  Vision scene tags (beach, concert, wedding) and best-photo choice; Apple's
  on-device model for the nudge question (never the reflection); "you
  found it the week it came out". No cloud AI for this (photo locations
  and listening history stay on the phone). Photos' People aren't
  available to apps; Google Photos isn't readable at all.
- [x] **Photos ↔ music: three moments a week.** *(Shipped in 1.4 as From
  before, Last week and the On this day pairings: `lib/pastPairings.ts`,
  `lib/lastWeek.ts`.)* On device only: Apple Music
  library `dateAdded` / play count / last played (+ Replay playlists) matched
  to photos from ±3 days (date, place, favorites; iOS 18 on-device aesthetic
  score picks the best photo), ranked by photo count, favorites, away from
  home and play count. "You added Holocene June 3, 2019, the week of these
  14 photos in Big Sur." Local notification, no server or AI cost. Step one:
  a prototype screen on Josh's real library to check `dateAdded` quality.
  Native (rides 1.4).
- [ ] **Log what's playing without opening the app** *(in 1.5, as "Remember
  this song" with a capture key: docs/PLAN-1.5.md; built 2026-11-25, server
  side live, in build 20)* (App Intent that saves the now-playing song straight to the
  journal; no "write later" nudge, by decision). A per-device capture key in
  the keychain instead of the session; the widget above opens the app
  instead.
- [x] **Face ID lock** (in 1.4, see "Next native build"; journaling-app standard; makes private writing feel
  safe).
- [x] **Export** your journal (PDF, in 1.4: see "Next native build"): trust that the words are
  yours.

- [ ] **"Songs you used to love."** Prototype on device: Apple Music library
  play counts and last-played dates (MediaPlayer `playCount` /
  `lastPlayedDate`) → *"You played this 140 times in 2023. What was going
  on?"* Unverified until the prototype runs on a real library.
- [ ] **Replay playlists.** Apple Music saves "Replay YYYY" to the library:
  ranked, per-year snapshots → *"your #3 song of 2019."*
- [ ] **"On repeat today?"** Diff recently played on app foreground. Sampled,
  not background (claiming background audio to observe playback is an App
  Review risk — don't).
- [ ] **Something new to explore:** MusicKit personal recommendations (Apple
  Music subscribers).
- [x] **On This Day that plays** (2026-11-16): the On this day push reads
  "5 years ago today" / "Rivers and Roads, The Head and the Heart" (never the
  user's words, since it can show on the Lock Screen) and opens the memory
  card (`app/memory/[id].tsx`, push `data.type "memory"`): full screen on
  night, the artwork, the anniversary, your words, and the song already
  playing; "Open the moment" carries on into the entry with the song still
  going, closing stops it. Rediscover's On this day opens the same card.
  Older binaries fall back to opening the moment (`momentId`). Edge
  Functions deploy now treats a failed staging deploy (paused) as a
  warning, after production.

Feasibility notes (what APIs can and can't see) are in the archive under
"Product ideas + feasibility findings — 2026-08-02". Key fact: dated play
history is not available from any API; Replay playlists and library metadata
are.

## Later — Phase 3: Payoff
*Reading your journal back is the reward for writing it.*

- [ ] **Your month in songs:** a monthly view of what you logged and played.
- [x] **Year in review** (2026-11-16): a tap-through story of a year, each
  card playing its song on a night screen lit by its artwork: the cover
  (the year as a mosaic, first song), the loudest month, the top mood, the
  person and place that recur, the entry written about most (quoted, never
  rewritten), and a closing card with "Share my year" (the card as an
  image). Free; featured at the top of Rediscover Dec 1 – Jan 31 and under
  You → "Your years" any time, for a year with 5+ moments. Cards with
  nothing true to say are left out. `lib/yearInReview.ts` (pure, tested),
  `app/year/[year].tsx`, `components/YearReviewEntry.tsx`.
- [ ] Year in review v2: AI chapter titles and a name for the year (allowed
  once a year, never rewriting the user's words), and a recap push on
  December 1.
- [ ] **Reading experience:** browsing and search that make the archive a
  pleasure, not a list. Search done (2026-11-24, `polish/search`, over the
  air): it also finds the album, the place, people and moods, says why a
  result matched ("With Sam", "At Ocean Beach", "Nostalgic"), and the empty
  search offers your people as well as your artists (docs/PLAN-1.5.md,
  polish). Browsing still to do.
- [ ] **Thin-archive states:** Reflections strips show a teaser instead of
  disappearing when there's little data.

## Business: one engine, two front doors (decided 2026-10-19)

Josh chose to try to make money (path B). The journal stays the free core and
the thing people find organically; occasions and keepsakes are the paid
layer. Print is the shared output of both. Everything runs without Josh in
the loop: Stripe on the web (physical goods can't use Apple IAP, and web
sales skip the 30%), print-on-demand APIs ship direct, files are generated,
emails are triggered, guests serve themselves.

**Front door 1, the journal (free).** Landing page leads with it. Phases 2–3
make it pull.

**Front door 2, occasions (paid).** An occasion is a person, a group and a
date: weddings, group birthday gifts, anniversaries / Valentine's,
memorials, farewells, graduations, baby showers. Same engine for all.

- [ ] **Occasions, rebuilt from the ground up** (first; start now, ready
  for spring wedding season). This is albums v2; today's albums and guest
  contributions are the starting point, not the design. **Spec:
  `docs/OCCASIONS.md`** (signed off 2026-10-20: flows, data model,
  automation, phases P1–P3; web-only payment, no pilot, readable links).
  - [x] P1.1 foundation (2026-10-21): `occasions`, `occasion_entries`,
    `occasion_gallery_photos`, the private `occasion-photos` bucket, host
    policies with column grants, and account deletion cleaning up occasion
    photos.
  - [x] P1.2 guest capture (2026-10-21): `/for/{slug}` (song from the
    couple's suggestions or Apple search → a photo from tonight → name →
    words with starters), the `occasion-entry` edge function (song checked
    against Apple's catalog, photo type from its bytes, edit tokens stored
    as hashes, per-device / per-address / per-occasion limits), "Your
    songs" with add-a-photo-later on the same phone, an optional email for
    the reminder and the finished book, and `get_occasion_for_guests`.
    Retries can't duplicate (phone-made edit tokens); hosts can't read
    guests' address hashes or emails. Follow-up: Turnstile bot check.
  - [x] P1.3 couple setup (2026-10-22, payment stubbed): sign-in (email
    link or app password), "Your weddings" with `/weddings` reservations,
    setup with suggested songs and a checked link, the overview with the
    guest link and QR, printable table cards, and a staging-only "open
    without paying" step that Stripe's webhook will replace.
  - [x] P1.4 couple dashboard (2026-10-24): moments with photos, hide and
    show, auto-refresh while collecting, the group-chat ask and week-after
    photo reminder, "Just us", edit details, close early, and the close date
    following date or time-zone edits. Reveal moves to P1.5.
  - [x] P1.5 keepsake page and reveal (2026-10-25): the keepsake plays the
    night back (photo, song preview, words, name; then the next) over a
    tracklist; the couple's preview; reveal with the group-chat message;
    "most picked"; the guest page links to the book once it's out.
  - [x] P1.6 scheduled close/reveal and downloads (2026-10-24):
    `occasions_tick()` on pg_cron every ten minutes (close at the deadline,
    auto-reveal a week later); the couple's photo zip and printable notes.
    Phase 1's build is done apart from the third-party batch below.
  - [x] Link previews for the guest and keepsake links (2026-10-25).
  - [x] Guests remove their own moments; couples delete a wedding (photos
    first); partner invites as co-host (2026-10-25).
  - [x] Gallery fill (2026-10-25): upload the photographer's gallery, photos
    suggested for song-only moments by when they were taken, the couple
    approves each (pulled forward from P2).
  - [x] `/weddings` shows the real product (2026-10-26): the keepsake playing
    in the hero (a muted loop from a demo wedding on staging), the real
    guest page and couple's page, and copy matched to what's built (no
    Spotify playlist export; gallery fill, co-hosts and taking a moment back
    added).
  - [x] CI test of the paid flow (2026-10-27): `occasion-e2e.yml` runs
    guest → couple → close → reveal → keepsake against staging on every
    web/occasion PR and weekly.
  - [x] A page for each moment (2026-10-27): "Share" on the keepsake sends
    one guest's moment on its own (its own signed link, never the book's
    key), with a preview card of their photo, song and words.
  - [x] Admin view (2026-10-27): `/host/admin`. Every wedding, what's
    stuck, reservations to set up, scheduled-job health, run the tick.
    Admins are added by hand (docs/DEPLOY.md).
  - [x] Print proofs (2026-10-29): the tracklist print, thank-you cards and
    the liner-notes book, made from the real guest book and printable at
    true size. Ordering waits on Stripe and a print partner.
  - [ ] Last, the third-party batch (setup checklist for Josh:
    `docs/THIRD-PARTY-SETUP.md`): Stripe checkout + webhook, Resend
    (setup, reminder, reveal emails and a real sender for sign-in links),
    Turnstile, MusicKit full playback and "Save to Apple Music" on the
    keepsake.
  - [x] **Josh:** (done 2026-10-24) add `https://soundtracks.app/host/auth/callback` and
    `https://www.soundtracks.app/host/auth/callback` to Supabase Auth's
    redirect URLs (production and staging), or emailed sign-in links fall
    back to the Site URL.
  - **Wedding deliverable (decided 2026-10-20).** Value prop: "Your guests
    catch the songs of your night with two taps. You keep them forever."
    - Lazy capture: QR on the tables → web page → tap a suggested song (the
      couple picks a handful) or search → **a photo from tonight** (asked
      second, one tap into the camera roll; optional but expected) → name
      (required, so every song says who picked it) → Add. Words are
      optional, with one-tap starters ("The night we met…", "You two
      in…") instead of an empty box. No account, no app, no RSVP step.
    - The moment is the product (decided 2026-10-20): song, photo, words.
      The song is the index; the moment is what people keep. The page,
      the capture order and the book all lead with moments.
    - One reminder the week after, about photos: "Add your photos to your
      song." Guests attach photos to the entry they already made (same
      device, or the link in the reminder), no retyping. Collection stays
      open two weeks.
    - **Designed in from the start: the couple's photos fill the gaps.**
      The couple connects their photographer's gallery (upload or link).
      For entries without a photo we suggest the gallery photo taken
      closest to when that guest added their song (EXIF time vs the
      entry's created_at; the couple confirms or picks another). Later,
      maybe: opt-in matching of the guest's face. The data model gets a
      per-entry photo source (guest / couple gallery) and the gallery
      itself from day one, even if matching ships second.
    - The book follows the content: a full page for every entry with a
      photo or words, song-only entries gathered on tracklist pages, never
      a padded page.
    - Cut: the DJ / dance-floor list, collecting through RSVPs, and song
      identification on the web (for now). The live wall at the reception
      is parked.
    - The keepsake ($79): a listening page in the order the night went,
      playing like a radio show (MusicKit JS full songs for Apple Music
      subscribers, 30s previews otherwise; never exported as one file, the
      songs' licenses forbid it); the playlist to Apple Music / Spotify;
      every note as a PDF and every photo in one download; anniversaries
      ("One year ago tonight, Mara picked September").
    - Physical, all offered from launch: the tracklist print (the wedding as
      the back of a record sleeve, $49 / framed $129), thank-you cards with
      each guest's song ($2.50 a card), the liner-notes book ($119); "The
      whole album" bundle $279. Prices are a first guess to test.
    - The couple sees every song before anything is shared or printed and
      can hide any of them. Duplicates are a feature.
  - Later, maybe: an optional AI host between songs on the listening page
    that reads guests' words verbatim (its voice clips are our own audio,
    mixed live in the browser).
- [x] **`/weddings` demand test** (2026-10-20): "A guest book that plays."
  The hero is three guest pages (song, words, photo; and one song-only
  page, because that counts too), then the lazy capture, the $79 keepsake,
  and the physical extras at real prices beside the tracklist print. "Reserve
  your date" (names, date, guest count, email, extras they're thinking
  about) writes to `wedding_reservations` (insert-only RLS; read it from
  the dashboard) and emails Josh through Resend once `RESEND_API_KEY` and
  `RESERVATION_NOTIFY_EMAIL` are set in Vercel. Nothing is charged. Target,
  arbitrary for now: 10 reservations by March 1, 2027. Linked from the
  landing footer; not promoted anywhere yet while the page is refined.
- [ ] **Turn on reservation emails (Josh):** sign up at resend.com, create
  an API key, then in Vercel set `RESEND_API_KEY` and
  `RESERVATION_NOTIFY_EMAIL` and redeploy. The code is live and does
  nothing until both exist. Until then, check `wedding_reservations` in the
  Supabase dashboard.
- [ ] **December keepsake, lite** (after occasions, decided 2026-10-19):
  reuses the occasions print and keepsake pipeline rather than being its own
  build. Sells this December only if that pipeline is ready in time. "Your
  year in songs" from your own journal, as a printed book or a card / print pack carrying
  Soundtracks codes (branded QR, the song's real waveform as art) for walls
  and gifts. AI does the editing (picks and orders entries, crops photos,
  pulls color from artwork, titles sections, never rewrites reflections);
  templates do the layout; buyer previews before print. Partners to choose:
  Prodigi / Gelato (prints, cards, frames), Lulu / Blurb / Gelato (books).
- [ ] **Own pages for search:** gifts and other occasions (`/weddings` is
  live); target "wedding guest
  book ideas", "song guest book", "audio guest book" alternatives.
- **Subscription last**, once people use the journal weekly: the Phase 2
  intelligence, recaps, AI calls, more storage. Never paywall capture or
  your own history; never ads or selling data.
- **Video:** exported video can only use stock music (licensing). Later, if
  at all.

## Not now

More social (friend feeds, following), new Spotify work beyond search and
links (extended API access needs ~250k MAU), the Music Memory Engine
questionnaire/ML, NFC products, Android.

The engine's song data was researched on 2026-12-15 (weekly Billboard history,
MusicBrainz/ListenBrainz, Discogs styles, iTunes previews), along with what to
build with it. The era-station prototype was dropped as a product shape; a
first-moment song deck is the strongest use. See "Where the data comes from"
and "What to build with it" in `docs/MUSIC-MEMORY-ENGINE.md`. Nothing is
decided yet.

## Tech and backend

- [x] **Landing page rebuilt** (2026-10-19): "One song's life": a night
  drive, then one song (Space Song) captured,
  written about and returned to seven years later, with a sticky phone
  whose screen and date advance with the scroll. Demo journal entries shown
  as entries, a founder note (Josh's words: songs that take him back to
  specific places and people), real app screens, an
  Unsplash photo. `PRODUCT.md` and `.impeccable/` hold the design context.
  Follow-up (2026-10-20): the hero is the night drive (softened) with
  a famous sleeve (Blonde, "Nights") and the app icon's record sliding
  out of it: the song is theirs, the record is yours. The nav and a bar that slides in
  after the hero carry the icon tile + wordmark and the App Store badge.

- [x] **Weekly checks self-heal** (2026-10-14): staging keepalive, E2E
  rebuilds expired simulator archives, fingerprint scripts read eas-cli v24
  JSON.
- [x] **Binary Build submits the build it made** (PR #30).
- [x] **Web share pages on the new system** (2026-10-19): shared moments,
  albums, the guest book, the guest form, the QR page, friend invites,
  email confirm, privacy and terms now use paper and ink (true night in
  dark mode), DM Serif / Newsreader / DM Sans via `next/font`, hairline
  rows, moods as words and Apple's real badge. The cream keepsake card, the
  emoji and the sticky install bars are gone; the install ask sits after
  the content. Shared styles: `web/components/share.module.css` and
  `web/components/Share.tsx`.
- [x] **Signed-out access to SECURITY DEFINER RPCs** closed (PR #31): the
  PUBLIC grant was never revoked; applied to both projects, advisor findings
  gone in production.
- [x] **Migration PRs dry-run on staging** instead of failing for being
  pending (PR #31): each pending migration runs inside a rolled-back
  transaction; production never runs PR SQL.
- [x] **Song-search input race + Maestro hardening** (PR #33).
- [x] **Tighten the iTunes preview matcher:** it accepted "Electric Feel
  (Justice Remix)" for "Electric Feel". The version descriptor (remix, live,
  acoustic, edit, "Taylor's Version"…) is now part of the match, both ways: the
  original never gets a remix's preview, and a remix you picked gets its own,
  not the original's. Picking remixes is unaffected; this is only the preview
  clip for Spotify songs.
- [x] **Version line in Settings:** binary version/build plus which OTA bundle
  is running ("built-in bundle" if none), so a phone that isn't picking up beta
  updates is visible from the phone.
- [ ] **Build-23 caboose:** drop `tagged_moments`, `moment_reactions`,
  `collection_invites`, `moments.visibility`, `profiles.profile_visibility`,
  three RPCs and `notify-friend` once build 7 is gone from PostHog (the
  min-build gate can force it).
- [ ] **Leaked-password protection** (Supabase Auth dashboard toggle; check
  plan support).
- [ ] **Fix the 2026-10-19 full review** (109 verified findings). The plan
  and findings are kept out of this public repo until the security items
  ship: `.claude/review-2026-10/` in the owner's checkout.
  - [x] DB-1, RLS hardening step 1 (2026-10-20): tighter album, friendship
    and tag write rules; staging storage policies match prod. Web pages
    read through narrow RPCs.
  - [x] WS-F, backend (2026-10-20): `get_my_profile` and
    `open_shared_moment` RPCs for the app to move onto; sending a moment
    requires a friendship and the share push is tightened; legacy
    `notify-friend` is a no-op; album owners delete guest contributions
    server-side (`delete-guest-moments`), and account deletion covers them
    too and never loops or deletes the user with files left behind;
    notifications use each user's local day and page their queries.
  - [x] DB-2, RLS hardening step 2 (2026-11-23, PR 128).
  - [x] WS-G, web, scripts and CI (2026-10-20): the guest form asks for the
    note and photo the server requires and shows its errors; the gift and
    friend clipboard handoff is written on tap; one helper for album moment
    lists; the photo sweep keeps live avatars and thumbnails, checks every
    query and pages past the row cap; E2E builds and runs the promoted
    commit's own JS and promote checks a commit status for it; the schema
    diff compares policy expressions; migrations apply to staging first.
  - [x] WS-A, auth, profile and friends (2026-10-20, branch `ws-a-auth`):
    the app reads its own profile through `get_my_profile()` (falls back to
    an explicit column list until that RPC is deployed) and friend links
    through `get_profile_by_invite_token`. All profile writes go through one
    path in AuthContext (`lib/profile.ts`), so notification toggles no
    longer snap back and Edit Profile saves only the fields that changed.
    Token refreshes no longer re-run startup hydration. Sign-out also clears
    the capture draft and the Spotify session. Friend link and Friends list
    show a retryable error instead of "invalid link" or "no friends". The
    Spotify connect fix is JS; the spotify-remote callback fix is native and
    rides the next binary.
  - [x] WS-C, capture and edit (2026-10-20): create and edit save through
    one path (`lib/momentRow.ts` + `saveMoment` / `updateMoment`). Edit uses
    `LocationField`, so coordinates move with the place name, and keeps the
    stored preview unless the song changed. Failed saves delete the photos
    they uploaded; each photo is decoded once, two at a time; preview lookup
    runs alongside uploads. Storage uploads get a 120s timeout, and only
    GET/HEAD retry on 520. Avatars get a new path per upload (old files are
    deleted). Search races fixed in song search and place search;
    custom-mood delete asks first; prompt-category errors are shown.
    Data-URI artwork is never saved. Native part (needs a binary): no
    base64 artwork from now-playing, systemMusicPlayer read on main,
    ShazamKit restores the audio session.
  - [x] WS-D, albums and browse (2026-10-20, JS only): album screens tell a
    failed request (retry, or a banner over what's already shown) from a
    missing album; invite links offer a retry when offline and land in the
    album after joining; browse drill-downs no longer spin forever or show
    an empty list on failure. Album detail and the Albums screen load in two
    round trips instead of up to five, and artworks are capped per album on
    the server. New albums no longer duplicate when the cover upload fails;
    shared albums finish their guest setup (and retry it). Album covers get
    a new path per upload and the old image is deleted, as is the cover of
    a deleted album. Still to do outside WS-D: the You tab should read the
    Albums screen's query instead of its own.
  - [x] WS-B, moment detail and sharing (2026-10-20, branch `ws-b-detail`,
    JS only): signed-in share links open through `open_shared_moment` (the
    previous lookup until it's deployed): the owner lands on the moment,
    anyone else gets a read-only screen at `/m/[token]` with "add as a
    friend". Links that arrive signed out or on a cold start are opened
    after sign-in. Only the owner can create a link, and a link whose token
    didn't save is never sent. Moment detail uses screen states, refetches
    on focus only when stale or after an edit, and keeps the moment on
    screen with a banner when a refresh fails. Add to Album shows joined
    albums' membership, shows load and save errors and keeps what saved.
    Album owners delete guest contributions through `delete-guest-moments`.
    Moment changes now refresh album lists and album detail; friend changes
    refresh the You summary. "Shared with you" only marks what it shows as
    seen, the share sheet's chips reload on every open, the onboarding
    preview has Retry/Continue on failure, and the detail photo strip uses
    thumbnails.
    Albums screen's query instead of its own (done in WS-E).
  - [x] WS-E, Journal, Rediscover, player (2026-10-20, JS only): the
    timeline disk cache is versioned and shape-checked, so a cache from
    before multi-mood can't crash the first paint. Background refresh and
    the late launch fetch merge the first page instead of dropping loaded
    pages. Playback progress lives in its own context, so cards don't
    re-render on every tick (measure: scroll the Journal during playback);
    stop, pause and previews cancel a pending full play, and ended tracks
    release their listeners. Rediscover and You mount lazily and preload
    after startup; session restore overlaps font loading (measure:
    `app_startup` first_screen and profile marks). On This Day follows the
    current date. Search quotes its terms; undated moments sort last in
    song/album/artist lists; the map frames its moments and tells loading
    and errors from "none"; push taps are routed once. Cards use the tested
    image helper, smaller artwork everywhere in lists, hide deleted custom
    moods, take the user id as a prop, and wait for the action menu to close
    before confirming a delete. Browse drill-downs keep the switcher on
    errors. The You tab reads the shared albums overview.
  - [x] Cleanup (2026-10-20, branch `review/cleanup`): moment detail draws
    playback progress in a child, so the screen no longer re-renders per
    tick; card-column data is typed as `MomentCardData` through the card,
    cache hand-off, calendar and detail preview; the delete confirm opens
    once the action menu has dismissed; one public photo URL helper;
    `friendInviteUrl`; album membership read moved into `lib/albums.ts`;
    `create-guest-user` can be retried safely; the album web page writes
    the invite handoff on tap; DEPLOY.md describes the per-commit E2E gate.
    Still open: list queries (timeline, browse, Rediscover, albums, search,
    shares) still map card rows to a full `Moment`.
- [x] **Pin `eas-cli`** to 25.2.0 in every workflow and the fingerprint
  scripts (v24's JSON rename had broken the gate silently).
- [x] **Wire `lib/authRouting.ts` into `_layout.tsx`:** AuthGate now runs
  the tested `resolveAuthRoute` and only carries out its side effects.
- [x] **Measure before tuning:** `lib/perf.ts` sends `app_startup` (fonts,
  session, cached/fresh profile, gate, first screen, in ms) and
  `moment_created` carries `capture_ms` / `save_ms` / `source`. Tune from
  these numbers, not guesses.
- [x] **React Compiler** (`experiments.reactCompiler` + the babel plugin):
  on in 1.4 (see "Next native build").
- [x] **Authorize the Sentry MCP** (`sentry-soundtracks` in `.mcp.json`).
  First read, 2026-11-23: 5 open issues in 90 days, all native. One
  production watchdog kill on build 12, the rest hangs from simulator builds.
- [x] **Sentry sees screen crashes and skips the Simulator (2026-11-23, JS
  only).** The root `ErrorBoundary` in `app/_layout.tsx` re-exported
  expo-router's, so a screen that threw while rendering went to React
  Native's native reporter and never reached Sentry. Now it reports
  (`area: error_boundary`), then shows the stock fallback. Release builds
  running in the Simulator no longer start Sentry (`isSimulatorBundle()` in
  `lib/sentryTags.ts`), so Mac preview and E2E hangs stop showing up as issues.
  PR #131. Live in production over the air 2026-11-23 (update group
  `b4489676`, sourcemaps uploaded).
- [x] **Readable JS stacks from Mac builds (2026-11-30, JS only, fix21/sentry21).**
  Build 16's "source maps weren't applied" warning was not a missing upload:
  builds 16 and 20 both uploaded their map (matched by debug id) and dSYMs at
  build time. The unmapped frames were Hermes's own Promise/async code, which
  the SDK renames to main.jsbundle on Expo iOS; `lib/sentryFrames.ts` marks
  them native first. Nothing extra for build 21 (docs/DEPLOY.md, Local builds).
- Known limit: after 60 days without a commit GitHub disables the scheduled
  workflows (including the staging keepalive), and staging pauses. On
  return: re-enable in the Actions tab and restore staging.

## Open questions

- ~~What gets cut?~~ Decided in the Phase 1 critique (stats dashboard,
  milestone badges, emoji moods, the Shared pills).
- ~~Is the journal case its own entry type?~~ No: a moment with a long
  reflection, served by the full-page writer and drafts.
