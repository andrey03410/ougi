import { ChevronDown, ChevronRight, NotebookPen } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Field, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { noteFor, saveNote, useNotes, type NoteKind } from "./queries";

/** Personal note of a record or a source, collapsed like the site's <details>. */
export function NoteEditor({ kind, id, readOnly }: { kind: NoteKind; id: string; readOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const notes = useNotes(!readOnly);
  const saved = noteFor(notes.data, kind, id) ?? "";
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function save(text: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await saveNote(kind, id, text);
      setDraft(undefined);
      setStatus(text.trim() ? "Заметка сохранена" : "Заметка удалена");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <View style={{ gap: space.sm }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 }}>
        <Chevron size={16} color={colors.text3} />
        <Text variant="bodyStrong">Заметка</Text>
        {saved ? <NotebookPen size={14} color={colors.accent} accessibilityLabel="Есть заметка" /> : null}
      </Pressable>
      {!open ? null : readOnly ? (
        <Text variant="small">Нет сети — заметки недоступны.</Text>
      ) : notes.error ? (
        <View style={{ gap: space.sm }}>
          <Text variant="small" style={{ color: colors.danger }}>Не удалось загрузить заметки. {(notes.error as Error).message}</Text>
          <Button compact label="Повторить" onPress={() => void notes.refetch()} style={{ alignSelf: "flex-start" }} />
        </View>
      ) : !notes.data ? (
        <Text variant="small">Загружаем заметку…</Text>
      ) : (
        <View style={{ gap: space.sm }}>
          <Field label="Личный текст" multiline maxLength={4000} editable={!busy} value={draft ?? saved}
            onChangeText={text => { setDraft(text); setStatus(""); }} />
          {error ? <Text variant="small" style={{ color: colors.danger }}>{error}</Text> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm }}>
            <Button compact label="Сохранить заметку" busy={busy} disabled={draft === undefined || draft === saved}
              onPress={() => void save(draft ?? "")} />
            {saved ? <Button compact kind="ghost" label="Удалить заметку" disabled={busy} onPress={() => void save("")} /> : null}
            {status ? <Text variant="small">{status}</Text> : null}
          </View>
        </View>
      )}
    </View>
  );
}
