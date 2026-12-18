import { completeAuthRedirect, isAuthRedirect } from "@/lib/auth";

/** System links into the app: the sign-in redirect goes to the waiting sign-in, not to a screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (isAuthRedirect(path) || /^\/?auth(\?|$)/.test(path)) {
    completeAuthRedirect(path.startsWith("ougi:") ? path : `ougi://auth${path.slice(path.indexOf("?"))}`);
    return "/";
  }
  return path;
}
