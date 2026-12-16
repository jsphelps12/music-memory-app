import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import PagerView from "react-native-pager-view";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { needsResync, restingPage } from "@/lib/paneSwitch";
import { TabPaneContext } from "@/hooks/useTabScroll";

/** How long a label tap's scroll gets before checking it landed. */
const SETTLE_CHECK_MS = 600;
/** Between the two steps of a nudge, so the pager sees two changes, not one. */
const RESYNC_STEP_MS = 60;

export interface Pane {
  key: string;
  label: string;
  /** An unread dot after the label (terracotta: it's a signal). */
  dot?: boolean;
  testID?: string;
}

interface Props {
  /** Exactly the panes to show, left to right ("Yours", "Shared"). */
  panes: readonly Pane[];
  /** One child per pane, in the same order. */
  children: readonly ReactNode[];
  /**
   * false: no labels and no swiping, only the first pane (a person with no
   * friends and nothing shared sees just their own things). Flipping it keeps
   * the first pane mounted, so the switch can appear once data loads without
   * resetting that pane.
   */
  showSwitch?: boolean;
  /**
   * false: a swipe no longer moves between panes (the labels still do), e.g.
   * while the Journal is selecting moments. Default true.
   */
  swipeEnabled?: boolean;
  /** Called when the visible pane changes, saying whether a label tap or a swipe did it. */
  onPaneChange?: (key: string, via: "tap" | "swipe") => void;
  /**
   * TabScreen's collapsing header: the labels go inside it (it floats over
   * the panes and scrolls away with them) instead of sitting above the pager.
   */
  renderHeader?: (labels: ReactNode) => ReactNode;
  /** Where the pager is, continuously while swiping (0 = the first pane). */
  onPosition?: (position: number) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Yours / Shared inside a tab (Journal, Albums): text labels with an ink
 * underline under the active one, and a horizontal swipe between the panes.
 * Both panes stay mounted (CLAUDE.md, view toggling), so switching back keeps
 * each list's scroll position. Swiping moves between panes here, never
 * between tabs (the tab bar doesn't swipe).
 */
export function PaneSwitcher({
  panes,
  children,
  showSwitch = true,
  swipeEnabled = true,
  onPaneChange,
  renderHeader,
  onPosition,
  style,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const pagerRef = useRef<PagerView>(null);
  // The selected label. Follows the pager's own reports (onPageSelected).
  const [index, setIndex] = useState(0);
  // The pane last reported through onPaneChange. A ref, not `index`: the
  // pager's events can arrive before a re-render, and comparing against a
  // stale `index` dropped a real report, leaving the label and the pane apart.
  const reportedRef = useRef(0);
  // The page actually on screen, from the pager's scroll events, and whether
  // any have arrived yet (see lib/paneSwitch).
  const restingRef = useRef(0);
  const scrollSeenRef = useRef(false);
  // The echo of a nudge's first step, which mustn't move the label.
  const ignoreSelectRef = useRef<number | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const timers = timersRef;
    return () => timers.current.forEach(clearTimeout);
  }, []);

  // Hidden, the pager drops to its first pane (below); start from there.
  useEffect(() => {
    if (showSwitch) return;
    restingRef.current = 0;
    reportedRef.current = 0;
  }, [showSwitch]);

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms));
  };

  const show = (i: number, via: "tap" | "swipe") => {
    setIndex(i);
    if (i === reportedRef.current) return;
    reportedRef.current = i;
    const key = panes[i]?.key;
    if (key) onPaneChange?.(key, via);
  };

  // A label tap. The native pager (a SwiftUI TabView on iOS) can take the new
  // page without scrolling to it: the underline moved, the pane didn't, until
  // a swipe. So once the scroll has had time, check where the pager actually
  // rests and, if it isn't the tapped pane, nudge it: first onto the page it
  // shows (so its selection and the screen agree again), then to the tapped one.
  const select = (i: number) => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    ignoreSelectRef.current = null;
    show(i, "tap");
    pagerRef.current?.setPage(i);
    later(() => {
      const from = restingRef.current;
      // A swipe since the tap wins: it's where the person went.
      if (reportedRef.current !== i) return;
      if (!pagerRef.current || !needsResync(from, i, scrollSeenRef.current)) return;
      ignoreSelectRef.current = from;
      pagerRef.current.setPageWithoutAnimation(from);
      later(() => {
        ignoreSelectRef.current = null;
        pagerRef.current?.setPage(i);
      }, RESYNC_STEP_MS);
    }, SETTLE_CHECK_MS);
  };

  // Hidden, the pager holds only the first pane, so a switch shown again
  // starts there too.
  if (!showSwitch && index !== 0) setIndex(0);

  // One tree either way: hiding the switch drops the labels and the other
  // panes but keeps the PagerView, so the first pane isn't remounted when the
  // switch appears (that would lose its list's scroll position).
  const shownChildren = showSwitch ? children : children.slice(0, 1);

  const labels = showSwitch ? (
    // box-none: a drag that starts between the labels reaches the list.
    <View style={styles.labels} accessibilityRole="tablist" pointerEvents="box-none">
      {panes.map((pane, i) => {
        const active = i === index;
        return (
          <Pressable
            key={pane.key}
            testID={pane.testID}
            onPress={() => select(i)}
            hitSlop={8}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={pane.dot ? `${pane.label}, new` : pane.label}
            style={styles.label}
          >
            <View style={styles.labelRow}>
              <Text style={[styles.labelText, active && styles.labelTextActive]}>{pane.label}</Text>
              {pane.dot ? <View style={styles.dot} /> : null}
            </View>
            <View style={[styles.underline, active && styles.underlineActive]} />
          </Pressable>
        );
      })}
    </View>
  ) : null;

  return (
    <View style={[styles.fill, style]}>
      {renderHeader ? null : labels}
      <PagerView
        ref={pagerRef}
        style={styles.fill}
        initialPage={0}
        scrollEnabled={showSwitch && swipeEnabled}
        onPageSelected={(e) => {
          const i = e.nativeEvent.position;
          if (i === ignoreSelectRef.current) {
            ignoreSelectRef.current = null;
            return;
          }
          show(i, "swipe");
        }}
        onPageScroll={(e) => {
          scrollSeenRef.current = true;
          onPosition?.(e.nativeEvent.position + e.nativeEvent.offset);
          const page = restingPage(e.nativeEvent.position, e.nativeEvent.offset);
          if (page !== null) restingRef.current = page;
        }}
      >
        {shownChildren.map((child, i) => (
          <View key={panes[i]?.key ?? i} style={styles.fill} collapsable={false}>
            <TabPaneContext.Provider value={i}>{child}</TabPaneContext.Provider>
          </View>
        ))}
      </PagerView>
      {renderHeader ? renderHeader(labels) : null}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    fill: {
      flex: 1,
    },
    labels: {
      flexDirection: "row",
      gap: theme.spacing.lg,
      // The page gutter, the same as the tab title (TabScreen), so the labels line
      // up under it on every tab. Deliberately not overridable.
      paddingHorizontal: theme.spacing.xl,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
    label: {
      paddingTop: theme.spacing.xs,
    },
    labelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingBottom: theme.spacing.sm,
    },
    labelText: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
    },
    labelTextActive: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: theme.colors.accent, // design-lint-ignore: the 8px new-activity dot on a pane label
    },
    underline: {
      height: 2,
      borderRadius: 1,
      backgroundColor: "transparent",
    },
    underlineActive: {
      backgroundColor: theme.colors.text,
    },
  });
}
