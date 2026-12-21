import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import { Onest_400Regular, Onest_500Medium, Onest_600SemiBold, Onest_700Bold } from "@expo-google-fonts/onest";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ensureFreshToken, restoreSession, useAuth } from "@/lib/auth";
import { refreshServices } from "@/lib/services";
import { refreshHibikiUser } from "@/lib/session";
import { startUpdates } from "@/lib/updates";
import { UpdateGate } from "@/features/updates/update-gate";
import { StackMiniPlayer } from "@/features/player/stack-mini-player";
import { onSync, startOffline } from "@/lib/offline";
import { startPlayer } from "@/lib/player";
import { queryClient } from "@/lib/query";
import { colors } from "@/ui/theme";
import "@/lib/offline/background";

SplashScreen.preventAutoHideAsync().catch(() => undefined);
SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Onest_400Regular, Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Manrope_800ExtraBold });
  const ready = useAuth(s => s.ready);
  const token = useAuth(s => s.token);
  useEffect(() => {
    restoreSession().catch(() => useAuth.setState({ ready: true }));
  }, []);
  useEffect(() => {
    if (!ready || !token) return;
    // Services and Hibiki's address come from the Ougi site; offline the remembered ones stay.
    void ensureFreshToken().then(() => refreshServices()).then(() => refreshHibikiUser()).catch(() => undefined);
    startUpdates();
    startPlayer();
    // Screens show what the server has now: a synced playlist or record refreshes in place.
    const stopRefresh = onSync(() => queryClient.invalidateQueries());
    const stopOffline = startOffline();
    return () => { stopRefresh(); stopOffline?.(); };
  }, [ready, token]);
  useEffect(() => {
    if (fontsLoaded && ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded, ready]);
  if (!fontsLoaded || !ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          <View style={{ flex: 1 }}>
          <Stack screenOptions={{
            headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.text, headerShadowVisible: false,
            headerTitleStyle: { fontFamily: "Onest_600SemiBold" }, contentStyle: { backgroundColor: colors.bg },
            headerBackButtonDisplayMode: "minimal",
          }}>
            <Stack.Protected guard={!!token}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="player" options={{ headerShown: false, presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
              <Stack.Screen name="item/[id]" />
              <Stack.Screen name="playlist/[id]" />
              <Stack.Screen name="playlist/edit" />
              <Stack.Screen name="tags/index" />
              <Stack.Screen name="tags/migration" />
              <Stack.Screen name="import" />
              <Stack.Screen name="jobs" />
              <Stack.Screen name="history" />
              <Stack.Screen name="settings/index" />
              <Stack.Screen name="settings/account" />
              <Stack.Screen name="settings/admin" />
              <Stack.Screen name="settings/agent" />
              <Stack.Screen name="settings/storage" />
              <Stack.Screen name="settings/transfer" />
              <Stack.Screen name="sharing/index" />
              <Stack.Screen name="share/[token]" />
              <Stack.Screen name="shared-playlists/[id]" />
              <Stack.Screen name="services" />
              <Stack.Screen name="about" />
            </Stack.Protected>
            <Stack.Protected guard={!token}>
              <Stack.Screen name="login" options={{ headerShown: false }} />
            </Stack.Protected>
          </Stack>
          {token ? <StackMiniPlayer /> : null}
          {token ? <UpdateGate /> : null}
          </View>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
