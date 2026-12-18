// Port of hibiki/apps/web/src/YoutubeNotifications.tsx: the bell and its list as a bottom sheet.
import { router } from "expo-router";
import { Bell, ChevronDown, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useOnline } from "@/lib/offline";
import { Button, Empty, IconButton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { toastError } from "@/ui/toast";
import { alpha, colors, fonts, radius, space } from "@/ui/theme";
import { dateTime, markNoticeRead, useYoutubeNotices, type YoutubeNoticeDto, type YoutubeSyncReport } from "./youtube";

export function Report({ report }: { report: YoutubeSyncReport }) {
  return (
    <View style={{ gap: space.sm }}>
      {report.added.length ? <ReportGroup title={`Добавились (${report.added.length})`}
        lines={report.added.map(e => ({ key: e.externalId, text: `${e.title} · позиция ${e.to}` }))} /> : null}
      {report.removed.length ? <ReportGroup title={`Ушли из плейлиста YouTube (${report.removed.length})`}
        lines={report.removed.map(e => ({ key: e.externalId, text: `${e.title} · позиция ${e.from}` }))} /> : null}
      {report.moved.length ? <ReportGroup title={`Изменился порядок (${report.moved.length})`}
        lines={report.moved.map(e => ({ key: e.externalId, text: `${e.title} · с ${e.from} на ${e.to}` }))} /> : null}
    </View>
  );
}

function ReportGroup({ title, lines }: { title: string; lines: { key: string; text: string }[] }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="bodyStrong">{title}</Text>
      {lines.map(line => <Text key={line.key} variant="small">• {line.text}</Text>)}
    </View>
  );
}

/** Header bell with the unread count; opens the notices sheet. */
export function YoutubeNoticesButton() {
  const online = useOnline();
  const { data } = useYoutubeNotices();
  const [open, setOpen] = useState(false);
  const unread = (data ?? []).filter(n => !n.readAt).length;
  return (
    <>
      <View>
        <IconButton icon={Bell} label={unread ? `Уведомления YouTube, непрочитанных ${unread}` : "Уведомления YouTube"}
          disabled={!online} onPress={() => setOpen(true)} />
        {unread ? <View pointerEvents="none" style={styles.badge}><Text style={styles.badgeText}>{unread}</Text></View> : null}
      </View>
      <YoutubeNoticesSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function YoutubeNoticesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { data, error, isPending, refetch } = useYoutubeNotices();
  return (
    <Sheet visible={visible} onClose={onClose} title="Уведомления YouTube" full>
      {error ? <Empty title="Не удалось загрузить уведомления" text={error.message}
        action={<Button label="Повторить" onPress={() => void refetch()} />} /> : null}
      {!error && !isPending && !data?.length ? <Text variant="small">Уведомлений пока нет</Text> : null}
      {(data ?? []).map(notice => <Notice key={notice.id} notice={notice} onOpen={onClose} />)}
    </Sheet>
  );
}

function Notice({ notice, onOpen }: { notice: YoutubeNoticeDto; onOpen: () => void }) {
  const [open, setOpen] = useState(!notice.readAt);
  const read = () => markNoticeRead(notice).catch(toastError);
  return (
    <View style={[styles.notice, !notice.readAt && { borderColor: alpha(colors.accent, 0.5) }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(o => !o)} style={styles.summary}>
        {open ? <ChevronDown size={18} color={colors.text3} /> : <ChevronRight size={18} color={colors.text3} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={2}>{notice.playlistTitle}</Text>
          <Text variant="small">
            {notice.kind === "applied" ? "Состав обновлён" : "Найден новый состав"} · {dateTime(notice.createdAt)}
          </Text>
        </View>
        {!notice.readAt ? <View style={styles.dot} /> : null}
      </Pressable>
      {open ? (
        <View style={{ gap: space.md, paddingTop: space.sm }}>
          <Report report={notice.report} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            <Button label="Открыть плейлист" kind="primary" onPress={() => {
              void read();
              onOpen();
              router.push({ pathname: "/playlist/[id]", params: { id: notice.playlistId } });
            }} />
            {!notice.readAt ? <Button label="Отметить прочитанным" kind="ghost" onPress={() => void read()} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.accentInk },
  notice: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
  summary: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});
