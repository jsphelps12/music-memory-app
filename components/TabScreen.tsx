import { ComponentRef, ReactNode, Ref, useEffect, useMemo, useState } from "react";
import {
  FlatList,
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
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { PaneSwitcher, type Pane } from "@/components/PaneSwitcher";
import { TabScreenContext, useTabScroll, type TabScreenScroll } from "@/hooks/useTabScroll";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";

// The slim bar is paper whose lower edge fades into the page: no hairline,
// no glass (Josh's pick, 2026-12-16; tinted Liquid Glass smudged the covers
// passing under it). Content stays on paper.
/** How far the bar's edge fades into the page. */
const EDGE = 14;

/** The bar: the big title's row at rest, the slim bar once scrolled. */
const BAR = 52;
/** Before the header is measured: the title row and the Yours/Shared labels. */
const FIRST_GUESS = BAR + 40;

interface Props {
  /** The big title at rest; the small centered one in the slim bar. */
  title: string;
  /** Trailing actions. They stay put: in the title's row at rest, in the slim bar once scrolled. */
  actions?: ReactNode;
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
 * A tab's page (Journal, Albums, Rediscover) with the iOS large-title header
 * (DESIGN.md, Navigation): the big serif title, and the Yours/Shared labels
 * or search under it, scroll away with the content; once they're gone a slim
 * bar holds a small centered title and the same actions, on paper whose
 * edge fades into the page.
 *
 * The header floats over the panes rather than living inside each list, so
 * it doesn't slide sideways with a swipe between Yours and Shared, and both
 * panes stay mounted (CLAUDE.md, view toggling). Each list pads its content
 * by the header's height and reports its scroll (hooks/useTabScroll); the
 * header follows the pane on screen, blending between the two mid-swipe.
 * A pull moves it down with the content, so the refresh spinner shows above
 * the title, as in iOS. Content that doesn't scroll sits in TabScreenInset.
 *
 * Every tab uses this as is: no per-tab spacing (scripts/design-lint.mjs).
 */
export function TabScreen({
  title,
  actions,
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

  const [top, setTop] = useState(FIRST_GUESS);
  const [actionsWidth, setActionsWidth] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const height = useSharedValue(FIRST_GUESS);
  const scrolls = useSharedValue<number[]>([0, 0]);
  const position = useSharedValue(0);

  // A hidden switch leaves only the first pane.
  const paned = !!panes && showSwitch;
  useEffect(() => {
    if (!paned) position.set(0);
  }, [paned, position]);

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
  // The slim bar comes in over the second half of the title's row.
  const barProgress = useDerivedValue(() =>
    interpolate(offset.get(), [BAR / 2, BAR], [0, 1], Extrapolation.CLAMP)
  );
  const barStyle = useAnimatedStyle(() => ({ opacity: barProgress.get() }));
  // Once it's in, the bar takes touches (nothing hidden under it is tapped).
  useAnimatedReaction(
    () => barProgress.get() > 0.5,
    (now, before) => {
      if (now !== before) runOnJS(setCollapsed)(now);
    }
  );

  const onHeaderLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    height.set(h);
    setTop(h);
  };

  const ctx = useMemo<TabScreenScroll>(() => ({ scrolls, top }), [scrolls, top]);
  const titleRoom = actionsWidth > 0 ? actionsWidth + theme.spacing.md : 0;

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

      <View style={[styles.bar, { height: insets.top + BAR }]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, barStyle]} pointerEvents={collapsed ? "auto" : "none"}>
          <View style={styles.barPaper} />
          <LinearGradient
            colors={[theme.colors.background, fadeOut(theme.colors.background)]}
            style={styles.barEdge}
            pointerEvents="none"
          />
        </Animated.View>
        <Animated.View
          style={[styles.barTitle, { top: insets.top, paddingHorizontal: titleRoom + theme.spacing.sm }, barStyle]}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={styles.barTitleText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {title}
          </Text>
        </Animated.View>
        {actions ? (
          <View
            style={[styles.actions, { top: insets.top }]}
            onLayout={(e) => setActionsWidth(Math.round(e.nativeEvent.layout.width))}
          >
            {actions}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The same #rrggbb at zero alpha, so the edge doesn't fade through gray. */
function fadeOut(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}00` : "transparent";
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
  const { onScroll, top } = useTabScroll(active, offset);
  return (
    <Animated.ScrollView
      {...rest}
      onScroll={onScroll}
      scrollEventThrottle={16}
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
  const { onScroll, top } = useTabScroll(active, offset);
  const List = Animated.FlatList as unknown as typeof FlatList<T>;
  return (
    <List
      {...rest}
      onScroll={onScroll as unknown as FlatListProps<T>["onScroll"]}
      scrollEventThrottle={16}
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
  const { onScroll, top } = useTabScroll(active, offset);
  const List = AnimatedSectionList as unknown as typeof SectionList<T, S>;
  return (
    <List
      {...rest}
      onScroll={onScroll as unknown as SectionListProps<T, S>["onScroll"]}
      scrollEventThrottle={16}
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
    bar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
    },
    barPaper: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: theme.colors.background,
    },
    barEdge: {
      position: "absolute",
      left: 0,
      right: 0,
      top: "100%",
      height: EDGE,
    },
    barTitle: {
      position: "absolute",
      left: 0,
      right: 0,
      height: BAR,
      alignItems: "center",
      justifyContent: "center",
    },
    barTitleText: {
      ...theme.typography.title,
      color: theme.colors.text,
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
