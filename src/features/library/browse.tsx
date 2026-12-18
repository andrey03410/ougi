import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { mediaWord, plural } from "@/lib/format";
import { Cover, Text } from "@/ui/primitives";
import { tagColor } from "@/ui/tag-colors";
import { alpha, radius, space } from "@/ui/theme";
import type { CatalogTag } from "./taxonomy";

/** One section tile of the browse view (BrowseGrid of the site). */
export const BrowseTile = memo(function BrowseTile({ tag, count, sections, cover, width, onPress }: {
  tag: CatalogTag; count: number; sections: number; cover?: string; width: number; onPress: (id: string) => void;
}) {
  const color = tagColor(tag);
  return (
    <Pressable onPress={() => onPress(tag.id)} accessibilityRole="button" accessibilityLabel={`Раздел ${tag.name}`}
      style={({ pressed }) => [styles.tile, { width }, pressed && { opacity: 0.8 }]}>
      <View style={[styles.cover, { borderColor: alpha(color, 0.4) }]}>
        <Cover uri={cover} seed={tag.name} size={width - 2} rounded={radius.md} />
      </View>
      <Text variant="bodyStrong" numberOfLines={1} style={{ color }}>{tag.name}</Text>
      <Text variant="small" numberOfLines={1}>
        {count.toLocaleString("ru-RU")} {mediaWord(count)}{sections ? ` · ${sections} ${plural(sections, "раздел", "раздела", "разделов")}` : ""}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  tile: { gap: 4, marginBottom: space.lg },
  cover: { borderRadius: radius.md, borderWidth: 1, overflow: "hidden" },
});
