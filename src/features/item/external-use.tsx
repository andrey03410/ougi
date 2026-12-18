import { ExternalLink } from "lucide-react-native";
import { Linking, Pressable, View } from "react-native";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { Card, Pill, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { colors, space } from "@/ui/theme";
import { externalUseItems, externalUseWarning, sortedUses, useStateLabel, type ExternalUseItem } from "./item-model";

/** «Используется в» block: projects of connected services, each opens in its service. */
export function ExternalUsesPanel({ item }: { item: Pick<ItemDto, "externalUses"> }) {
  if (!item.externalUses?.length) return null;
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="caption">ИСПОЛЬЗУЕТСЯ В</Text>
      {sortedUses(item.externalUses).map(use => (
        <Pressable key={use.consumer + "\n" + use.projectId} onPress={() => void Linking.openURL(use.url).catch(() => undefined)}
          accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{use.consumerTitle} · {use.projectTitle}</Text>
          </View>
          <Pill label={useStateLabel(use.state)} tone={use.state === "published" ? "warn" : "neutral"} />
          <ExternalLink size={16} color={colors.text3} />
        </Pressable>
      ))}
      <Text variant="small">Удаление, замена источника и смена видеоряда спросят подтверждение.</Text>
    </Card>
  );
}

/** Asks before changing records that connected services use. */
export function askExternalUse(items: ExternalUseItem[], title: string, confirmLabel: string, action = "Изменение") {
  return confirm(title, externalUseWarning(items, action), confirmLabel, true);
}

/**
 * Port of the site's useExternalUseGuard: runs the action without acknowledgement unless the uses
 * are known; an external_use refusal asks and repeats the action with the acknowledgement.
 * Resolves undefined when the owner declined.
 */
export async function runGuarded<T>(action: (acknowledged: boolean) => Promise<T>, known: ExternalUseItem[],
  title: string, confirmLabel: string, verb = "Изменение"): Promise<T | undefined> {
  if (known.length && !(await askExternalUse(known, title, confirmLabel, verb))) return undefined;
  try {
    return await action(known.length > 0);
  } catch (error) {
    const items = externalUseItems(error);
    if (!items?.length || known.length) throw error;
    if (!(await askExternalUse(items, title, confirmLabel, verb))) return undefined;
    return action(true);
  }
}
