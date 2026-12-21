import { api } from "./api";
import { forgetSession, saveUser, signInWithKaname, useAuth } from "./auth";
import { forgetServices, refreshServices, ServicesError } from "./services";

/** Hibiki profile for the history queue and the admin screen; filled again on every sync. */
export async function refreshHibikiUser() {
  const me = await api<{ user?: { id: string; login: string } | null }>("/me");
  if (me.user) await saveUser({ id: me.user.id, login: me.user.login });
}

/** Kaname sign-in, then the services of the account and the Hibiki profile. */
export async function signIn() {
  await signInWithKaname();
  try {
    const me = await refreshServices();
    if (!useAuth.getState().user) await saveUser({ id: "", login: me.login });
  } catch (error) {
    if (error instanceof ServicesError && error.status === 403) {
      await forgetSession();
      throw new Error("Доступ закрыт: аккаунт Kaname не активен");
    }
  }
  await refreshHibikiUser().catch(() => undefined);
}

export async function signOut() {
  await forgetSession();
  forgetServices();
}
