import type { LucideIcon } from "lucide-react-native";
import { ChevronRight, ExternalLink, WifiOff } from "lucide-react-native";
import { type ReactNode } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View, type ScrollViewProps } from "react-native";
import { ApiError } from "@/lib/api";
import { getServer } from "@/lib/config";
import { Button, Empty, Skeleton, Text } from "@/ui/primitives";
import { toastError } from "@/ui/toast";
import { alpha, colors, radius, space, touch } from "@/ui/theme";

/** Server-backed screens of «Ещё» without network (owner, В6). */
export function NeedNetwork({ text }: { text?: string }) {
  return (
    <View style={{ paddingTop: space.xxl, alignItems: "center" }}>
      <WifiOff size={28} color={colors.text3} />
      <Empty title="Нужна сеть" text={text ?? "Этот раздел работает с сервером Hibiki. Подключитесь к интернету и вернитесь сюда."} />
    </View>
  );
}

/** Opens a page of the Hibiki site in the system browser — for actions the server keeps browser-only. */
export function openSite(path: string) {
  Linking.openURL(`${getServer()}${path}`).catch(toastError);
}

/** The server refuses this action for app tokens (browser session only). */
export function isBrowserOnly(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 &&
    ["browser_only", "browser_required", "browser_session_required"].includes(error.code);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ErrorState({ error, onRetry, sitePath }: { error: unknown; onRetry?: () => void; sitePath?: string }) {
  const browserOnly = isBrowserOnly(error);
  return (
    <Empty
      title={browserOnly ? "Доступно только на сайте" : "Не удалось загрузить"}
      text={browserOnly
        ? `${errorText(error)}. Сервер Hibiki не открывает этот раздел приложению — откройте его в браузере.`
        : errorText(error)}
      action={
        <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.sm }}>
          {onRetry && !browserOnly ? <Button label="Повторить" onPress={onRetry} /> : null}
          {sitePath ? <Button label="Открыть на сайте" icon={ExternalLink} onPress={() => openSite(sitePath)} /> : null}
        </View>
      }
    />
  );
}

export function LoadingRows({ count = 4, height = 56 }: { count?: number; height?: number }) {
  return (
    <View style={{ gap: space.sm }}>
      {Array.from({ length: count }, (_, index) => <Skeleton key={index} height={height} />)}
    </View>
  );
}

/** Scrolled screen body with pull-to-refresh. */
export function ScrollBody({ refreshing, onRefresh, children, ...props }: ScrollViewProps & {
  refreshing?: boolean; onRefresh?: () => void; children: ReactNode;
}) {
  return (
    <ScrollView
      {...props}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 }, props.contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? (
        <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]}
          progressBackgroundColor={colors.pop} />
      ) : undefined}
    >
      {children}
    </ScrollView>
  );
}

/** A navigation row of «Ещё» and settings: icon, title, hint, badge, chevron. */
export function NavRow({ icon: Icon, title, subtitle, badge, onPress, danger, disabled, right }: {
  icon: LucideIcon; title: string; subtitle?: string; badge?: number; onPress: () => void; danger?: boolean; disabled?: boolean; right?: ReactNode;
}) {
  const tint = danger ? colors.danger : colors.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [styles.nav, pressed && { backgroundColor: colors.s1 }, disabled && { opacity: 0.45 }]}>
      <View style={[styles.navIcon, danger && { backgroundColor: alpha(colors.danger, 0.12) }]}>
        <Icon size={19} color={danger ? colors.danger : colors.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ color: tint }}>{title}</Text>
        {subtitle ? <Text variant="small" numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.badge} accessibilityLabel={`Активных: ${badge}`}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      {right}
      {!danger ? <ChevronRight size={18} color={colors.text4} /> : null}
    </Pressable>
  );
}

/** Group of rows on a raised card, like the site's settings cards. */
export function Group({ title, children, footer }: { title?: string; children: ReactNode; footer?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      {title ? <Text variant="caption" style={{ paddingHorizontal: space.xs }}>{title.toUpperCase()}</Text> : null}
      <View style={styles.group}>{children}</View>
      {footer ? <Text variant="small" style={{ paddingHorizontal: space.xs, color: colors.text3 }}>{footer}</Text> : null}
    </View>
  );
}

export function SwitchRow({ title, subtitle, value, onChange, disabled }: {
  title: string; subtitle?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  return (
    <Pressable onPress={() => !disabled && onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value, disabled }}
      style={[styles.switchRow, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong">{title}</Text>
        {subtitle ? <Text variant="small">{subtitle}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled}
        trackColor={{ false: colors.s3, true: alpha(colors.accent, 0.6) }} thumbColor={value ? colors.accent : colors.text3} />
    </Pressable>
  );
}

/** Label and value, one line each side: the site's <dl> rows. */
export function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text variant={strong ? "bodyStrong" : "small"} style={{ flex: 1 }}>{label}</Text>
      <Text variant={strong ? "bodyStrong" : "body"} style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
}

export function Hint({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warn" | "err" | "ok" }) {
  const color = tone === "warn" ? colors.warn : tone === "err" ? colors.danger : tone === "ok" ? colors.ok : colors.text3;
  return <Text variant="small" style={{ color }}>{children}</Text>;
}

export const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.sm },
  navIcon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.s2, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  badgeText: { color: colors.accentInk, fontSize: 12, fontFamily: "Onest_600SemiBold" },
  group: { backgroundColor: colors.bgRaised, borderRadius: radius.lg, overflow: "hidden" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: touch + 12, paddingHorizontal: space.lg, paddingVertical: space.sm },
  stat: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 32 },
});
