import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { Field, Text } from "@/ui/primitives";
import { space } from "@/ui/theme";
import { toast, toastError } from "@/ui/toast";
import { NoteEditor } from "./note-editor";
import { invalidateLibrary, setItemCache } from "./queries";

/** «Название и заметка»: own title (saved when editing ends) and the personal note. */
export function AboutPanel({ item, readOnly }: { item: ItemDto; readOnly: boolean }) {
  const [title, setTitle] = useState(item.title);
  const [saved, setSaved] = useState(item.title);

  async function saveTitle() {
    const value = title.trim();
    if (!value || value === saved) { setTitle(saved); return; }
    try {
      const updated = await api<ItemDto>(`/items/${encodeURIComponent(item.id)}`, "PATCH", { title: value });
      setSaved(value);
      setTitle(value);
      if (updated?.id) setItemCache(updated);
      toast("Название сохранено");
      invalidateLibrary();
    } catch (e) {
      toastError(e);
      setTitle(saved);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <Field label="Название" value={title} maxLength={1000} editable={!readOnly} onChangeText={setTitle}
        onEndEditing={() => void saveTitle()} returnKeyType="done" />
      <Text variant="small">
        Название источника: {item.originalTitle || "неизвестно"}. Ваше название сохраняется, даже если источник исчезнет.
      </Text>
      <NoteEditor kind="item" id={item.id} readOnly={readOnly} />
    </View>
  );
}
