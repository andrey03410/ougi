import { Alert } from "react-native";

/** Native confirmation; resolves true when the destructive/confirm action was chosen. */
export function confirm(title: string, message: string, action = "Удалить", destructive = true): Promise<boolean> {
  return new Promise(resolve => {
    Alert.alert(title, message, [
      { text: "Отмена", style: "cancel", onPress: () => resolve(false) },
      { text: action, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
