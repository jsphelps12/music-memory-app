import { useMemo } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { AppImage } from "@/components/AppImage";
import { ArtworkPlaceholder } from "@/components/ArtworkPlaceholder";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import type { Song } from "@/types";

interface Props {
  visible: boolean;
  onClose: () => void;
  /** One line under the title: why there's a choice to make. */
  note: string;
  candidates: Song[];
  onSelect: (song: Song) => void;
  /** Adds "Search instead" under the list (it closes the sheet first). */
  onSearch?: () => void;
  /** Runs once the sheet is gone: open song search from here. */
  onClosed?: () => void;
}

/**
 * "Select the right match": a quick pick of catalog songs when the app
 * couldn't be sure which one was meant (a shared Spotify link, what another
 * app is playing on Android).
 */
export function SongMatchSheet({ visible, onClose, note, candidates, onSelect, onSearch, onClosed }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <BottomSheet visible={visible} onClose={onClose} onClosed={onClosed} title="Select the right match" maxHeight="75%">
      <Text style={styles.note}>{note}</Text>
      <FlatList
        data={candidates}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={() => onSelect(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.title} by ${item.artistName}`}
          >
            {item.artworkUrl ? (
              <AppImage source={{ uri: item.artworkUrl }} style={styles.artwork} />
            ) : (
              <ArtworkPlaceholder style={styles.artwork} />
            )}
            <View style={styles.info}>
              <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.artist} numberOfLines={1}>{item.artistName}</Text>
            </View>
          </Pressable>
        )}
        ListFooterComponent={
          onSearch ? (
            <Button testID="match-search-instead" label="Search instead" variant="text" icon="search" onPress={onSearch} style={styles.search} />
          ) : undefined
        }
      />
    </BottomSheet>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    note: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      color: theme.colors.textSecondary,
      paddingHorizontal: theme.spacing.xl,
      marginBottom: theme.spacing.sm,
    },
    list: {
      paddingHorizontal: theme.spacing.xl,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.md,
      paddingVertical: theme.spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
    pressed: { opacity: 0.6 },
    artwork: {
      width: 48,
      height: 48,
      borderRadius: theme.radii.sm,
    },
    info: {
      flex: 1,
    },
    title: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
    },
    artist: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    search: {
      marginTop: theme.spacing.sm,
    },
  });
}
