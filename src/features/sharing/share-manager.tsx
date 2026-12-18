import { useMutation, useQuery } from "@tanstack/react-query";
import { Settings2, Trash2 } from "lucide-react-native";
import { View } from "react-native";
import { api } from "@/lib/api";
import type { ShareLinkDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Pill, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors, radius, space } from "@/ui/theme";
import { LinkActions, ShareLinkFields } from "./link-fields";
import { formatShareExpiry, shareStatusLabel, sharingKeys, updateShareLink, type LinkUpdate } from "./model";

export function useShareLinks() {
  const online = useOnline();
  return useQuery({
    queryKey: sharingKeys.links,
    queryFn: async ({ signal }) => (await api<{ links: ShareLinkDto[] }>("/share-links", "GET", undefined, signal)).links,
    enabled: online,
    refetchInterval: 30_000,
  });
}

const tone = { active: "ok", expired: "warn", revoked: "neutral", unavailable: "err" } as const;

/** One link of «Мои ссылки»: target, kind and expiry, status, copy/send, settings, revoke. */
export function ShareLinkRow({ link, onSettings }: { link: ShareLinkDto; onSettings: () => void }) {
  const canEdit = useCanEdit();
  const revoke = useMutation({
    mutationFn: () => api(`/share-links/${encodeURIComponent(link.id)}`, "DELETE"),
    onMutate: () => {
      queryClient.setQueryData<ShareLinkDto[]>(sharingKeys.links, before =>
        before?.map(row => row.id === link.id ? { ...row, url: undefined, status: "revoked" } : row));
    },
    onSuccess: () => toast("Ссылка отозвана"),
    onError: toastError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: sharingKeys.links }),
  });
  async function ask() {
    if (await confirm("Отозвать ссылку?", `Доступ по ссылке на «${link.title}» закроется.`, "Отозвать")) revoke.mutate();
  }
  return (
    <View style={{ backgroundColor: colors.bgRaised, borderRadius: radius.lg, padding: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={2}>{link.title}</Text>
          <Text variant="small">{link.kind === "item" ? "Запись" : "Плейлист"} · {formatShareExpiry(link.expiresAt)}</Text>
        </View>
        <Pill label={shareStatusLabel[link.status]} tone={tone[link.status]} />
      </View>
      {link.status === "active" ? (
        <>
          {link.url ? <LinkActions url={link.url} title={link.title} compact /> : null}
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Button label="Настройки" icon={Settings2} compact style={{ flex: 1 }} disabled={!canEdit}
              accessibilityLabel={`Настройки ссылки на «${link.title}»`} onPress={onSettings} />
            <Button label="Отозвать" icon={Trash2} compact kind="danger" style={{ flex: 1 }} disabled={!canEdit || revoke.isPending}
              onPress={() => void ask()} />
          </View>
        </>
      ) : null}
    </View>
  );
}

/** «Настройки ссылки» sheet of the manager. */
export function LinkSettingsSheet({ link, onClose }: { link: ShareLinkDto | undefined; onClose: () => void }) {
  async function patch(settings: LinkUpdate) {
    if (!link) return;
    const updated = await updateShareLink(link.id, settings);
    queryClient.setQueryData<ShareLinkDto[]>(sharingKeys.links, before => before?.map(row => row.id === updated.id ? updated : row));
    void queryClient.invalidateQueries({ queryKey: sharingKeys.links });
  }
  return (
    <Sheet visible={!!link} onClose={onClose} title="Настройки ссылки">
      {link ? <ShareLinkFields key={link.id} link={link} patch={patch} /> : null}
    </Sheet>
  );
}
