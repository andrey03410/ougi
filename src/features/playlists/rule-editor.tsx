import { Minus, Plus, X } from "lucide-react-native";
import { useMemo } from "react";
import { StyleSheet, Switch, View } from "react-native";
import type { Rule, TagDto } from "@/lib/hibiki/contracts";
import { Button, Field, IconButton, Text } from "@/ui/primitives";
import { alpha, colors, radius, space } from "@/ui/theme";
import { ChoiceField, type Choice } from "./choice-sheet";
import { activeTags, HISTORY_CONDITIONS, historyRule, newRule, RULE_TYPES, tagPath, type HistoryRule, type RuleCatalog } from "./model";
import { RuleItemPicker } from "./rule-item-picker";

type Props = { library: RuleCatalog; rule: Rule; onChange: (rule: Rule) => void; playlistId?: string; depth?: number };

function numberOrUndefined(text: string): number | undefined {
  const value = text.trim() === "" ? undefined : Number(text.replace(",", "."));
  return value === undefined || !Number.isFinite(value) ? undefined : value;
}

/** Site RuleEditor: one rule, nested rules indented in alternating cards. */
export function RuleEditor({ library, rule, onChange, playlistId, depth = 0 }: Props) {
  const tags = useMemo(() => activeTags(library.tags), [library.tags]);
  const byId = useMemo(() => new Map<string, TagDto>(tags.map(t => [t.id, t])), [tags]);
  const tagChoices: Choice<string>[] = useMemo(() => tags.map(t => ({ value: t.id, label: t.name, hint: tagPath(t, byId) })), [tags, byId]);
  const child = (next: Rule, index: number, list: Rule[]) => list.map((r, i) => (i === index ? next : r));
  return (
    <View style={[styles.box, { backgroundColor: depth % 2 ? colors.s1 : alpha(colors.accent, 0.05) }]}>
      <Text variant="caption">{depth === 0 ? "СОСТАВ" : `ПРАВИЛО ${depth + 1}`}</Text>
      <ChoiceField title={`Тип правила ${depth + 1}`} value={rule.type} options={RULE_TYPES}
        onChange={type => type !== rule.type && onChange(newRule(type, library, playlistId))} />

      {rule.type === "history" ? (
        <>
          <ChoiceField label="Условие" value={rule.condition}
            options={Object.entries(HISTORY_CONDITIONS).map(([value, label]) => ({ value: value as HistoryRule["condition"], label }))}
            onChange={condition => onChange(historyRule(condition))} />
          {rule.condition === "skipped-at-least" ? (
            <Field label="Минимум быстрых пропусков" keyboardType="number-pad" value={rule.count === undefined ? "" : String(rule.count)}
              onChangeText={text => onChange({ ...rule, count: numberOrUndefined(text) })} />
          ) : null}
          {rule.condition === "last-started-before" ? (
            <Field label="Дней с последнего запуска, больше" keyboardType="number-pad" value={rule.days === undefined ? "" : String(rule.days)}
              onChangeText={text => onChange({ ...rule, days: numberOrUndefined(text) })} />
          ) : null}
        </>
      ) : null}

      {rule.type === "items" ? <RuleItemPicker ids={rule.ids} onChange={ids => onChange({ type: "items", ids })} /> : null}

      {rule.type === "tag" ? (
        <>
          <ChoiceField label="Тег" title="Выберите тег" placeholder="Выберите тег" value={rule.id}
            options={rule.id && !byId.has(rule.id) ? [{ value: rule.id, label: "Прежнее точное назначение" }, ...tagChoices] : tagChoices}
            onChange={id => onChange({ type: "tag", id })} />
          {byId.get(rule.id)?.group === "source" ? (
            <View style={styles.switchRow}>
              <Text variant="body" style={{ flex: 1 }}>Включая дочерние теги</Text>
              <Switch value={!!rule.descendants} onValueChange={on => onChange({ ...rule, descendants: on })}
                trackColor={{ true: colors.accent, false: colors.s3 }} thumbColor={colors.text} accessibilityLabel="Включая дочерние теги" />
            </View>
          ) : null}
        </>
      ) : null}

      {rule.type === "playlist" ? (
        <>
          <ChoiceField label="Плейлист" title="Выберите плейлист" placeholder="Выберите плейлист" value={rule.id}
            options={library.playlists.filter(p => p.id !== playlistId).map(p => ({ value: p.id, label: p.title }))}
            onChange={id => onChange({ ...rule, id })} />
          <Text variant="small">Изменения вложенного плейлиста обновят эту подборку. Циклы запрещены.</Text>
        </>
      ) : null}

      {rule.type === "filter" ? (
        <>
          <ChoiceField label="Тип записи" value={rule.kind ?? "any"}
            options={[{ value: "any", label: "Аудио и видео" }, { value: "audio", label: "Только аудио" }, { value: "video", label: "Только видео" }]}
            onChange={kind => {
              const next = { ...rule };
              if (kind === "any") delete next.kind; else next.kind = kind;
              onChange(next);
            }} />
          <ChoiceField label="Локальный файл" value={rule.local === undefined ? "any" : String(rule.local) as "true" | "false"}
            options={[{ value: "any", label: "Любой источник" }, { value: "true", label: "Есть на устройстве" }, { value: "false", label: "Нет локального файла" }]}
            onChange={local => {
              const next = { ...rule };
              if (local === "any") delete next.local; else next.local = local === "true";
              onChange(next);
            }} />
          <Field label="Длительность от, сек." keyboardType="number-pad" placeholder="Без минимума"
            value={rule.minDuration === undefined ? "" : String(rule.minDuration)}
            onChangeText={text => {
              const next = { ...rule }; const value = numberOrUndefined(text);
              if (value === undefined) delete next.minDuration; else next.minDuration = value;
              onChange(next);
            }} />
          <Field label="Длительность до, сек." keyboardType="number-pad" placeholder="Без максимума"
            value={rule.maxDuration === undefined ? "" : String(rule.maxDuration)}
            onChangeText={text => {
              const next = { ...rule }; const value = numberOrUndefined(text);
              if (value === undefined) delete next.maxDuration; else next.maxDuration = value;
              onChange(next);
            }} />
        </>
      ) : null}

      {rule.type === "union" || rule.type === "intersection" ? (
        <>
          <Text variant="small">
            {rule.type === "union"
              ? "Запись попадёт в подборку, если подходит хотя бы под одно правило. Повторы убираются."
              : "Запись должна подходить под каждое из правил ниже."}
          </Text>
          {rule.rules.map((nested, index) => (
            <View key={index} style={{ gap: space.xs }}>
              <View style={styles.childHead}>
                <Text variant="caption" style={{ flex: 1, color: colors.accent }}>{index ? (rule.type === "union" ? "ИЛИ" : "И") : "ПРАВИЛО"}</Text>
                <IconButton icon={X} label={`Удалить правило ${index + 1}`} size={16}
                  onPress={() => onChange({ ...rule, rules: rule.rules.filter((_, i) => i !== index) })} />
              </View>
              <RuleEditor library={library} rule={nested} playlistId={playlistId} depth={depth + 1}
                onChange={next => onChange({ ...rule, rules: child(next, index, rule.rules) })} />
            </View>
          ))}
          <Button compact icon={Plus} label="Добавить правило" disabled={depth >= 10} style={{ alignSelf: "flex-start" }}
            onPress={() => onChange({ ...rule, rules: [...rule.rules, { type: "tag", id: tags[0]?.id ?? "" }] })} />
        </>
      ) : null}

      {rule.type === "difference" ? (
        <>
          <Text variant="caption" style={{ color: colors.ok }}>ДОБАВИТЬ</Text>
          <RuleEditor library={library} rule={rule.include} playlistId={playlistId} depth={depth + 1}
            onChange={include => onChange({ ...rule, include })} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Minus size={13} color={colors.danger} />
            <Text variant="caption" style={{ color: colors.danger }}>ИСКЛЮЧИТЬ</Text>
          </View>
          <RuleEditor library={library} rule={rule.exclude} playlistId={playlistId} depth={depth + 1}
            onChange={exclude => onChange({ ...rule, exclude })} />
          <Text variant="small">Исключение имеет приоритет, даже если запись подходит под добавление.</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, padding: space.md, gap: space.sm, borderLeftWidth: 2, borderLeftColor: alpha(colors.accent, 0.35) },
  childHead: { flexDirection: "row", alignItems: "center" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
});
