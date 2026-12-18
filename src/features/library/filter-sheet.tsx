import { ArrowLeft, AudioWaveform, Check, CloudSun, Disc3, Hash, MicVocal } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Switch, View } from "react-native";
import { Button, Field, QualityBadge, Segmented, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { tagColor } from "@/ui/tag-colors";
import { colors, space } from "@/ui/theme";
import { ChoiceChips, CheckRow, Label, NavRow } from "./controls";
import { clearGroup, facetOptions, selectedIn, setGroupMode, toggleTag } from "./filters";
import { qualityChecked, qualityClassHints, qualityFacetGroups, toggleQuality } from "./quality";
import {
  changeLibrarySort, libraryFilterConditions, libraryKinds, libraryProviders, librarySorts, libraryStatuses, offlineSorts,
  resetLibraryFilters, type LibrarySearch, type LibrarySort,
} from "./search";
import { missingLabels, type TagCatalog, type TagGroup } from "./taxonomy";

type Counts = Readonly<Record<string, number>> | undefined;
type Props = {
  search: LibrarySearch;
  onChange: (next: (current: LibrarySearch) => LibrarySearch) => void;
  catalog: TagCatalog;
  counts: Counts;
  audioCounts: Counts;
  /** Lists the snapshot: only the filters the phone can answer. */
  offline: boolean;
};

const facetGroups = [
  { group: "artist", label: "Исполнитель", icon: MicVocal },
  { group: "genre", label: "Жанр", icon: Disc3 },
  { group: "mood", label: "Настроение", icon: CloudSun },
  { group: "extra", label: "Метки", icon: Hash },
] as const;

type Page = { kind: "main" } | { kind: "facet"; group: TagGroup; label: string } | { kind: "quality" };

/** The site's facet bar, «Качество» and «Ещё» popovers in one sheet with pages. */
export function FilterSheet({ visible, onClose, ...props }: Props & { visible: boolean; onClose: () => void }) {
  const [page, setPage] = useState<Page>({ kind: "main" });
  useEffect(() => { if (!visible) setPage({ kind: "main" }); }, [visible]);
  const { search, onChange, catalog } = props;
  const back = () => setPage({ kind: "main" });
  let title = "Фильтры";
  let body: ReactNode;
  let footer: ReactNode;
  if (page.kind === "facet") {
    title = page.label;
    body = <FacetPage {...props} group={page.group} label={page.label} onBack={back} />;
    const selected = selectedIn(search, catalog, page.group);
    footer = <>
      {selected.length ? <Button label="Сбросить" onPress={() => onChange(current => clearGroup(current, catalog, page.group))} style={{ flex: 1 }} /> : null}
      <Button kind="primary" label="Готово" onPress={back} style={{ flex: 1 }} />
    </>;
  } else if (page.kind === "quality") {
    title = "Качество звука";
    body = <QualityPage {...props} onBack={back} />;
    footer = <>
      {search.audioQuality.length ? <Button label="Сбросить" onPress={() => onChange(current => ({ ...current, audioQuality: [] }))} style={{ flex: 1 }} /> : null}
      <Button kind="primary" label="Готово" onPress={back} style={{ flex: 1 }} />
    </>;
  } else {
    body = <MainPage {...props} open={setPage} />;
    const any = search.tagIds.length || libraryFilterConditions(search).length;
    footer = <>
      {any ? <Button label="Сбросить всё" onPress={() => onChange(current => ({ ...resetLibraryFilters(current), query: current.query }))} style={{ flex: 1 }} /> : null}
      <Button kind="primary" label="Готово" onPress={onClose} style={{ flex: 1 }} />
    </>;
  }
  return <Sheet visible={visible} onClose={onClose} title={title} footer={footer} full>{body}</Sheet>;
}

function MainPage({ search, onChange, catalog, offline, open }: Props & { open: (page: Page) => void }) {
  const set = <K extends keyof LibrarySearch>(field: K, value: LibrarySearch[K]) => onChange(current => ({ ...current, [field]: value }));
  const perf = search.performanceFilter ?? "";
  const vocal = perf === "vocal" || perf === "male" || perf === "female";
  const missing = search.missingGroup || (search.needsClassification ? "incomplete" : "");
  return <>
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">Только избранное</Text>
      </View>
      <Switch value={search.favoriteOnly} onValueChange={value => set("favoriteOnly", value)} accessibilityLabel="Только избранное"
        trackColor={{ true: colors.accent, false: colors.s3 }} thumbColor={colors.text} />
    </View>
    <Label>Исполнение</Label>
    <Segmented value={vocal ? "vocal" : perf || "any"} onChange={value => set("performanceFilter", value === "any" ? "" : value as LibrarySearch["performanceFilter"])}
      options={[{ value: "any", label: "Любое" }, { value: "ost", label: "OST" }, { value: "vocal", label: "Вокал" }]} />
    {vocal ? (
      <Segmented value={perf} onChange={value => set("performanceFilter", value)}
        options={[{ value: "vocal", label: "Любой голос" }, { value: "male", label: "Муж." }, { value: "female", label: "Жен." }]} />
    ) : null}
    <Label>Теги</Label>
    <View>
      {facetGroups.map(facet => {
        const chosen = selectedIn(search, catalog, facet.group);
        const names = chosen.map(id => catalog.byId.get(id)?.name).filter(Boolean).join(", ");
        const Icon = facet.icon;
        return <NavRow key={facet.group} label={facet.label} value={names} badge={chosen.length} icon={<Icon size={18} color={colors.text2} />}
          onPress={() => open({ kind: "facet", group: facet.group, label: facet.label })} />;
      })}
      <NavRow label="Качество" badge={search.audioQuality.length} icon={<AudioWaveform size={18} color={colors.text2} />}
        onPress={() => open({ kind: "quality" })} />
    </View>
    <Label>Тип записи</Label>
    <Segmented value={search.kind || "all"} onChange={value => set("kind", value === "all" ? "" : value as LibrarySearch["kind"])}
      options={Object.entries(libraryKinds).map(([value, label]) => ({ value: value || "all", label }))} />
    <Label>Длительность, сек.</Label>
    <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
      <View style={{ flex: 1 }}><Field keyboardType="numeric" placeholder="от" value={search.minDuration} accessibilityLabel="Длительность от"
        onChangeText={value => set("minDuration", value.replace(",", "."))} /></View>
      <Text variant="small">—</Text>
      <View style={{ flex: 1 }}><Field keyboardType="numeric" placeholder="до" value={search.maxDuration} accessibilityLabel="Длительность до"
        onChangeText={value => set("maxDuration", value.replace(",", "."))} /></View>
    </View>
    {offline ? (
      <Text variant="small">Без сети фильтры разметки, доступности и даты недоступны: медиатека ищется по снимку на телефоне.</Text>
    ) : <>
      <Label>Разметка</Label>
      <ChoiceChips value={missing} onChange={value => onChange(current => ({ ...current, needsClassification: !!value,
        missingGroup: value && value !== "incomplete" ? value as LibrarySearch["missingGroup"] : undefined }))}
        options={[{ value: "", label: "Все записи" }, { value: "incomplete", label: "Требуют разметки" },
          ...Object.entries(missingLabels).map(([value, label]) => ({ value, label: `Не указано · ${label}` }))]} />
      <Label>Где доступно</Label>
      <ChoiceChips value={search.provider} onChange={value => set("provider", value)}
        options={Object.entries(libraryProviders).map(([value, label]) => ({ value: value as LibrarySearch["provider"], label }))} />
      <Label>Доступность</Label>
      <ChoiceChips value={search.availability} onChange={value => set("availability", value)}
        options={Object.entries(libraryStatuses).map(([value, label]) => ({ value: value as LibrarySearch["availability"], label }))} />
      <Label>Дата добавления (ГГГГ-ММ-ДД)</Label>
      <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
        <View style={{ flex: 1 }}><Field placeholder="с" value={search.addedFrom} accessibilityLabel="Добавлено с" keyboardType="numbers-and-punctuation"
          onChangeText={value => set("addedFrom", value.trim())} /></View>
        <Text variant="small">—</Text>
        <View style={{ flex: 1 }}><Field placeholder="по" value={search.addedThrough} accessibilityLabel="Добавлено по" keyboardType="numbers-and-punctuation"
          onChangeText={value => set("addedThrough", value.trim())} /></View>
      </View>
    </>}
  </>;
}

function BackRow({ onBack }: { onBack: () => void }) {
  return (
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Назад к фильтрам" hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 }}>
      <ArrowLeft size={18} color={colors.accent} />
      <Text variant="bodyStrong" style={{ color: colors.accent }}>Все фильтры</Text>
    </Pressable>
  );
}

function FacetPage({ search, onChange, catalog, counts, group, label, onBack }: Props & { group: TagGroup; label: string; onBack: () => void }) {
  const [query, setQuery] = useState("");
  const selected = selectedIn(search, catalog, group);
  const all = !!search.tagAll?.includes(group);
  const { present, absent } = facetOptions(catalog, group, query, counts, selected);
  const limit = 200;
  const option = (tag: (typeof present)[number], zero = false) => (
    <CheckRow key={tag.id} label={tag.name} checked={selected.includes(tag.id)} color={tagColor(tag)} dim={zero}
      count={counts ? counts[tag.id] ?? 0 : undefined} onPress={() => onChange(current => toggleTag(current, catalog, tag.id))} />
  );
  return <>
    <BackRow onBack={onBack} />
    <Segmented value={all ? "all" : "any"} onChange={value => onChange(current => setGroupMode(current, group, value === "all"))}
      options={[{ value: "any", label: "Любой из" }, { value: "all", label: "Все выбранные" }]} />
    <Text variant="small">{selected.length > 1 ? (all ? "Нужны все выбранные" : "Подходит любой из выбранных") : "Поиск и по псевдонимам"}</Text>
    <Field placeholder={`Найти: ${label.toLocaleLowerCase()}`} value={query} onChangeText={setQuery} autoCorrect={false} />
    <View>
      {present.length ? <Label>{counts ? "В текущей выдаче" : "Все значения"}</Label> : null}
      {present.slice(0, limit).map(tag => option(tag))}
      {present.length > limit ? <Text variant="small">Показаны первые {limit}. Уточните поиск.</Text> : null}
      {absent.length ? <Label>Не встречаются здесь</Label> : null}
      {absent.slice(0, 60).map(tag => option(tag, true))}
      {!present.length && !absent.length ? <Text variant="small">{query ? "Ничего не найдено" : "В этой группе пока нет тегов"}</Text> : null}
    </View>
  </>;
}

function QualityPage({ search, onChange, audioCounts, onBack }: Props & { onBack: () => void }) {
  const selected = search.audioQuality;
  const groups = qualityFacetGroups(audioCounts, selected);
  return <>
    <BackRow onBack={onBack} />
    {groups.map(group => (
      <View key={group.value}>
        <CheckRow label={group.label} checked={qualityChecked(selected, group.value)} count={audioCounts ? group.count : undefined}
          left={<QualityBadge quality={{ class: group.value, label: group.label }} />}
          onPress={() => onChange(current => ({ ...current, audioQuality: toggleQuality(current.audioQuality, group.value, group) }))} />
        <Text variant="caption" style={{ marginLeft: 36, marginBottom: 4 }}>{qualityClassHints[group.value]}</Text>
        <View style={{ marginLeft: 24 }}>
          {group.formats.map(format => (
            <CheckRow key={format.value} label={format.label} checked={qualityChecked(selected, format.value)} dim={!format.count}
              count={audioCounts ? format.count : undefined}
              onPress={() => onChange(current => ({ ...current, audioQuality: toggleQuality(current.audioQuality, format.value, group) }))} />
          ))}
        </View>
      </View>
    ))}
    {!groups.length ? <Text variant="small">{audioCounts ? "Нет проанализированных локальных файлов" : "Считаем…"}</Text> : null}
    <Text variant="small">Записи без локального файла не показываются.</Text>
  </>;
}

/** The site's sort menu. */
export function SortSheet({ visible, onClose, search, onChange, offline }: {
  visible: boolean; onClose: () => void; search: LibrarySearch; offline: boolean;
  onChange: (next: (current: LibrarySearch) => LibrarySearch) => void;
}) {
  const sorts = (Object.keys(librarySorts) as LibrarySort[]).filter(sort => !offline || offlineSorts.includes(sort) || sort === search.sort);
  return (
    <Sheet visible={visible} onClose={onClose} title="Порядок">
      <View>
        {sorts.map(sort => {
          const on = search.sort === sort;
          return (
            <Pressable key={sort} accessibilityRole="radio" accessibilityState={{ checked: on }}
              onPress={() => { onChange(current => changeLibrarySort(current, sort)); onClose(); }}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48, paddingHorizontal: 4 },
                pressed && { backgroundColor: colors.s1 }]}>
              <View style={{ width: 20 }}>{on ? <Check size={18} color={colors.accent} /> : null}</View>
              <Text variant={on ? "bodyStrong" : "body"}>{librarySorts[sort]}</Text>
            </Pressable>
          );
        })}
      </View>
      {offline ? <Text variant="small">Без сети доступен порядок по названию, длительности, качеству и случайный.</Text> : null}
    </Sheet>
  );
}
