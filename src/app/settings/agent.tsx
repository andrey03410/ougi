import { Stack } from "expo-router";
import { Check, Copy, KeyRound, Plus } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { getServer } from "@/lib/config";
import { useCanEdit, useOnline } from "@/lib/offline";
import { shortDate } from "@/features/settings/api";
import { copyText, useCreateToken, useRevokeToken, useTokens } from "@/features/settings/tokens";
import { ErrorState, Group, Hint, LoadingRows, NeedNetwork, ScrollBody, styles } from "@/features/settings/ui";
import { Button, Card, Field, IconButton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { confirm } from "@/ui/confirm";
import { colors, fonts, radius, space } from "@/ui/theme";

/** «ИИ-агент (MCP)» of the site's settings: the MCP address and personal agent tokens. */
export default function AgentScreen() {
  const online = useOnline();
  const canEdit = useCanEdit();
  const { query, agents } = useTokens();
  const revoke = useRevokeToken("Токен отозван. Агент больше не сможет его использовать.");
  const create = useCreateToken();
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const mcpUrl = `${getServer()}/mcp`;

  async function askRevoke(id: string, title: string) {
    if (await confirm("Отозвать токен?", `Агент «${title}» больше не сможет подключаться.`, "Отозвать")) revoke.mutate(id);
  }
  function submit() {
    const value = name.trim();
    if (!value) return;
    create.mutate(value, { onSuccess: data => { setSecret(data.token); setName(""); } });
  }

  return (
    <>
      <Stack.Screen options={{ title: "ИИ-агент (MCP)" }} />
      <ScrollBody refreshing={query.isRefetching} onRefresh={online ? () => void query.refetch() : undefined}>
        <Text variant="small">Пусть ваш агент помогает собирать и настраивать медиатеку через MCP.</Text>
        <Card style={{ gap: space.sm }}>
          <Text variant="caption">АДРЕС MCP-СЕРВЕРА</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Text variant="bodyStrong" selectable style={{ flex: 1 }}>{mcpUrl}</Text>
            <IconButton icon={Copy} label="Скопировать адрес MCP" onPress={() => void copyText(mcpUrl, "Адрес MCP скопирован")} />
          </View>
          <Hint>Добавьте этот адрес в MCP-клиент агента и передайте личный токен как «Authorization: Bearer …». Агент получает доступ только к вашей библиотеке.</Hint>
        </Card>

        {!online && !query.data ? <NeedNetwork /> : (
          <>
            <Group title={`Личные токены · ${agents.length} активно`}>
              {query.isLoading ? <View style={{ padding: space.lg }}><LoadingRows count={2} /></View> : null}
              {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
              {agents.map(token => (
                <View key={token.id} style={styles.nav}>
                  <View style={styles.navIcon}><KeyRound size={17} color={colors.text2} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>{token.name}</Text>
                    <Text variant="small">Создан {shortDate(token.createdAt)}</Text>
                  </View>
                  <Button label="Отозвать" compact disabled={!canEdit || revoke.isPending}
                    onPress={() => void askRevoke(token.id, token.name)} />
                </View>
              ))}
              {query.data && !agents.length ? (
                <View style={{ padding: space.lg }}><Hint>Пока нет токенов. Создайте отдельный для каждого агента.</Hint></View>
              ) : null}
            </Group>
            <View style={{ gap: space.sm }}>
              <Field label="Название токена" placeholder="Название, например Codex" value={name} maxLength={100}
                onChangeText={setName} returnKeyType="done" onSubmitEditing={submit} editable={canEdit} />
              <Button label="Создать токен" icon={Plus} kind="primary" busy={create.isPending}
                disabled={!canEdit || !name.trim()} onPress={submit} />
              {create.error ? <Hint tone="err">{create.error.message}</Hint> : null}
              {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
            </View>
          </>
        )}
      </ScrollBody>

      <Sheet visible={!!secret} onClose={() => setSecret("")} title="Токен готов"
        footer={<Button label="Готово" icon={Check} kind="primary" style={{ flex: 1 }} onPress={() => setSecret("")} />}>
        <Text variant="small">Скопируйте его сейчас — полностью он показывается один раз.</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md, padding: space.md }}>
          <Text selectable style={{ flex: 1, fontFamily: fonts.medium, color: colors.text }}>{secret}</Text>
          <IconButton icon={Copy} label="Скопировать токен" onPress={() => void copyText(secret, "Токен скопирован")} />
        </View>
        <Hint>Сохраните токен в настройках вашего агента. При необходимости его можно отозвать на этой странице.</Hint>
      </Sheet>
    </>
  );
}
