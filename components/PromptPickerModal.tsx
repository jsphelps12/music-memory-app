import { useMemo, useState } from "react";
import { Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { Word, WordRow } from "@/components/WordPicker";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { PROMPT_CATEGORIES } from "@/constants/Prompts";
import { CustomPromptCategory } from "@/types";
import { BottomSheet } from "@/components/BottomSheet";

interface Props {
  visible: boolean;
  onSelect: (prompt: string) => void;
  onClose: () => void;
  customCategories?: CustomPromptCategory[];
}

export function PromptPickerModal({ visible, onSelect, onClose, customCategories = [] }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [selectedCategory, setSelectedCategory] = useState(0);

  const allCategories = [
    ...PROMPT_CATEGORIES,
    ...customCategories.map((c) => ({
      label: c.label,
      prompts: c.starters.map((s) => ({ question: s, starter: s })),
    })),
  ];
  const category = allCategories[selectedCategory] ?? allCategories[0];

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Need a nudge?"
      minHeight="55%"
      maxHeight="65%"
    >
      {/* Categories: words, one line that scrolls (they work as tabs). */}
      <WordRow scroll accessibilityLabel="Kinds of prompt">
        {allCategories.map((cat, i) => (
          <Word
            key={cat.label}
            label={cat.label}
            selected={i === selectedCategory}
            onPress={() => setSelectedCategory(i)}
          />
        ))}
      </WordRow>

      {/* Prompts */}
      <ScrollView style={styles.promptsScroll} contentContainerStyle={styles.prompts}>
        {category.prompts.map((prompt) => (
          <Pressable
            key={prompt.question}
            style={({ pressed }) => [styles.promptRow, pressed && styles.pressed]}
            onPress={() => {
              onSelect(prompt.starter);
              onClose();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.promptText}>{prompt.question}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </BottomSheet>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    // Sized to its prompts and shrinks to fit the sheet. (flex: 1 had no
    // height to fill in a sheet sized to its content, so the list was empty.)
    promptsScroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    prompts: {
      paddingHorizontal: theme.spacing.xl,
    },
    promptRow: {
      paddingVertical: theme.spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
    pressed: { opacity: 0.6 },
    promptText: {
      ...theme.typography.body,
      color: theme.colors.text,
    },
  });
}
