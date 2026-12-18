import { ExternalLink } from "lucide-react-native";
import { Linking, View } from "react-native";
import { Button, Card, Text } from "@/ui/primitives";
import { toastError } from "@/ui/toast";
import { space } from "@/ui/theme";
import { decimalBytes, roleNames, type KanameAccount } from "./api";

/** KanameSettings of the site: role, record quota, storage (admin page), the Kaname cabinet. */
export function KanameCard({ account, adminPage }: { account: KanameAccount; adminPage?: boolean }) {
  const { usage, limits, storage } = account;
  const storageLine = storage
    ? `${decimalBytes(usage.storageBytes)} в Hibiki · всего ${decimalBytes(usage.storageBytes + Math.max(0, storage.usedBytes - (storage.byService.hibiki ?? 0)))}` +
      (storage.poolBytes === null ? " · без ограничения" : ` из ${decimalBytes(storage.poolBytes)} общего хранилища`)
    : `${decimalBytes(usage.storageBytes)} в Hibiki` + (limits.storageBytes === null ? " · без ограничения" : ` из ${decimalBytes(limits.storageBytes)}`);
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="heading">Аккаунт Kaname</Text>
      <Text variant="body">{roleNames[account.role]} Hibiki</Text>
      <Text variant="small">
        Записи: {usage.counts.items}{limits.items === null ? " · без ограничения" : ` из ${limits.items}`}
      </Text>
      {adminPage ? <Text variant="small">Хранилище: {storageLine}</Text> : null}
      <View style={{ flexDirection: "row" }}>
        <Button label="Личный кабинет Kaname" icon={ExternalLink} compact
          onPress={() => Linking.openURL(account.portal).catch(toastError)} />
      </View>
    </Card>
  );
}
