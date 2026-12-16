import { ComponentRef, ReactNode, Ref, createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
  type FlatListProps,
  type LayoutChangeEvent,
  type ScrollViewProps,
  type SectionListProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  ReduceMotion,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { PaneSwitcher, type Pane } from "@/components/PaneSwitcher";
import { TabScreenContext, useTabScroll, type TabScreenScroll } from "@/hooks/useTabScroll";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { withAlpha } from "@/lib/coverColor";

// Once the big title has scrolled away there is no bar: a soft paper fade
// under the clock with a small serif label (the month on the Journal), and
// the tab's buttons hidden until a small scroll up brings them back as
// floating discs (Josh's pick, 2026-12-16, "3+2"). Content stays on paper.

/** The big title's row, where the buttons sit at rest. */
const BAR = 52;
/** Before the header is measured: the title row and the Yours/Shared labels. */
const FIRST_GUESS = BAR + 40;
/** The label under the clock: from just above the safe area, this tall. */
const LABEL_TOP = -2;
const LABEL_HEIGHT = 28;
/** How far below the clock the paper fades out. */
const FADE = 76;
/** A floating button's disc. */
const DISC = 36;
/** How far the buttons rise once scrolled, so they sit level with the label. */
const LIFT = BAR / 2 - (LABEL_TOP + LABEL_HEIGHT / 2);
/** Scroll this far up (pt, between two events) to bring the buttons back; down to hide them. */
const REVEAL_UP = 6;
const HIDE_DOWN = 4;

/** How far the header has collapsed (0 at rest, 1 once the title's gone): TabAction's disc follows it. */
const DiscContext = createContext<SharedValue<number> | null>(null);

interface Props {
  /** The big title at rest; the label under the clock once scrolled, unless `label` says otherwise. */
  title: string;
  /** What the label under the clock says once scrolled (the Journal: the month on screen). */
  label?: string;
  /** Tapping the label (the Journal: pick a month to jump to). */
  onLabelPress?: () => void;
  labelAccessibilityHint?: string;
  /**
   * Trailing buttons, each in a TabAction: in the title's row at rest; once
   * scrolled, hidden until a small scroll up brings them back as discs.
   */
  actions?: ReactNode;
  /** Keep the buttons up while scrolled (select mode's Done). */
  holdActions?: boolean;
  /** Under the title, scrolling away with it (Rediscover's search, a refresh banner). */
  accessory?: ReactNode;
  /** Yours / Shared: one child per pane (PaneSwitcher), the labels under the title. */
  panes?: readonly Pane[];
  showSwitch?: boolean;
  swipeEnabled?: boolean;
  onPaneChange?: (key: string, via: "tap" | "swipe") => void;
  /** One child per pane with `panes`; otherwise the tab's content. */
  children: ReactNode | readonly ReactNode[];
}

/**
 * A tab's page (Journal, Albums, Rediscover) with its header (DESIGN.md,
 * Navigation, "Tab header"): the big serif title, and the Yours/Shared labels
 * or search under it, scroll away with the content. Once they're gone,
 * a paper fade under the clock holds a small serif label, and the buttons
 * (TabAction) come back as floating discs on a small scroll up and hide
 * again on the way down.
 *
 * The header floats over the panes rather than living inside each list, so
 * it doesn't slide sideways with a swipe between Yours and Shared, and both
 * panes stay mounted (CLAUDE.md, view toggling). Each list pads its content
 * by the header's height and reports its scroll (hooks/useTabScroll); the
 * header follows the pane on screen, blending between the two mid-swipe.
 * A pull moves it down with the content, so the refresh spinner shows above
 * the title, as in iOS. Content that doesn't scroll sits in TabScreenInset.
 * Only the list on screen answers a tap on the clock.
 *
 * Every tab uses this as is: no per-tab spacing (scripts/design-lint.mjs).
 */
export function TabScreen({
  title,
  label,
  onLabelPress,
  labelAccessibilityHint,
  actions,
  holdActions = false,
  accessory,
  panes,
  showSwitch = true,
  swipeEnabled = true,
  onPaneChange,
  children,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const [top, setTop] = useState(FIRST_GUESS);
  const [actionsWidth, setActionsWidth] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [actionsLive, setActionsLive] = useState(true);
  const [pane, setPane] = useState(0);
  const height = useSharedValue(FIRST_GUESS);
  const scrolls = useSharedValue<number[]>([0, 0]);
  const position = useSharedValue(0);
  const hold = useSharedValue(holdActions);
  useEffect(() => {
    hold.set(holdActions);
  }, [hold, holdActions]);

  // A hidden switch leaves only the first pane.
  const paned = !!panes && showSwitch;
  useEffect(() => {
    if (!paned) position.set(0);
  }, [paned, position]);
  useAnimatedReaction(
    () => Math.round(position.get()),
    (now, before) => {
      if (now !== before) runOnJS(setPane)(now);
    }
  );

  // How far the header has scrolled: the pane on screen's offset, blended
  // between the two while swiping. Negative on a pull.
  const offset = useDerivedValue(() => {
    const all = scrolls.get();
    const p = position.get();
    const i = Math.max(0, Math.floor(p));
    const a = all[i] ?? 0;
    const b = all[i + 1] ?? a;
    return a + (b - a) * (p - i);
  });
  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(offset.get(), height.get()) }],
  }));
  // The fade and its label come in over the second half of the title's row.
  const collapse = useDerivedValue(() =>
    interpolate(offset.get(), [BAR / 2, BAR], [0, 1], Extrapolation.CLAMP)
  );
  const fadeStyle = useAnimatedStyle(() => ({ opacity: collapse.get() }));
  useAnimatedReaction(
    () => collapse.get() > 0.5,
    (now, before) => {
      if (now !== before) runOnJS(setCollapsed)(now);
    }
  );

  // Once collapsed, the buttons are away until a small scroll up and go
  // again on the way down. Back near the top they're simply at rest.
  const shown = useSharedValue(0);
  const wantShown = useSharedValue(0);
  const lastOffset = useSharedValue(0);
  useAnimatedReaction(
    () => offset.get(),
    (o) => {
      const d = o - lastOffset.get();
      lastOffset.set(o);
      let want = wantShown.get();
      if (o <= BAR / 2) want = 0;
      else if (d > HIDE_DOWN) want = 0;
      else if (d < -REVEAL_UP) want = 1;
      if (want !== wantShown.get()) {
        wantShown.set(want);
        // A fade either way, Reduce Motion included (it only drops the slide).
        shown.set(withTiming(want, { duration: 200, reduceMotion: ReduceMotion.Never }));
      }
    }
  );
  useAnimatedReaction(
    () => collapse.get() < 0.5 || wantShown.get() === 1 || hold.get(),
    (now, before) => {
      if (now !== before) runOnJS(setActionsLive)(now);
    }
  );
  const actionsStyle = useAnimatedStyle(() => {
    const c = collapse.get();
    const s = hold.get() ? 1 : shown.get();
    const slide = reduceMotion ? 0 : -(1 - s) * c * 8;
    return {
      opacity: 1 - c + c * s,
      transform: [{ translateY: -c * LIFT + slide }],
    };
  });

  const onHeaderLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    height.set(h);
    setTop(h);
  };

  const ctx = useMemo<TabScreenScroll>(() => ({ scrolls, top, pane }), [scrolls, top, pane]);
  const titleRoom = actionsWidth > 0 ? actionsWidth + theme.spacing.md : 0;
  const shownLabel = label ?? title;
  const fadeHeight = insets.top + FADE;
  const solidTo = (insets.top + LABEL_TOP + LABEL_HEIGHT) / fadeHeight;

  const renderHeader = (labels: ReactNode) => (
    // box-none: the title passes touches to the list under it, so a drag
    // that starts on the title scrolls, as on iOS.
    <Animated.View style={[styles.header, headerStyle]} onLayout={onHeaderLayout} pointerEvents="box-none">
      <View style={[styles.titleRow, { paddingRight: theme.spacing.xl + titleRoom }]} pointerEvents="none">
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.5}>
          {title}
        </Text>
      </View>
      {accessory}
      {labels}
    </Animated.View>
  );

  return (
    <View style={styles.container}>
      <View style={[styles.content, { marginTop: insets.top }]}>
        <TabScreenContext.Provider value={ctx}>
          {panes ? (
            <PaneSwitcher
              panes={panes}
              showSwitch={showSwitch}
              swipeEnabled={swipeEnabled}
              onPaneChange={onPaneChange}
              renderHeader={renderHeader}
              onPosition={(p) => position.set(p)}
            >
              {children as readonly ReactNode[]}
            </PaneSwitcher>
          ) : (
            <>
              {children}
              {renderHeader(null)}
            </>
          )}
        </TabScreenContext.Provider>
      </View>

      {/* Paper under the clock, fading into the page; no edge, no bar. */}
      <Animated.View style={[styles.fade, { height: fadeHeight }, fadeStyle]} pointerEvents="box-none">
        <LinearGradient
          colors={[
            theme.colors.background,
            theme.colors.background,
            withAlpha(theme.colors.background, 0.8),
            withAlpha(theme.colors.background, 0.35),
            withAlpha(theme.colors.background, 0),
          ]}
          locations={[0, solidTo, solidTo + 14 / fadeHeight, solidTo + 32 / fadeHeight, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View
          style={[styles.labelRow, { top: insets.top + LABEL_TOP, paddingHorizontal: titleRoom + theme.spacing.sm }]}
          pointerEvents={collapsed ? "box-none" : "none"}
        >
          <Pressable
            onPress={onLabelPress}
            disabled={!onLabelPress}
            hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
            style={styles.labelHit}
            accessibilityRole={onLabelPress ? "button" : "header"}
            accessibilityLabel={shownLabel}
            accessibilityHint={labelAccessibilityHint}
            accessibilityElementsHidden={!collapsed}
            importantForAccessibility={collapsed ? "auto" : "no-hide-descendants"}
          >
            {/* Keyed: a new month crossfades in over the old one, which
                fades out where it was; nothing around it moves. */}
            <Animated.Text
              key={shownLabel}
              entering={FadeIn.duration(180).reduceMotion(ReduceMotion.Never)}
              exiting={FadeOut.duration(180).reduceMotion(ReduceMotion.Never)}
              style={styles.labelText}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {shownLabel}
            </Animated.Text>
          </Pressable>
        </View>
      </Animated.View>

      {actions ? (
        <DiscContext.Provider value={collapse}>
          <Animated.View
            style={[styles.actions, { top: insets.top }, actionsStyle]}
            pointerEvents={actionsLive ? "box-none" : "none"}
            // Hidden buttons are hidden from VoiceOver too, like the label.
            accessibilityElementsHidden={!actionsLive}
            importantForAccessibility={actionsLive ? "auto" : "no-hide-descendants"}
            onLayout={(e) => setActionsWidth(Math.round(e.nativeEvent.layout.width))}
          >
            {actions}
          </Animated.View>
        </DiscContext.Provider>
      ) : null}
    </View>
  );
}

/**
 * One of a tab's buttons (TabScreen `actions`): plain in the title's row at
 * rest; once scrolled it floats on a small raised disc with the float
 * shadow (a pill around a text button), so it reads over whatever passes
 * under it, in light and dark.
 */
export function TabAction({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const progress = useContext(DiscContext);
  const [wide, setWide] = useState(false);
  const discStyle = useAnimatedStyle(() => ({ opacity: progress ? progress.get() : 0 }));
  return (
    <View style={styles.action} onLayout={(e) => setWide(e.nativeEvent.layout.width > DISC + 12)}>
      <Animated.View style={[wide ? styles.pill : styles.disc, discStyle]} pointerEvents="none" />
      {children}
    </View>
  );
}

/**
 * Content in a TabScreen pane that doesn't scroll (a spinner, an error, a
 * skeleton): starts below the header, and puts the header back at rest.
 */
export function TabScreenInset({ children }: { children: ReactNode }) {
  const { top } = useTabScroll();
  return <View style={[insetStyles.fill, { paddingTop: top }]}>{children}</View>;
}

const insetStyles = StyleSheet.create({ fill: { flex: 1 } });

/**
 * A pane's scrolling list: the plain list with its content padded below the
 * header and its scroll driving it (hooks/useTabScroll). `active` false for
 * a list mounted behind another; `offset` mirrors where it's scrolled.
 */
type TabListExtra = { active?: boolean; offset?: SharedValue<number> };

const AnimatedSectionList = Animated.createAnimatedComponent(SectionList);

/** The list's own content style, with the header's height added to its top padding. */
function belowHeader(style: StyleProp<ViewStyle>, top: number): StyleProp<ViewStyle> {
  const own = StyleSheet.flatten(style)?.paddingTop;
  return [style, { paddingTop: (typeof own === "number" ? own : 0) + top }];
}

export function TabScrollView({
  active,
  offset,
  contentContainerStyle,
  ...rest
}: ScrollViewProps & TabListExtra & { ref?: Ref<ComponentRef<typeof ScrollView>> }) {
  const { onScroll, top, onScreen } = useTabScroll(active, offset);
  return (
    <Animated.ScrollView
      {...rest}
      onScroll={onScroll}
      scrollEventThrottle={16}
      scrollsToTop={active !== false && onScreen}
      contentContainerStyle={belowHeader(contentContainerStyle, top)}
    />
  );
}

export function TabFlatList<T>({
  active,
  offset,
  contentContainerStyle,
  ...rest
}: FlatListProps<T> & TabListExtra & { ref?: Ref<FlatList<T>> }) {
  const { onScroll, top, onScreen } = useTabScroll(active, offset);
  const List = Animated.FlatList as unknown as typeof FlatList<T>;
  return (
    <List
      {...rest}
      onScroll={onScroll as unknown as FlatListProps<T>["onScroll"]}
      scrollEventThrottle={16}
      scrollsToTop={active !== false && onScreen}
      contentContainerStyle={belowHeader(contentContainerStyle, top)}
    />
  );
}

export function TabSectionList<T, S>({
  active,
  offset,
  contentContainerStyle,
  ...rest
}: SectionListProps<T, S> & TabListExtra & { ref?: Ref<SectionList<T, S>> }) {
  const { onScroll, top, onScreen } = useTabScroll(active, offset);
  const List = AnimatedSectionList as unknown as typeof SectionList<T, S>;
  return (
    <List
      {...rest}
      onScroll={onScroll as unknown as SectionListProps<T, S>["onScroll"]}
      scrollEventThrottle={16}
      scrollsToTop={active !== false && onScreen}
      contentContainerStyle={belowHeader(contentContainerStyle, top)}
    />
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    // Below the status bar; anything scrolled up past it is clipped there.
    content: {
      flex: 1,
      overflow: "hidden",
    },
    // On paper, so a list scrolled under it while pinned stays hidden.
    header: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: theme.colors.background,
    },
    titleRow: {
      height: BAR,
      justifyContent: "center",
      paddingLeft: theme.spacing.xl,
    },
    title: {
      ...theme.typography.headline,
      color: theme.colors.text,
    },
    fade: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
    },
    labelRow: {
      position: "absolute",
      left: 0,
      right: 0,
      height: LABEL_HEIGHT,
      alignItems: "center",
      justifyContent: "center",
    },
    labelHit: {
      minWidth: 88,
      height: LABEL_HEIGHT,
      alignItems: "center",
      justifyContent: "center",
    },
    labelText: {
      fontFamily: theme.fonts.display,
      fontSize: theme.fontSize.callout,
      color: theme.colors.text,
    },
    action: {
      minWidth: DISC,
      height: DISC,
      alignItems: "center",
      justifyContent: "center",
    },
    // Raised, not paper: on Night, paper on paper vanished. A hairline
    // keeps the edge where the shadow can't (dark on dark).
    disc: {
      position: "absolute",
      width: DISC,
      height: DISC,
      borderRadius: DISC / 2,
      backgroundColor: theme.colors.elevated,
      borderWidth: theme.isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: theme.colors.border,
      ...theme.shadows.float,
    },
    pill: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: -theme.spacing.xs,
      right: -theme.spacing.xs,
      borderRadius: DISC / 2,
      backgroundColor: theme.colors.elevated,
      borderWidth: theme.isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: theme.colors.border,
      ...theme.shadows.float,
    },
    // The gutter, like the title; the avatar's 44pt target sits in it.
    actions: {
      position: "absolute",
      right: theme.spacing.xl,
      height: BAR,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.xs,
    },
  });
}
