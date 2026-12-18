import { useMutation, useQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { ExternalLink } from "lucide-react-native";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCanEdit, useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { useKaname } from "@/features/settings/api";
import { KanameCard } from "@/features/settings/kaname-card";
import { ErrorState, Group, Hint, isBrowserOnly, LoadingRows, NeedNetwork, openSite, ScrollBody, styles } from "@/features/settings/ui";
import { Button, Card, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toastError } from "@/ui/toast";
import { space } from "@/ui/theme";

type Admin = {
  users: { id: string; login: string; suspended: boolean; _count: { items: number; jobs: number } }[];
  jobs: { id: string; ownerId: string; owner: { login: string }; kind: string; state: string }[];
};
const adminKey = ["hibiki", "kaname", "admin"] as const;

/** The site's /admin (KanameSettings adminPage): account quota, users of the site, recent jobs. */
export default function AdminScreen() {
  const online = useOnline();
  const canEdit = useCanEdit();
  const userId = useAuth(s => s.user?.id);
  const { kaname, account, isAdmin } = useKaname();
  const admin = useQuery({
    queryKey: adminKey,
    queryFn: ({ signal }) => api<Admin>("/kaname/admin", "GET", undefined, signal),
    enabled: online && isAdmin,
    retry: false,
  });
  const moderate = useMutation({
    mutationFn: ({ url, method, body }: { url: string; method: string; body?: object }) => api(url, method, body),
    onError: toastError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKey }),
  });

  async function toggleUser(user: Admin["users"][number]) {
    const ok = await confirm(user.suspended ? "Восстановить доступ?" : "Приостановить доступ?", user.login,
      user.suspended ? "Восстановить" : "Приостановить", !user.suspended);
    if (ok) moderate.mutate({ url: `/kaname/admin/users/${user.id}`, method: "PATCH", body: { suspended: !user.suspended } });
  }
  async function cancelJob(job: Admin["jobs"][number]) {
    if (await confirm("Отменить задание?", `${job.owner.login} · ${job.kind}`, "Отменить задание"))
      moderate.mutate({ url: `/kaname/admin/jobs/${job.id}/cancel`, method: "POST" });
  }

  return (
    <>
      <Stack.Screen options={{ title: "Администрирование" }} />
      {!online ? <NeedNetwork /> : (
        <ScrollBody refreshing={admin.isRefetching} onRefresh={() => { void account.refetch(); void admin.refetch(); }}>
          {!kaname ? <Hint>Администрирование доступно, когда Hibiki работает с Kaname.</Hint> : null}
          {account.data ? <KanameCard account={account.data} adminPage /> : account.isLoading ? <LoadingRows count={3} height={24} /> : null}
          {account.data && !isAdmin ? <Hint tone="err">Для управления Hibiki требуются права администратора.</Hint> : null}
          {isAdmin && admin.error ? (
            isBrowserOnly(admin.error) ? (
              <Card style={{ gap: space.sm }}>
                <Text variant="heading">Управление площадкой — в браузере</Text>
                <Text variant="small">Сервер Hibiki разрешает приостанавливать пользователей и отменять их задания только из браузерной сессии сайта, не по токену приложения.</Text>
                <Button label="Открыть на сайте" icon={ExternalLink} onPress={() => openSite("/admin")} />
              </Card>
            ) : <ErrorState error={admin.error} onRetry={() => void admin.refetch()} />
          ) : null}
          {admin.isLoading ? <LoadingRows /> : null}
          {admin.data ? (
            <>
              <Group title="Пользователи площадки">
                {admin.data.users.map(u => (
                  <View key={u.id} style={styles.nav}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>{u.login}</Text>
                      <Text variant="small">{u._count.items} записей · {u.suspended ? "Доступ приостановлен" : "Активен"}</Text>
                    </View>
                    {u.id !== userId ? (
                      <Button label={u.suspended ? "Восстановить" : "Приостановить"} compact kind={u.suspended ? "subtle" : "danger"}
                        disabled={!canEdit || moderate.isPending} onPress={() => void toggleUser(u)} />
                    ) : null}
                  </View>
                ))}
              </Group>
              <Group title="Последние задания">
                {!admin.data.jobs.length ? <View style={{ padding: space.lg }}><Hint>Заданий пока нет.</Hint></View> : null}
                {admin.data.jobs.map(j => (
                  <View key={j.id} style={styles.nav}>
                    <Text variant="small" style={{ flex: 1 }}>{j.owner.login} · {j.kind} · {j.state}</Text>
                    {["running", "queued"].includes(j.state) ? (
                      <Button label="Отменить" compact disabled={!canEdit || moderate.isPending} onPress={() => void cancelJob(j)} />
                    ) : null}
                  </View>
                ))}
              </Group>
            </>
          ) : null}
        </ScrollBody>
      )}
    </>
  );
}
