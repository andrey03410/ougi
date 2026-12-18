import { BottomTabBar, Tabs } from "expo-router/js-tabs";
import { Download, Library, ListMusic, Menu } from "lucide-react-native";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MiniPlayer } from "@/features/player/mini-player";
import { OfflineBanner } from "@/features/downloads/offline-banner";
import { ToastHost } from "@/ui/toast";
import { colors, fonts } from "@/ui/theme";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs
        tabBar={props => (
          <View>
            <OfflineBanner />
            <MiniPlayer />
            <BottomTabBar {...props} insets={{ ...props.insets, bottom: insets.bottom }} />
          </View>
        )}
        screenOptions={{
          headerShown: false,
          tabBarStyle: { backgroundColor: colors.ink, borderTopColor: colors.line },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.text3,
          tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Медиатека", tabBarIcon: ({ color, size }) => <Library color={color} size={size} /> }} />
        <Tabs.Screen name="playlists" options={{ title: "Плейлисты", tabBarIcon: ({ color, size }) => <ListMusic color={color} size={size} /> }} />
        <Tabs.Screen name="downloads" options={{ title: "Скачанное", tabBarIcon: ({ color, size }) => <Download color={color} size={size} /> }} />
        <Tabs.Screen name="more" options={{ title: "Ещё", tabBarIcon: ({ color, size }) => <Menu color={color} size={size} /> }} />
      </Tabs>
      <ToastHost bottom={130} />
    </View>
  );
}
