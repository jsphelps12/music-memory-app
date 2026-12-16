---
name: Soundtracks
description: A personal music journal. Paper and ink, one terracotta signal, and the album artwork as the color.
colors:
  paper: "#FBF7F2"
  paper-deep: "#F3EDE6"
  paper-tertiary: "#EBE4DC"
  elevated: "#FFFFFF"
  ink: "#23222B"
  ink-body: "#3A3943"
  ink-secondary: "#5E5C66"
  ink-tertiary: "#736A63"
  divider: "#E9E2D9"
  border: "#E0D8CF"
  fill: "rgba(35,34,43,0.06)"
  field-gray: "#6A615A"
  terracotta: "#D9693F"
  terracotta-text: "#B04F2A"
  slate-violet: "#6B5F8C"
  night: "#0E0B0A"
  night-raised: "#1E1A18"
  night-tertiary: "#2A2422"
  night-text: "#F5F0EB"
  night-soft: "#C9C0B9"
  night-secondary: "#ABA39E"
  night-terracotta: "#EE8B62"
  night-button: "#F5EEE8"
  destructive: "#C62828"
  success: "#2E7D32"
typography:
  display:
    fontFamily: "DM Serif Display, Georgia, serif"
    fontSize: "clamp(52px, 7.2vw, 96px)"
    fontWeight: 400
    lineHeight: 0.98
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "DM Serif Display, Georgia, serif"
    fontSize: "34px"
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: "-0.3px"
  title:
    fontFamily: "DM Serif Display, Georgia, serif"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: 1.2
  reading:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.47
  body:
    fontFamily: "DM Sans, -apple-system, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  body-strong:
    fontFamily: "DM Sans, -apple-system, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.4
  label:
    fontFamily: "DM Sans, -apple-system, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "1px"
  meta:
    fontFamily: "DM Sans, -apple-system, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "\"tnum\""
rounded:
  sm: "8px"
  md: "12px"
  button: "14px"
  lg: "20px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
  4xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.button}"
    height: "52px"
  button-pill:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 18px"
  button-capture:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.full}"
    size: "60px"
  word:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body}"
    padding: "8px 10px"
  word-picked:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "8px 10px"
  entry-row:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    padding: "16px 0"
  sheet:
    backgroundColor: "{colors.paper-deep}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
  tab-bar:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  search-field:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
---

# Design System: Soundtracks

## Overview

**Creative North Star: "The Liner Notes"**

Soundtracks reads like the paper insert inside a record sleeve: warm paper, dark ink, a serif title, a tracklist ruled with hairlines, and the album cover carrying all the color. The interface steps back so the artwork and the person's own words lead. It is a journal first, so the type system separates three voices: DM Serif Display names things, Newsreader sets anything a person wrote, DM Sans runs the interface.

