import { router, Stack, useLocalSearchParams } from "expo-router";
import { CircleAlert, Cloud, LoaderCircle, MoreVertical, WifiOff } from "lucide-react-native";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOffline } from "@/lib/offline";
import { AboutPanel } from "@/features/item/about-panel";
import { ClassificationForm } from "@/features/item/classification";
import { ExternalUsesPanel } from "@/features/item/external-use";
import { HistorySummary } from "@/features/item/history-summary";
import { ItemHeader } from "@/features/item/item-header";
import { ItemMenu } from "@/features/item/item-menu";
import { useItemRecord, useTagCatalog } from "@/features/item/queries";
import { SourcesPanel } from "@/features/item/sources-panel";
import { completeness } from "@/features/item/tag-editing";
import { useClassification, type SaveStatus } from "@/features/item/use-classification";
import { VisualEditor } from "@/features/item/visual-editor";
import { Button, Empty, IconButton, Screen, Skeleton, Text } from "@/ui/primitives";
import { alpha, colors, fonts, radius, space } from "@/ui/theme";

type Tab = "tags" | "about" | "sources" | "visual" | "history";

/** Record screen: the site's item drawer as a pushed screen. */
export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const record = useItemRecord(id);
  const [menu, setMenu] = useState(false);
  const canEdit = useCanEdit();
  const item = record.item;
  const readOnly = !canEdit || record.fromSnapshot;

  return (
    <Screen>
      <Stack.Screen options={{
        title: "",
        headerRight: item ? () => <IconButton icon={MoreVertical} label="Ещё" onPress={() => setMenu(true)} /> : undefined,
      }} />
      {item ? <ItemBody key={item.id} item={item} readOnly={readOnly} refreshing={record.refreshing}
        onRefresh={() => void record.refetch()} />
        : record.loading ? <Loading />
        : (
          <Empty
            title={record.error instanceof ApiError && record.error.status === 404 ? "Запись не найдена" : "Не удалось открыть запись"}
            text={record.error ? (record.error as Error).message : "Без сети доступны только записи из снимка медиатеки."}
            action={<View style={{ flexDirection: "row", gap: space.sm }}>
              <Button label="Назад" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
              <Button kind="primary" label="Повторить" onPress={() => void record.refetch()} />
            </View>}
          />
        )}
      {item ? <ItemMenu item={item} visible={menu} onClose={() => setMenu(false)} readOnly={readOnly} /> : null}
    </Screen>
  );
}

function ItemBody({ item, readOnly, refreshing, onRefresh }: { item: ItemDto; readOnly: boolean; refreshing: boolean; onRefresh: () => void }) {
  const insets = useSafeAreaInsets();
  const { catalog } = useTagCatalog(item.tags);
  const { draft, change, status } = useClassification(item, catalog);
  const snapshotArtwork = useOffline(s => s.snapshot[item.id]?.artworkPath);
  const [tab, setTab] = useState<Tab>("tags");
  const progress = completeness(draft, catalog);
  const openTag = (tagId: string) => router.push({ pathname: "/", params: { tag: tagId } });
  const tabs: [Tab, string][] = [
    ["tags", "Разметка"], ["about", "Название и заметка"],
    ["sources", `Источники${item.sources.length ? " · " + item.sources.length : ""}`], ["visual", "Видеоряд"], ["history", "История"],
  ];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + 40 + insets.bottom, gap: space.lg }}
        keyboardShouldPersistTaps="handled"
        refreshControl={readOnly ? undefined : <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {readOnly ? (
          <View style={styles.offline}>
            <WifiOff size={16} color={colors.warn} />
            <Text variant="small" style={{ flex: 1, color: colors.text }}>Нет сети — изменения недоступны. Доступны просмотр и прослушивание.</Text>
          </View>
        ) : null}
        <ItemHeader item={item} catalog={catalog} tagIds={draft.tagIds} progress={progress} readOnly={readOnly} snapshotArtwork={snapshotArtwork} />
        <ExternalUsesPanel item={item} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }} style={{ marginHorizontal: -space.lg }}>
          <View style={{ width: space.lg }} />
          {tabs.map(([key, label]) => {
            const on = tab === key;
            return (
              <Pressable key={key} onPress={() => setTab(key)} hitSlop={4} accessibilityRole="tab" accessibilityState={{ selected: on }}
                style={[styles.tab, on && { backgroundColor: alpha(colors.accent, 0.16) }]}>
                <Text style={[styles.tabText, on && { color: colors.accent }]}>{label}</Text>
              </Pressable>
            );
          })}
          <View style={{ width: space.lg }} />
        </ScrollView>
        {tab === "tags" ? <ClassificationForm draft={draft} catalog={catalog} onChange={change} readOnly={readOnly} onOpenTag={openTag} /> : null}
        {tab === "about" ? <AboutPanel item={item} readOnly={readOnly} /> : null}
        {tab === "sources" ? <SourcesPanel item={item} readOnly={readOnly} onChanged={onRefresh} /> : null}
        {tab === "visual" ? <VisualEditor key={item.id} item={item} readOnly={readOnly} onChanged={onRefresh} /> : null}
        {tab === "history" ? <HistorySummary id={item.id} readOnly={readOnly} /> : null}
      </ScrollView>
      {readOnly ? null : <SaveBar status={status} bottom={insets.bottom} />}
    </View>
  );
}

function SaveBar({ status, bottom }: { status: SaveStatus; bottom: number }) {
  const Icon = status === "saving" ? LoaderCircle : status === "error" ? CircleAlert : Cloud;
  const color = status === "error" ? colors.danger : colors.text3;
  return (
    <View style={[styles.saveBar, { paddingBottom: Math.max(bottom, space.sm) }]} accessibilityLiveRegion="polite">
      <Icon size={14} color={color} />
      <Text variant="small" style={{ color }}>
        {status === "saving" ? "Сохраняем…" : status === "error" ? "Не сохранено" : "Изменения сохраняются сразу"}
      </Text>
    </View>
  );
}

function Loading() {
  return (
    <View style={{ padding: space.lg, gap: space.md, alignItems: "center" }}>
      <Skeleton width={240} height={240} style={{ borderRadius: 18 }} />
      <Skeleton height={28} />
      <Skeleton width="60%" height={16} />
      <Skeleton height={44} />
      <Skeleton height={120} />
    </View>
  );
}

const styles = StyleSheet.create({
  offline: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderRadius: radius.md,
    backgroundColor: alpha(colors.warn, 0.1) },
  tab: { height: 40, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: "center", backgroundColor: colors.s1 },
  tabText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text2 },
  saveBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: space.xs, paddingTop: space.sm, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
