// Port of hibiki/apps/web/src/JobsPage.tsx.
import { Stack, router } from "expo-router";
import { Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { RefreshControl, SectionList, StyleSheet, View } from "react-native";
import type { JobDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOnline } from "@/lib/offline";
import { Button, Empty, Pill, Segmented, Skeleton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { toastError } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { YoutubeNoticesButton } from "@/features/import/youtube-notices";
import { JobCard } from "./job-card";
import { JobReport } from "./job-report";
import { STATE_NAMES, getJob, groupsOf, isActive, resultOf, titleOf, useJobs } from "./jobs";

type Filter = "all" | "active" | "failed";

export function JobsScreen() {
  const online = useOnline();
  const canEdit = useCanEdit();
  const jobs = useJobs();
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState<{ job: JobDto; title: string } | null>(null);
  const sections = useMemo(() => groupsOf([...(jobs.data ?? [])]
    .filter(job => filter === "all" || (filter === "active" && isActive(job)) || (filter === "failed" && job.state === "failed"))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))), [jobs.data, filter]);

  async function openJob(id: string) {
    try {
      const job = jobs.data?.find(j => j.id === id) ?? await getJob(id);
      setShown({ job, title: job.kind === "export" ? titleOf(job) : "Результат импорта" });
    } catch (e) {
      toastError(e);
    }
  }

  const header = (
    <>
      <Stack.Screen options={{ title: "Задания", headerRight: () => <YoutubeNoticesButton /> }} />
      {online ? <View style={styles.top}>
        <Text variant="small">Импорт, скачивание и перенос продолжаются, пока вы слушаете.</Text>
        <View style={styles.bar}>
          <Pill label="Обновляется автоматически" tone="ok" />
          <Button label="Добавить медиа" icon={Plus} kind="primary" disabled={!canEdit} onPress={() => router.push("/import")} />
        </View>
        <Segmented value={filter} onChange={setFilter} options={[
          { value: "all", label: "Все задания" }, { value: "active", label: "В работе" }, { value: "failed", label: "С ошибками" },
        ]} />
      </View> : null}
    </>
  );

  if (!online) return <View style={{ flex: 1 }}>{header}
    <Empty title="Нужна сеть" text="Задания хранятся на сервере Hibiki. Подключитесь к интернету, чтобы увидеть их." /></View>;

  let empty;
  if (jobs.isPending) empty = <View style={{ gap: space.md, padding: space.lg }}>{[0, 1, 2].map(i => <Skeleton key={i} height={110} />)}</View>;
  else if (jobs.isError && !jobs.data) empty = <Empty title="Не удалось загрузить задания" text={jobs.error.message}
    action={<Button label="Повторить" onPress={() => void jobs.refetch()} />} />;
  else empty = <Empty
    title={filter === "all" ? "Всё спокойно" : filter === "active" ? "Нет активных заданий" : "Ошибок нет"}
    text={filter === "all" ? "Здесь появится прогресс импорта, скачивания и экспорта вашей медиатеки." : "Новые задания появятся здесь автоматически."} />;

  return (
    <View style={{ flex: 1 }}>
      <SectionList
        sections={sections}
        keyExtractor={job => job.id}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View style={styles.section}>
            <Text variant="caption">{section.title.toUpperCase()}</Text>
            <Text variant="caption">{section.data.length}</Text>
          </View>
        )}
        renderItem={({ item }) => <JobCard job={item} onResult={job => setShown({ job, title: "Результат импорта" })} onOpenJob={id => void openJob(id)} />}
        ListEmptyComponent={empty}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: 140 }}
        refreshControl={<RefreshControl refreshing={jobs.isRefetching && !jobs.isPending} onRefresh={() => void jobs.refetch()}
          tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.pop} />}
      />
      <Sheet visible={!!shown} onClose={() => setShown(null)} title={shown?.title}>
        {shown ? <>
          <Text variant="bodyStrong">{STATE_NAMES[shown.job.state]}</Text>
          {shown.job.error ? <Text variant="small" style={{ color: colors.danger }}>{shown.job.error}</Text> : null}
          {resultOf(shown.job) ? <JobReport result={resultOf(shown.job)!} /> : null}
        </> : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { padding: space.lg, gap: space.md },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
  section: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm },
});
