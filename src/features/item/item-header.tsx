import { router } from "expo-router";
import { Heart, Link2, MonitorPlay, Play } from "lucide-react-native";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { formatDuration } from "@/lib/format";
import { playItems } from "@/lib/player";
import { DownloadButton } from "@/features/downloads/download-button";
import { Button, IconButton, ProgressRing, QualityBadge, TagChip, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { toastError } from "@/ui/toast";
import { ItemCover } from "./item-cover";
import { qualityTitle } from "./item-model";
import { invalidateLibrary, setItemCache } from "./queries";
import { missingLabels, groupKeys, groupOf, type TagCatalog } from "./taxonomy";
import type { completeness } from "./tag-editing";

export function ItemHeader({ item, catalog, tagIds, progress, readOnly, snapshotArtwork }: {
  item: ItemDto; catalog: TagCatalog; tagIds: string[]; progress: ReturnType<typeof completeness>;
  readOnly: boolean; snapshotArtwork?: string | null;
}) {
  const { width } = useWindowDimensions();
  const size = Math.min(width - space.xl * 2, 260);
  const [favorite, setFavorite] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const isFavorite = favorite ?? !!item.favorite;
  const own = item.sources.some(source => !source.shared && source.provider === "local" && source.fileId);
  const playable = item.sources.some(source => source.status !== "unavailable") || own;

  async function toggleFavorite() {
    if (busy) return;
    setBusy(true);
    const next = !isFavorite;
    setFavorite(next);
    try {
      // PATCH /items/:id accepts favorite and works with the device token.
      const saved = await api<ItemDto>(`/items/${encodeURIComponent(item.id)}`, "PATCH", { favorite: next });
      if (saved?.id) setItemCache(saved);
      invalidateLibrary();
    } catch (e) {
      setFavorite(!next);
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  function play() {
    playItems([item], 0);
    router.push("/player");
  }

  const subtitle = [item.originalTitle && item.originalTitle !== item.title ? item.originalTitle : "", item.kind === "video" ? "Видео" : "Аудио",
    formatDuration(item.duration)].filter(Boolean).join(" · ");
  const tags = tagIds.flatMap(id => catalog.byId.get(id) ?? [])
    .sort((a, b) => groupKeys.indexOf(groupOf(a)) - groupKeys.indexOf(groupOf(b)));
  const missing = progress.missing.map(key => missingLabels[key].toLocaleLowerCase()).join(", ");
  return (
    <View style={{ alignItems: "center", gap: space.md }}>
      <ItemCover item={item} snapshotArtwork={snapshotArtwork} size={size} />
      <View style={{ alignSelf: "stretch", gap: 4 }}>
        <Text variant="hero" selectable>{item.title}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
          <Text variant="small">{subtitle}</Text>
          {item.audioQuality ? <QualityBadge quality={{ label: item.audioQuality.label, class: item.audioQuality.class }} /> : null}
        </View>
        {item.audioQuality ? <Text variant="small" style={{ color: colors.text3 }}>{qualityTitle(item.audioQuality)}</Text> : null}
        {item.shared ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
            <Link2 size={13} color={colors.text2} />
            <Text variant="small">Поделился {item.shared.sharedBy}</Text>
            {!item.shared.available && !own ? <Text variant="small" style={{ color: colors.danger }}>· Доступ закрыт</Text> : null}
          </View>
        ) : null}
      </View>
      <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Button kind="primary" icon={item.kind === "video" ? MonitorPlay : Play} label={item.kind === "video" ? "Смотреть" : "Играть"}
          disabled={!playable} onPress={play} style={{ flex: 1 }} />
        {own ? <DownloadButton kind="item" target={item.id} title={item.title} ids={[item.id]} /> : null}
        <IconButton icon={Heart} label={isFavorite ? "Убрать из избранного" : "Добавить в избранное"} active={isFavorite}
          disabled={readOnly || busy} onPress={() => void toggleFavorite()} />
      </View>
      <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <ProgressRing value={progress.done / progress.total} />
        <Text variant="small" style={{ flex: 1 }}>
          Разметка {progress.done} из {progress.total}{missing ? ` · не хватает: ${missing}` : " · заполнена"}
        </Text>
      </View>
      {tags.length ? (
        <View style={{ alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
          {tags.map(tag => (
            <TagChip key={tag.id} tag={{ ...tag, name: groupOf(tag) === "source" ? catalog.paths(tag.id)[0] ?? tag.name : tag.name }}
              onPress={() => router.push({ pathname: "/", params: { tag: tag.id } })} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
