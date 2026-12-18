import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LogIn, Server } from "lucide-react-native";
import { signIn } from "@/lib/auth";
import { getServer, setServer } from "@/lib/config";
import { Button, Field, Screen, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { FanMark } from "@/ui/fan-mark";

export default function Login() {
  const [server, setServerText] = useState(getServer());
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    setError(null);
    setBusy(true);
    try {
      setServer(server);
      await signIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.xl, gap: space.xl }}
            keyboardShouldPersistTaps="handled">
            <View style={{ alignItems: "center", gap: space.md }}>
              <FanMark size={96} />
              <Text variant="hero">Ougi</Text>
              <Text variant="small" style={{ textAlign: "center", maxWidth: 300 }}>
                Сервисы в одном веере. Войдите, чтобы открыть медиатеку Hibiki.
              </Text>
            </View>
            {editing ? (
              <Field label="Адрес Hibiki" value={server} onChangeText={setServerText} autoCapitalize="none" autoCorrect={false}
                keyboardType="url" placeholder="https://hibiki.example" onSubmitEditing={submit} returnKeyType="go" />
            ) : (
              <Button kind="ghost" compact icon={Server} label={server} onPress={() => setEditing(true)} />
            )}
            {error ? <Text variant="small" style={{ color: colors.danger, textAlign: "center" }}>{error}</Text> : null}
            <Button kind="primary" icon={LogIn} label="Войти" busy={busy} onPress={submit} />
            <Text variant="small" style={{ textAlign: "center", color: colors.text3 }}>
              Откроется страница входа Hibiki. После входа вы вернётесь в приложение.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}
