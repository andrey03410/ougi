// Port of hibiki/apps/web/src/TagEditor.tsx and ClassificationEditor (GroupSelect, TagPicker) for touch.
import { Check, ChevronDown, ChevronRight, Search, Square, SquareCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { TagDto } from "@/lib/hibiki/contracts";
import { useCanEdit } from "@/lib/offline";
import { Button, Field, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { toast, toastError } from "@/ui/toast";
import { alpha, colors, fonts, radius, space } from "@/ui/theme";
import { saveNote, useSaveTag } from "./data";
import { noteFor, type NotesIndex } from "./tag-directory";
import { groupKeys, groupOf, groups, type TagCatalog, type TagGroup } from "./taxonomy";

const swatches = ["#b6a0ed", "#92b8a5", "#ddb18a", "#8faed3", "#d494a8", "#c4bd80", "#7cbcb8", "#b5b5bc"];
const hex = /^#[a-f\d]{6}$/i;

export function TagEditorSheet({ visible, tag, section, catalog, notes, onClose }: {
  visible: boolean;
  tag?: TagDto;
  section: TagGroup;
  catalog: TagCatalog;
  notes?: NotesIndex;
  onClose: (savedId?: string) => void;
}) {
  const save = useSaveTag();
  const canEdit = useCanEdit();
  const [name, setName] = useState("");
  const [group, setGroup] = useState<TagGroup>(section);
  const [parents, setParents] = useState<string[]>([]);
  const [aliases, setAliases] = useState("");
  const [color, setColor] = useState(swatches[0]!);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [parentsOpen, setParentsOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    setName(tag?.name ?? "");
    setGroup(tag ? groupOf(tag) : section);
    setParents(tag?.parentIds ?? []);
    setAliases((tag?.aliases ?? []).join("\n"));
    const initial = tag?.color && hex.test(tag.color) ? tag.color : swatches[0]!;
    setColor(initial);
    setCustom(swatches.includes(initial) ? "" : initial);
    setNote("");
    setParentsOpen(false);
    setError("");
  }, [visible, tag, section]);

  const busy = save.isPending;
  async function submit() {
    setError("");
    try {
      const saved = await save.mutateAsync({ id: tag?.id, input: {
        name: name.trim(), color, group,
        aliases: aliases.split(/\r?\n/).map(a => a.trim()).filter(Boolean),
        parentIds: group === "source" ? parents : [],
      } });
      if (!tag && note.trim()) await saveNote("tag", saved.id, note).catch(toastError);
      toast(tag ? "Тег обновлён" : "Тег создан");
      onClose(saved.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Sheet visible={visible} onClose={() => { if (!busy) onClose(); }} title={tag ? "Изменить тег" : "Новый тег"} full
      footer={<>
        <Button label="Отмена" style={{ flex: 1 }} disabled={busy} onPress={() => onClose()} />
        <Button label="Сохранить" kind="primary" style={{ flex: 1 }} busy={busy}
          disabled={!name.trim() || !canEdit} onPress={() => void submit()} />
      </>}>
      {!canEdit ? <Text variant="small" style={{ color: colors.warn }}>Нет сети — изменения недоступны</Text> : null}
      <Field label="Название" value={name} maxLength={200} onChangeText={setName} placeholder="Например, Для работы"
        autoFocus={!tag} returnKeyType="done" />
      <GroupPicker value={group} onChange={setGroup} />
      <Field label="Псевдонимы (по одному на строку)" value={aliases} onChangeText={setAliases} multiline
        autoCapitalize="none" />
      {group === "source" ? (
        <View style={{ gap: space.sm }}>
          <Pressable accessibilityRole="button" onPress={() => setParentsOpen(o => !o)} style={styles.disclosure}>
            {parentsOpen ? <ChevronDown size={18} color={colors.text2} /> : <ChevronRight size={18} color={colors.text2} />}
            <Text variant="bodyStrong" style={{ flex: 1 }}>Родители в дереве</Text>
            <Text variant="small">{parents.length}</Text>
          </Pressable>
          {parentsOpen ? <ParentPicker catalog={catalog} ids={parents} excludeId={tag?.id} onChange={setParents} /> : null}
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <Text variant="caption">ЦВЕТ</Text>
        <View style={styles.swatches} accessibilityLabel="Цвет тега">
          {swatches.map(value => (
            <Pressable key={value} accessibilityRole="button" accessibilityLabel={"Цвет " + value}
              accessibilityState={{ selected: color === value }}
              onPress={() => { setColor(value); setCustom(""); }}
              style={[styles.swatch, { backgroundColor: value }, color === value && styles.swatchOn]}>
              {color === value ? <Check size={18} color={colors.accentInk} /> : null}
            </Pressable>
          ))}
        </View>
        <Field placeholder="Другой цвет, например #a1b2c3" value={custom} autoCapitalize="none" autoCorrect={false}
          maxLength={7} onChangeText={value => { setCustom(value); if (hex.test(value)) setColor(value.toLowerCase()); }} />
      </View>
      {tag ? <NoteBlock id={tag.id} saved={noteFor(notes, "tag", tag.id) ?? ""} />
        : <Field label="Заметка" value={note} onChangeText={setNote} multiline maxLength={4000} placeholder="Личный текст" />}
      {error ? <Text variant="small" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text> : null}
    </Sheet>
  );
}

function GroupPicker({ value, onChange }: { value: TagGroup; onChange: (value: TagGroup) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption">РАЗДЕЛ</Text>
      <View style={styles.groups}>
        {groupKeys.map(key => {
          const on = key === value;
          return (
            <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(key)}
              style={[styles.groupChip, on && { backgroundColor: alpha(colors.accent, 0.18), borderColor: colors.accent }]}>
              <Text style={[styles.groupText, on && { color: colors.accent }]}>{groups[key]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ParentPicker({ catalog, ids, excludeId, onChange }: {
  catalog: TagCatalog; ids: string[]; excludeId?: string; onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const choices = catalog.find(query, "source").filter(t => t.id !== excludeId);
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.search}>
        <Search size={16} color={colors.text3} />
        <Field style={{ flex: 1, backgroundColor: "transparent", paddingHorizontal: 0 }} value={query} onChangeText={setQuery}
          placeholder="Название или псевдоним" accessibilityLabel="Найти в разделе «Источник»" />
      </View>
      {choices.slice(0, 200).map(tag => {
        const on = ids.includes(tag.id);
        return (
          <Pressable key={tag.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={styles.check}
            onPress={() => onChange(on ? ids.filter(id => id !== tag.id) : [...ids, tag.id])}>
            {on ? <SquareCheck size={20} color={colors.accent} /> : <Square size={20} color={colors.text3} />}
            <Text style={{ flex: 1 }} numberOfLines={2}>{catalog.paths(tag.id).join(" / ")}</Text>
          </Pressable>
        );
      })}
      {!choices.length ? <Text variant="small">{query ? "Совпадений нет" : "Пока нет значений"}</Text> : null}
      {choices.length > 200 ? <Text variant="small">Уточните поиск: показаны первые 200</Text> : null}
    </View>
  );
}

/** The site's NoteEditor for an existing tag: saved separately from the tag form. */
function NoteBlock({ id, saved }: { id: string; saved: string }) {
  const canEdit = useCanEdit();
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function write(text: string) {
    setBusy(true);
    try {
      await saveNote("tag", id, text);
      setDraft(undefined);
      toast(text.trim() ? "Заметка сохранена" : "Заметка удалена");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: space.sm }}>
      <Field label="Заметка" value={draft ?? saved} onChangeText={setDraft} multiline maxLength={4000}
        placeholder="Личный текст" editable={canEdit && !busy} />
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button label="Сохранить заметку" compact busy={busy} disabled={!canEdit || draft === undefined || draft === saved}
          onPress={() => void write(draft ?? "")} />
        {saved ? <Button label="Удалить заметку" compact kind="ghost" disabled={!canEdit || busy} onPress={() => void write("")} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  disclosure: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  swatchOn: { borderWidth: 2, borderColor: colors.text },
  groups: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  groupChip: { minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line2,
    justifyContent: "center" },
  groupText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text2 },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md,
    paddingHorizontal: space.md },
  check: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
});
