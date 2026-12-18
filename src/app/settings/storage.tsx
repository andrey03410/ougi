import { useMutation, useQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useState } from "react";
import { api } from "@/lib/api";
import { useCanEdit, useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { archiveCount, decimalBytes, keys, type CleanupResult, type StorageUsage } from "@/features/settings/api";
import { ErrorState, Hint, LoadingRows, NeedNetwork, ScrollBody, Stat } from "@/features/settings/ui";
import { Button, Card, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toastError } from "@/ui/toast";
import { colors } from "@/ui/theme";

/** StorageSettings of the site: server storage usage and cleanup of finished import archives. */
export default function StorageScreen() {
  const online = useOnline();
  const canEdit = useCanEdit();
  const usage = useQuery({
    queryKey: keys.storage,
    queryFn: ({ signal }) => api<StorageUsage>("/storage", "GET", undefined, signal),
    enabled: online,
    staleTime: 0,
  });
  const [result, setResult] = useState<CleanupResult>();
  const cleanup = useMutation({
    mutationFn: () => api<CleanupResult>("/storage/cleanup", "POST", { confirm: true }),
    onSuccess: removed => setResult(removed),
    onError: toastError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["hibiki"] }),
  });

  async function askCleanup(data: StorageUsage) {
    const ok = await confirm("Освободить архивы завершённых импортов",
      `К удалению: ${archiveCount(data.cleanable.count)}, ${decimalBytes(data.cleanable.bytes)}.\nМедиафайлы, теги, плейлисты и история заданий сохранятся.`,
      "Удалить архивы");
    if (ok) { setResult(undefined); cleanup.mutate(); }
  }

  const data = usage.data;
  const permanent = data && data.mediaBytes + data.importBytes + data.exportBytes + data.otherBytes;
  return (
    <>
      <Stack.Screen options={{ title: "Хранилище" }} />
      {!online && !data ? <NeedNetwork /> : (
        <ScrollBody refreshing={usage.isRefetching} onRefresh={online ? () => void usage.refetch() : undefined}>
          {usage.error && !data ? <ErrorState error={usage.error} onRetry={() => void usage.refetch()} sitePath="/settings" /> : null}
          {usage.isLoading || cleanup.isPending ? (
            <>
              {cleanup.isPending ? <Hint>Очистка хранилища…</Hint> : null}
              <LoadingRows count={6} height={28} />
            </>
          ) : null}
          {data && permanent !== undefined && !cleanup.isPending ? (
            <>
              <Card style={{ gap: 4 }}>
                <Stat label="Постоянно занято" value={decimalBytes(permanent)} strong />
                <Stat label="Медиафайлы" value={decimalBytes(data.mediaBytes)} />
                <Stat label="Архивы импортов" value={decimalBytes(data.importBytes)} />
                <Stat label="Архивы экспортов" value={decimalBytes(data.exportBytes)} />
                <Stat label="Прочие файлы" value={decimalBytes(data.otherBytes)} />
              </Card>
              <Card style={{ gap: 4 }}>
                <Stat label="Временно зарезервировано" value={decimalBytes(data.temporaryBytes)} strong />
                <Stat label="Общее хранилище всех сервисов" value={data.sharedPoolBytes === null ? "Без лимита" : decimalBytes(data.sharedPoolBytes)} />
                {data.otherSitesBytes > 0 ? <Stat label="Занято в других сервисах" value={decimalBytes(data.otherSitesBytes)} /> : null}
                {data.limitBytes !== null ? (
                  <Stat label="Доступно для загрузки" strong
                    value={decimalBytes(Math.max(0, data.limitBytes - permanent - data.temporaryBytes))} />
                ) : null}
              </Card>
              {data.cleanable.count > 0 ? (
                <>
                  <Hint>Можно освободить {decimalBytes(data.cleanable.bytes)} за счёт архивов завершённых импортов. К удалению {archiveCount(data.cleanable.count)}.</Hint>
                  <Button label="Освободить архивы завершённых импортов" kind="danger" disabled={!canEdit}
                    onPress={() => void askCleanup(data)} />
                  {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
                </>
              ) : <Hint>Нет архивов завершённых импортов, которые можно удалить.</Hint>}
            </>
          ) : null}
          {result ? (
            <Card style={{ gap: 4 }} accessibilityLiveRegion="polite">
              <Text variant="bodyStrong">
                {result.count === 1 ? "Удалён" : "Удалено"} {archiveCount(result.count)}, освобождено {decimalBytes(result.bytes)}.
              </Text>
              {result.failedCount > 0 ? (
                <Text variant="small" style={{ color: colors.warn }}>
                  Не удалось удалить архивы: {result.failedCount.toLocaleString("ru-RU")}. Очистку можно повторить.
                </Text>
              ) : null}
            </Card>
          ) : null}
        </ScrollBody>
      )}
    </>
  );
}
