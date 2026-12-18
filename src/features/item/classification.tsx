import { AudioLines, Disc3, FolderTree, Hash, Mic, MicVocal, Plus, CloudSun, type LucideIcon } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { TagDto } from "@/lib/hibiki/contracts";
import { Pill, Segmented, TagChip, Text } from "@/ui/primitives";
import { alpha, colors, fonts, groupColors, radius, space } from "@/ui/theme";
import { SourcePickerSheet } from "./source-picker";
import { TagPickerSheet } from "./tag-picker";
import { applyTagChange, setPerformance, toggleDraftTag, toggleVoice, type Draft } from "./tag-editing";
import { groupOf, groups, type Performance, type TagCatalog, type TagGroup } from "./taxonomy";

const icons: Record<TagGroup | "performance", LucideIcon> = {
  source: FolderTree, artist: MicVocal, genre: Disc3, mood: CloudSun, extra: Hash, performance: Mic,
};
const labels: Record<TagGroup, string> = { ...groups, extra: "Метки" };

/** «Разметка» of the record: groups of tags with autosave and the performance with voices. */
export function ClassificationForm({ draft, catalog, onChange, readOnly, onOpenTag }: {
  draft: Draft; catalog: TagCatalog; onChange: (draft: Draft) => void; readOnly: boolean; onOpenTag: (id: string) => void;
}) {
  const [picker, setPicker] = useState<TagGroup | null>(null);
  const [sources, setSources] = useState(false);
  const assigned = (group: TagGroup) => draft.tagIds.flatMap(id => catalog.byId.get(id) ?? []).filter(tag => groupOf(tag) === group);
  const all = (group: TagGroup) => catalog.active.filter(tag => groupOf(tag) === group);
  const toggle = (id: string) => onChange(toggleDraftTag(draft, id));

  const removable = (tags: TagDto[], path = false) => tags.map(tag => (
    <TagChip key={tag.id} large tag={{ ...tag, name: path ? catalog.paths(tag.id)[0] ?? tag.name : tag.name }}
      onPress={() => onOpenTag(tag.id)} onRemove={readOnly ? undefined : () => toggle(tag.id)} />
  ));
  const toggles = (group: TagGroup) => readOnly ? removable(assigned(group)) : all(group).map(tag => (
    <TagChip key={tag.id} large tag={tag} state={draft.tagIds.includes(tag.id) ? "on" : "off"} onPress={() => toggle(tag.id)} />
  ));
  const add = (group: TagGroup, label = "Добавить") => readOnly ? null : <AddChip label={label} onPress={() => setPicker(group)} />;
  const chipsOrAdder = (group: TagGroup) => all(group).length <= 24
    ? <>{toggles(group)}{add(group, "Новая")}</>
    : <>{removable(assigned(group))}{add(group)}</>;

  return (
    <View style={{ gap: space.lg }}>
      <Field group="source" empty={readOnly && !assigned("source").length}>
        {removable(assigned("source"), true)}
        {readOnly ? null : <AddChip label={assigned("source").length ? "Изменить" : "Выбрать"} onPress={() => setSources(true)} />}
      </Field>
      <Field group="artist" empty={readOnly && !assigned("artist").length}>{removable(assigned("artist"))}{add("artist")}</Field>
      <Field group="genre" empty={readOnly && !assigned("genre").length}>{chipsOrAdder("genre")}</Field>
      <Field group="mood" empty={readOnly && !assigned("mood").length}>{toggles("mood")}{add("mood", "Новая")}</Field>
      <Field group="extra" empty={readOnly && !assigned("extra").length}>{chipsOrAdder("extra")}</Field>
      <PerformanceField draft={draft} onChange={onChange} readOnly={readOnly} />
      {readOnly ? null : <>
        <TagPickerSheet visible={!!picker} onClose={() => setPicker(null)} group={picker ?? undefined}
          title={picker ? labels[picker] : undefined} selected={draft.tagIds}
          onApply={change => onChange(applyTagChange(draft, change))} />
        <SourcePickerSheet visible={sources} onClose={() => setSources(false)} catalog={catalog} selected={draft.tagIds} onToggle={toggle} />
      </>}
    </View>
  );
}

function Field({ group, empty, children }: { group: TagGroup | "performance"; empty?: boolean; children: ReactNode }) {
  const Icon = icons[group];
  const c = groupColors[group];
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.label}>
        <View style={[styles.icon, { backgroundColor: alpha(c, 0.14) }]}><Icon size={14} color={c} /></View>
        <Text variant="caption" style={{ color: c }}>{(group === "performance" ? "Исполнение" : labels[group]).toUpperCase()}</Text>
      </View>
      <View style={styles.wrap}>{empty ? <Text variant="small">Не указано</Text> : children}</View>
    </View>
  );
}

function AddChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [styles.add, pressed && { backgroundColor: colors.s2 }]}>
      <Plus size={14} color={colors.text2} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

const voices = [
  { value: "male" as const, name: "Мужской", color: "#8fb5ff" },
  { value: "female" as const, name: "Женский", color: "#f4a8c3" },
];
const performanceLabels: Record<Performance, string> = { unknown: "Не указано", ost: "Без вокала", vocal: "С вокалом" };

function PerformanceField({ draft, onChange, readOnly }: { draft: Draft; onChange: (draft: Draft) => void; readOnly: boolean }) {
  if (readOnly) {
    const voice = draft.voices.map(v => voices.find(x => x.value === v)?.name.toLocaleLowerCase()).join(" и ");
    return (
      <Field group="performance">
        <Text variant="body">{performanceLabels[draft.performance]}{draft.performance === "vocal" && voice ? ` · ${voice}` : ""}</Text>
      </Field>
    );
  }
  return (
    <Field group="performance">
      <View style={{ flex: 1, gap: space.sm }}>
        <Segmented value={draft.performance} onChange={value => onChange(setPerformance(draft, value))}
          options={(["unknown", "ost", "vocal"] as const).map(value => ({ value, label: performanceLabels[value] }))} />
        {draft.performance === "vocal" ? (
          <View style={styles.wrap}>
            {voices.map(v => (
              <TagChip key={v.value} large tag={{ name: v.name, color: v.color }} state={draft.voices.includes(v.value) ? "on" : "off"}
                onPress={() => onChange(toggleVoice(draft, v.value))} />
            ))}
            {!draft.voices.length ? <Pill label="Укажите голос" tone="warn" /> : null}
          </View>
        ) : draft.performance === "ost" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
            <AudioLines size={14} color={colors.text3} /><Text variant="small">Инструментальная запись</Text>
          </View>
        ) : null}
      </View>
    </Field>
  );
}

const styles = StyleSheet.create({
  label: { flexDirection: "row", alignItems: "center", gap: space.sm },
  icon: { width: 24, height: 24, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
  add: { height: 32, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderStyle: "dashed", borderColor: colors.line2,
    flexDirection: "row", alignItems: "center", gap: 6 },
  addText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text2 },
});
