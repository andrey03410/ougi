import { Stack } from "expo-router";
import { ClassificationMigration } from "@/features/tags/classification-migration";

export default function MigrationScreen() {
  return <>
    <Stack.Screen options={{ title: "Перенос разметки" }} />
    <ClassificationMigration />
  </>;
}