Density is calm and list-shaped. Entries are rows on paper separated by hairline dividers, not cards in a grid. Color is rationed: neutrals are warm-tinted (no pure grays), terracotta appears as one signal at a time (an unread dot, an active indicator, a focus ring), and saturated color otherwise only arrives through album artwork and photographs. Night (#0E0B0A) is the second material: the app's dark theme, and on the web the full-bleed photographic sections where a song was heard.

The system is shared across the iOS app (the authority, `constants/theme.ts`) and its web surfaces in `web/`, which carry the same values as CSS custom properties.

**Key Characteristics:**
- Paper and ink, warm-tinted neutrals, never pure gray.
- One terracotta signal per view; artwork is the color.
- Three type voices: serif display for names, Newsreader for writing, DM Sans for UI.
- Hairline-ruled rows instead of boxed cards.
- Flat at rest; shadow only on things that float or lift (the capture button, artwork, a device).
- Dark mode is a true night, not inverted gray.

## Colors

Warm paper and blue-black ink, with a single terracotta signal and a muted slate-violet held in reserve.

### Primary
- **Terracotta** (`terracotta`): the signal. Unread and "something new" dots (8px, 4px radius), active indicators, playing state, focus rings, text selection tint at 24% opacity. Darkened in the 2026-10 redesign so it holds 3:1 as an indicator; it is not a text color at body sizes. Its night counterpart is **Ember** (`night-terracotta`). When terracotta must carry small text on paper (the landing page's dates), use **Terracotta Text** #B04F2A (4.9:1), never #D9693F (3.3:1).
- **Terracotta Text** (`terracotta-text`, token `accentText`): terracotta that has to be thin or small, such as the caret and text selection in fields (night: Ember).

### Secondary
- **Slate Violet** (`slate-violet`): the cool end of the old app-icon gradient (retired 2026-10). Reserved for brand moments; used sparingly and never alongside terracotta as a second accent on ordinary screens.

### App icon
"Pressed S" (2026-10): an ink record on paper, terracotta label, the wordmark's DM Serif Display S in paper. No gradient: it follows the same paper, ink and one-accent rules as the screens. Dark: ink tile, ember label. Tinted: grayscale for iOS to tint. Beta: same mark with a green label. Masters in `assets/images/app-icon.svg` (and `app-icon-mono.svg` for one-color print); every PNG is drawn by `scripts/make-app-icon.py`.

### Neutral
- **Paper** (`paper`): the page. App background, tab bar, the web landing's base.
- **Deep Paper** (`paper-deep`): sheets and secondary surfaces one step down from the page.
- **Paper Shade** (`paper-tertiary`): avatar grounds and other opaque tiles one step below Deep Paper.
- **Fill** (`fill`): the one quiet fill, translucent ink at 6% on paper (paper at 10% on night), so it steps the same off the page and off a sheet. Fields and search fields, the segmented track, secondary buttons, empty avatar and art slots. `fillPressed` (10% / 16%) is a pressed row on a sheet or menu. Never a fill on a fill, and nothing that casts a shadow (it would show through). It replaced an opaque tan that vanished on sheets (2026-11).
- **Field Gray** (`field-gray`, token `placeholder`; night #A39992): placeholder text, the leading icon and the clear button inside a field. One color, so the parts of a field don't change temperature; AA on a field on a sheet.
- **Raised White** (`elevated`): surfaces that float over content (mini player, menus, the active segment). Night: #26211F, one step *above* Night Raised.
- **Ink** (`ink`): titles, primary text, and the primary button fill. The same ink underlines a picked word and fills the capture button.
- **Body Ink** (`ink-body`): long running UI prose on the web (chapter body, section body) where full ink is too heavy.
- **Graphite** (`ink-secondary`): artist lines, metadata, secondary copy; passes AA on paper.
- **Umber Gray** (`ink-tertiary`): tertiary metadata such as mood words on a row.
- **Hairline** (`divider`): the 1px (hairline on iOS) rule between rows, under headers, above the tab bar.
- **Edge** (`border`): the sheet grabber.
- **Night** (`night`), **Night Raised** (`night-raised`), **Night Shade** (`night-tertiary`): dark-theme page, raised surface, and dividers; on the web, the ground of photographic sections.
- **Night Paper** (`night-text`), **Night Soft** (`night-soft`), **Night Gray** (`night-secondary`): text on night, from primary to supporting.
- **Night Button** (`night-button`): the inverted primary fill in dark mode (ink becomes paper).
- **Destructive** (`destructive`, #C62828 so it passes AA on a sheet) and **Success** (`success`): status only. Native menus and alerts keep iOS systemRed.
- **No artwork:** a flat `artworkPlaceholder` tile with a music note in Umber Gray (`ArtworkPlaceholder`). The old orange-to-violet gradient is gone.

### Named Rules
**The One Signal Rule.** Terracotta marks one thing at a time on a view: a dot, an indicator, a focus ring. If two terracotta elements compete, one of them should be ink.

**The Artwork Is the Color Rule.** No decorative color fields, gradients, or tinted panels. Saturation comes from album art and photographs; everything the system draws is paper, ink, or night, except the few crisp shapes the Cover Colours Rule allows.

**The Paper Page Rule** (Josh, 2026-12-16). Colour lives inside shapes; the page is always paper (or night). Covers, photos and the cover light sit inside something with an edge (a cover tile, the mini player's capsule, the moment page's hero), never washed across a list or a whole screen. Lists and grids of moments (the Journal, Shared, an album, Rediscover, search, browse) show their covers crisp on plain paper.

**The Cover Light Rule** (Josh, 2026-12). A cover may light its own surroundings, using only the artwork itself: the cover, small and heavily blurred, fading into the surface under it (`components/ArtLight`, rules in `lib/artLight.ts`). This is never a color picked from the art and never a flat tint. Rows in a list no longer get it (the clean pass, 2026-12-16: the row light, the playing row's light and the lit arrival of a just-saved moment were removed under the Paper Page Rule; a saved moment still slides into place). Where it appears:
- Inside the mini player's capsule, clipped to it, while a song plays.
- Behind the chosen song's block at the top of capture, fading out above the divider so the writing stays on plain paper or night.
- The moment page's hero: the blurred cover reaches 140pt past the hero and fades into the page by the title (under a quarter of it left where the title starts), so it never ends in a hard line. While that song plays it breathes: a slow drift (1.06 scale, about 12pt, 14s each way), the veil thins about 15% and the cover settles from 0.98 to 1. With Reduce Motion only the veil changes.
- Behind the medium Memory widget (build 21, `targets/widget/CoverLight.swift`), at the paused mini player's strength (0.27 paper, 0.48 night), full color only: no light on a tinted Home Screen, in StandBy at night or on the Lock Screen.

Strengths:
- Light mode: mini player 0.45, capture's song 0.5.
- Dark mode: mini player 0.8, capture's song 0.6 so its title stays readable over bright covers.

On paper, a muted cover (blurred chroma 22 or under) gets no light, and its light fades in up to 45, so gray covers never leave a smudge. On night every cover glows. Nothing else gets cover light without a decision like this one.

**The Cover Colours Rule** (Josh, 2026-12-16). A song's colour, measured from its cover, may fill a crisp shape that stands for that song: a calendar day, a day in Your year in colour, the mini player's and moment page's progress line, the share card's mat. Never a gradient, blur or wash, and never a page or a list background. All of it comes from one pure module, `lib/coverColor.ts` (measured by `lib/artColor.ts` from a 16×16 Apple Music thumbnail, read through `hooks/useCoverColors.ts`):
- **Main and second colour:** the heaviest hue family wins; a second shows only if it's at least 60° away, carries a real share of the cover and looks different.
- **Away from the signal:** a colour within 18° of terracotta (saturated and bright enough to read as it) is turned 24° away, so terracotta still means one thing.
- **Grey covers:** a low-chroma cover keeps its own grey on a calendar day (a thin inner ring when it nearly matches the page, so it never reads as disabled), draws its progress line in ink, and leaves the share card on paper.
- **Contrast floors:** a day's number is ink or paper, whichever reads better, and the fill is nudged until it reaches 4.5:1; the progress line reaches 3:1 against its track in light and dark. The play button stays ink.
- **Days with several songs:** a crisp split cell, up to three stripes side by side. Today gets an ink ring.
- **Share card:** the mat is the main colour with the words in ink or paper by luminance, plus a thin crisp band of the second colour when there is one.

**The Warm Neutral Rule.** Every gray is tinted warm. Do not introduce neutral `#999`-style grays or pure-white text on night; use the named neutrals.

## Typography

**Display Font:** DM Serif Display (with Georgia, serif)
**Reading Font:** Newsreader (with Georgia, serif)
**Body Font:** DM Sans (with -apple-system, system-ui, sans-serif)
**Mono Font:** Space Mono (rare; technical readouts only)

**Character:** A high-contrast display serif for names (songs, screens, headlines) against a plain geometric sans for the machinery, with a book-like roman serif reserved for the person's own words. The split tells you at a glance who is speaking: the app or you.

### Hierarchy
- **Display** (400, clamp(52px, 7.2vw, 96px), 0.98, -0.02em): web hero headlines only. Closing statements step down to clamp(40px, 5.6vw, 76px).
- **Headline** (400, 34px, 40px line): app screen titles and the hero song title on an entry; web section titles at clamp(34px, 4vw, 52px) with 1.05 leading and `text-wrap: balance`.
- **Title** (400, 22px): card and section names inside screens (Rediscover cards, album names, a tracklist title at 30 to 34px on web).
- **Reading** (Newsreader 400, 17px/25px in the app list; 22px/33px in the writer; clamp(21px, 2vw, 26px) at 1.45 to 1.55 on web): reflections, excerpts, a founder note, contributor notes. Never italic, never the display face. Keep measure near 36em.
- **Body** (DM Sans 400, 16px app; 17px web at 1.55): UI copy and explanatory prose, 40 to 44ch on web.
- **Body Strong** (DM Sans 600, 15 to 17px): song names in rows and button labels. The artist follows in 400 weight, Graphite.
- **Label** (DM Sans 600, 13px, 1px tracking): list section headers such as the month in the timeline, set in the text's own case.
- **Meta** (DM Sans 400, 13px, tabular figures): dates, counts, word counts, footnotes like "Entries from a demo journal."

### Named Rules
**The Who's Speaking Rule.** Newsreader is only for words a person wrote. UI copy never borrows it, and a reflection is never set in DM Sans or the display face.

**The Song Then Artist Rule.** A song is always shown as name in Body Strong, then artist in regular weight and Graphite, on one line.

## Layout

**App:** single column, 20px (`xl`) horizontal page padding, screen titles at 34px with generous top inset, content in full-width rows. Spacing runs on a 4px base (`xs` 4 to `4xl` 40). Bottom padding clears the floating tab bar and capture button (110 to 120px).

**Web:** a fluid gutter of clamp(20px, 5vw, 72px); content capped at 1360px for two-column story and hero layouts (1.1fr copy, 0.9fr device, gap clamp(32px, 6vw, 96px)) and 1200px for list sections. Section rhythm is large and vertical: clamp(96px, 12vw, 160px) between sections. One breakpoint at 900px: below it, every two-column layout stacks, sticky devices are removed, and each chapter carries its own image and date inline so the page reads fully without motion.

**The Rows Not Boxes Rule.** Collections of entries are rows on the page ruled by hairlines (top border on the list, bottom border per row), never a grid of filled cards.

## Elevation & Depth

Flat by default, with depth by tonal step: paper, deep paper, raised white; night, night raised. Lists and headers carry no shadow, only hairlines. Shadow appears on objects that physically float or lift: the floating capture button, the hero artwork on an entry, the active segment of a segmented control, and on the web the drawn iPhone.

### Shadow Vocabulary
- **Segment lift** (`0 1px 2px rgba(0,0,0,0.08)`, none in dark): the selected segment in a segmented control.
- **Card hint** (`0 1px 4px rgba(0,0,0,0.08)`): the theme's card shadow; rarely used now that rows replaced cards.
- **Float** (`0 8px 12px rgba(0,0,0,0.2)`, 0.5 in dark; `theme.shadows.float`): things that hover over the page and aren't glass: menus, a card over the map, the mini player before iOS 26.
- **Artwork lift** (`0 18px 24px rgba(0,0,0,0.25)`, 0.5 in dark; `theme.shadows.artworkLift`): album artwork shown large on an entry, an album's cover, the share card.
- **Device** (`inset 0 0 0 1.5px #3b3a40, 0 2px 4px rgba(0,0,0,0.18), 0 34px 70px -18px rgba(0,0,0,0.55)`): the iPhone drawn on web.
- **Night scrim** (gradients of `rgba(14,11,10,0.08 to 0.94)`): over photographs so night text holds contrast; directional on wide screens, near-solid on small.

**Over imagery** the colors don't follow the mode (the picture decides the light): `theme.overImage` holds them, warm ink and paper only (`glass` for a control's disc, `badge` for a thumbnail's badge, `scrim`, `veil`, `dim`, `track`, `text`, `textShadow`). `scripts/design-lint.mjs` rejects a hex or rgba literal in `app/` or `components/`.

**The Lift Means Physical Rule.** Shadow is reserved for things that sit above the page in the real world. If it is part of the page, it is flat and divided by a hairline.

## Shapes

Gently rounded, never sharp and never bubbly. Artwork thumbnails and photo tiles use 6 to 10px corners (`sm` 8px typical); quiet panels and form fields 12px (`md`); search fields are capsules; full-width primary buttons 14px (`button`); bottom sheets round only their top corners at 20px (`lg`). Anything compact and tappable (the save pill, the capture button, segmented controls, glass buttons over imagery) is a full pill or circle. Dots are 8px circles. Borders are hairlines; the only heavier rule is a 2px ink top border that heads a tracklist.

## Components

Every element below has one shared implementation in `components/`. Screens compose these; they never hand-roll a button, pick, field, header or sheet (design sweep, 2026-11):

| Element | Component |
|---|---|
| Buttons (primary, secondary, destructive, text; large or pill) | `Button` |
| Short picks (moods, prompt kinds, genres, Post/Story, Personal/Shared) and short filters | `Word` in a `WordRow` (`components/WordPicker`) |
| Long picks (people, places, favorites, what a moment is shared with) | `CheckRow` (`PersonPicker`/`PersonRow` where it already lists people) |
| Jump to a month | `MonthGrid` |
| Text fields (single line, search, multiline) | `TextField` |
| Screen top (back or close, actions, serif Headline title) | `ScreenHeader` |
| A tab's top (Journal, Albums, Rediscover: large title that scrolls away to a small label over a paper fade) | `TabScreen`, its buttons in `TabAction`, its lists via `TabFlatList` / `TabSectionList` / `TabScrollView`, loading and errors in `TabScreenInset` |
| Section labels inside a screen or sheet | `SectionLabel` |
| Bottom sheets | `BottomSheet`, and `confirmSheet()` for decisions |
| Icon-only controls | `IconButton` (plain in headers; filled only over imagery) |
| A person's photo or initial (32 in sheets, 40 on screens) | `Avatar` |
| Lists of people to pick from or manage (friends, members, names) | `PersonPicker` (inline in a sheet: 5 rows, search past 8, "Show all"; list: virtualized), rows via `PersonRow` |
| Icons | `Icon`: SF Symbols on iOS (Ionicons on Android), named with the Ionicons names; each name maps to its symbol in `lib/iconSymbols.ts` |

Type roles come from `theme.typography` (headline, title, reading, body, bodyStrong, callout, label, meta); don't restate family and size by hand.

### Buttons
Quiet, solid, ink.
- **Shape:** full-width primary at 14px radius and 52px tall; header actions (Save) are pills, 18px horizontal padding.
- **Primary:** ink fill with paper text in DM Sans 600 at 15 to 16px; inverts to Night Button with near-black text in dark mode.
- **Capture:** the round glass + at the trailing end of the tab bar (the slot iOS gives search), on every tab: the app's one persistent call to action. Inside an album it floats on the lower right as a 56px glass circle (`CaptureButton`). Never a solid ink disc with a shadow (the Material floating button it replaced, build 22).
- **Disabled:** 0.6 opacity. Button-embedded spinners take the button's text color; all other spinners are Graphite, never terracotta.
- **Text links:** inherit color, 1px underline offset 3px; on night, underline at 40% then full on hover.

### Picks (no chips, 2026-12)
Chips are retired: no pills, no outlines, no fills for a choice. design-lint rejects `<Chip`. Pick the pattern by the job:
- **Words** (`Word` in a `WordRow`), for a short set: moods, prompt kinds, genres, Post/Story, Personal/Shared, and short filters (a browse switcher, From before's years). Plain DM Sans Body with no border or fill. Unpicked is Graphite; picked is ink with a 1.5px ink underline just under the line box (about 5pt below the baseline). Each word is at least 44pt tall. "Add" is a word with a small + before it. `WordRow` wraps by default; `scroll` makes one sideways row for a filter. A word with no picked state (a search shortcut) leaves `selected` unset.
- **Check rows** (`CheckRow`, a `ListRow`), for a long list: people, places, favorite artists and songs, what a moment is shared with. iOS rows with hairline dividers and a trailing ink checkmark when picked; tap toggles. `action` puts a small text button before the check (Link a person). Where people are already listed by `PersonPicker`/`PersonRow`, keep those.
- **Month grid** (`MonthGrid`), for Jump to: all 12 months of each year in 6 columns. Months with moments are ink; empty ones are faint and can't be tapped; the month on screen is underlined and Medium. A month's colour (its song) would go in `MonthCell`, not per screen.
- **Ink dots** are the fallback if words ever read too quietly somewhere. Not used yet.
- **Moods are words.** Mood tags render as text, not emoji pills, wherever they summarize a row.

### Entry Row (signature)
The core unit of the journal. Full width, 16px vertical padding, hairline bottom divider. Artwork thumbnail at 8px radius, song in Body Strong with artist in Graphite, the reflection in Newsreader, then Meta (date, contributor, mood words in Umber Gray). On web the same row becomes a two-column ruled list: a short descriptor left, song, reflection at reading size, and date right.

### Journal (build 22)
Months are chapters: the month in DM Serif at 28px ("November"), the year beside it in Umber Gray only when it isn't this one. Each row carries its day in a column on the left (the day in DM Serif, the weekday in Meta), only on the first moment of that day; lists that span years (browse, search, Shared) keep the date on the right instead.

### Capture (build 22)
The page is the song, then the writing. The song row changes the song; Identify is one round Fill button beside it. Details live in one glass capsule of icons above the keyboard (`CaptureToolbar`): prompts (lightbulb), photo, part, voice, mood, people, place, then "…" for date, album and the full-page writer. Nothing scrolls sideways and nothing is cut off. An icon goes ink and filled once it holds something, and what it holds reads in the entry as a Meta line under the song ("Nostalgic · With Sam"), not in the bar. While capture is blank, "More ways to start" opens the other ways in (drafts, Last week, From before, Your day).

### Empty states and errors
Empty is structure, not an illustration: an empty album's cover is a dashed "Add the first song" tile; an empty album in the grid shows its name in serif as its cover. Broken links, missing pages and the like share `EmptyState`: an icon, a serif title, one line, one button.

### Search
A capsule field (`TextField shape="search"`), no focus edge, with Cancel beside it on one row. Results end where the keyboard starts; the first is a larger "Top result". Covers carry no play badge until that one is loading or playing.

### Tracklist
A shared album shown as a record's tracklist: 2px ink top rule, serif title with a Meta count ("4 songs · 4 people"), numbered rows in tabular figures, song then artist, and the contributor's words in Newsreader.

### Inputs / Fields
- **Style:** Fill ground, no border at rest, 12px radius, DM Sans 16px. Placeholder, leading icon and clear (×) all in Field Gray; caret and selection in Terracotta Text. Focus draws a 1pt Umber edge (reserved at rest so nothing shifts). Search fields take `clearable`. `TextField` is the only field; never hand-roll one.
- **Writer:** the full-page writer has no field chrome at all: Newsreader at 22px/33px on paper, dividers only between sections.
- **Focus (web):** 2px terracotta outline, 4px offset, 6px radius.

### Navigation
- **Tab bar (build 22):** the system tab bar (`NativeTabs`): Liquid Glass on iOS 26, which floats clear of the home indicator and shrinks to the current tab while you scroll down; the classic bar before iOS 26. Three tabs (Journal, Albums, Rediscover) in SF Symbols, filled when selected, tinted ink; capture is the separate circle. New activity is a badge on Albums, never a count in the label.
- **Tab header (clean pass, 2026-12-16, "3+2"):** each tab's top is `TabScreen`, the iOS large-title pattern. At rest: the serif Headline title on the left, the actions on the right (Journal: view menu and avatar; Albums: New album; Rediscover: none), then the tab's own row if it has one (Yours / Shared, Rediscover's search). The title and that row scroll away with the content. Then there is no bar: paper under the clock fades into the page (no edge, no hairline, no glass; it's the page colour, night in dark), and a small serif label sits in it. On the Journal the label is the month you're reading ("November", "March 2025"); it crossfades in place when the month changes, nothing around it moves, and tapping it opens Jump to (a quick pick of the months with moments, by year). Albums and Rediscover show their own title there. The actions hide while you scroll down; a small scroll up brings them back on small paper discs with the float shadow (a hairline edge in dark), floating top-right over the fade with no bar or title; scrolling down hides them again. With Reduce Motion they fade without the slide. Tap the clock or the current tab to go to the top. Each action goes in `TabAction`, so every tab's buttons float the same way. Swiping between Yours and Shared blends the header between the two panes' scroll positions; pull to refresh draws the header down so the spinner shows above the title. Screens never style it (`scripts/design-lint.mjs` rejects `ScreenHeader` in a tab).
- **Mini player:** in the tab bar's bottom accessory, Apple Music's slot (`MiniPlayerAccessory`): cover, song, artist, play/pause and ✕, a hairline of progress, lit by the cover inside its capsule. Beside a minimized bar it shrinks to cover, song and play. Before iOS 26 it floats above the classic bar (`MiniPlayer`).
- **Glass:** `IconButton variant="glass"`, the capture circle and capture's toolbar use real Liquid Glass (`expo-glass-effect`) where the system has it, and the old frosted paper disc before iOS 26. Glass is for controls that float; content stays on paper.
- **Web nav:** the app icon tile (30px, 22.5% corners) beside the serif wordmark (24px DM Serif Display), on the night hero. Once the hero scrolls away, a frosted paper bar slides in with the same lockup and the App Store badge.
- **Record mark (web):** the icon's record (ink disc, terracotta label, serif S) drawn without its tile. The hero shows it sliding out of a song's sleeve; keep the S label visible whenever it appears.
- **Surfaces:** every surface is a full screen or a compact bottom sheet sized to content (Deep Paper, 20px top radius, grabber in Edge). No page-sheet cards that cover most of a screen.
- **Sheets:** a serif Title on the left and "Done" in ink on the right; quick picks apply as you tap, so Done only closes. Behind it, a faint warm scrim (`scrim`: ink at 16% on paper, night at 55% in dark) that fades in on its own while the sheet rises; never a grey panel sliding up with the sheet. Content is clipped to the sheet. Confirmations end in their own buttons (the action, then Cancel) with no header action. A sheet that opens another sheet waits for BottomSheet's `onClosed`; iOS won't present the second while the first is still leaving.
- **Pushed vs presented:** screens you drill into from a tab (friends, edit profile, help, settings, albums) push from the right with a back chevron and the edge swipe. Tasks present full screen with an ✕ (capture, the writer, song search, joining from a link). Leaving a task or presented screen is always the ✕ on the left (`ScreenHeader leading="close"`), never a Cancel word. Song, artist and album open full screen with a back chevron because they're reached from the moment overlay, and iOS turns a push over a modal into a page-sheet card.

### Menus and confirmations
- **Long-press opens the menu.** A long-press always opens the native iOS menu (`ContextMenuView`, `modules/context-menu`), with the destructive action last and in red. It never acts or confirms by itself. Keep a JS fallback for builds without the native view, and a quiet hint where the menu is the only way in ("Touch and hold a name for options.").
- **Confirms:** the title is a sentence-case question ("Remove Sam?", "Delete “Nostalgic”?"), the message one short consequence ("They'll leave your friends."), the button a sentence-case verb ("Remove", "Delete"). Curly quotes around names, "can't" not "cannot".
- **Errors:** an alert title says what didn't happen ("Couldn't remove friend", "Couldn't save profile"), never "Error"; the message comes from `friendlyError()`. A permission alert asks for it ("Allow camera access") and offers Open Settings.
- **Not found:** warm and plain: "This link doesn't work anymore", not "Invalid link".

### Device (web)
Real app screens shown in a CSS iPhone at true proportions (393:852, corner radius 16.5% of width), never mockup art. Its Lock Screen depicts iOS faithfully (system type for the clock, frosted widgets), with the Soundtracks widget title in DM Serif Display. Screens cross-fade with blur over 0.7s on `cubic-bezier(0.16, 1, 0.3, 1)`; with reduced motion they swap without transition.

### App Store Badge
Apple's official black badge artwork, unmodified, 50px tall, hover to 0.85 opacity. It is the web's primary button; no custom download buttons.

## Do's and Don'ts

### Do:
- **Do** take every value from `constants/theme.ts` (app) or the matching custom properties (web); paper is #FBF7F2 and ink #23222B on both.
- **Do** separate list items with hairline dividers in `divider` and let rows run full width.
- **Do** set anything a person wrote in Newsreader, upright, at reading size.
- **Do** show a song as name (600) then artist (400, Graphite).
- **Do** let artwork and photographs carry the color; keep the chrome paper, ink, or night.
- **Do** use an 8px terracotta dot for "something new", and Graphite for spinners.
- **Do** make every web section read fully without motion and on a phone.

### Don't:
- **Don't** use terracotta for body-size text or for more than one element per view.
- **Don't** box entries in filled cards or shadowed tiles; rows and hairlines only.
- **Don't** use pure grays (#999, rgba of black on white) or pure white text on night.
- **Don't** set UI copy in Newsreader or a reflection in DM Sans or the display face.
- **Don't** add shadows to things that are part of the page; shadow is for the capture button, lifted artwork, sheets and devices.
- **Don't** stack an uppercase tracked label above a title; let the serif title and Meta line carry hierarchy.
- **Don't** show counts on badges; a dot is the signal.
