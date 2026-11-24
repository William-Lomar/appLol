"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Toaster, toast } from "sonner";

export const FLASH_COOKIE = "flash";

export type ToastKind = "success" | "error" | "info";

export function notify(kind: ToastKind, title: string, description?: string, id?: string) {
  const opts = { description, id };
  if (kind === "success") toast.success(title, opts);
  else if (kind === "error") toast.error(title, { ...opts, duration: 8000 });
  else toast(title, opts);
}

/** Global toaster + shows a one-shot "flash" message left by a server action before a redirect. */
export function AppToaster() {
  const pathname = usePathname();
  // Re-checked on every navigation: the root layout stays mounted across redirects.
  useEffect(() => {
    const match = document.cookie.split("; ").find((c) => c.startsWith(`${FLASH_COOKIE}=`));
    if (!match) return;
    document.cookie = `${FLASH_COOKIE}=; Max-Age=0; Path=/`;
    try {
      const f = JSON.parse(decodeURIComponent(match.slice(FLASH_COOKIE.length + 1))) as {
        kind: ToastKind;
        title: string;
        description?: string;
      };
      notify(f.kind, f.title, f.description, "flash");
    } catch {
      // ignore a malformed cookie
    }
  }, [pathname]);

  return (
    <Toaster
      theme="dark"
      position="top-right"
      richColors
      closeButton
      offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      mobileOffset={{ top: "calc(env(safe-area-inset-top) + 8px)", left: 12, right: 12 }}
      toastOptions={{ style: { fontFamily: "var(--font-geist-sans)" } }}
    />
  );
}

/**
 * Lets a Server Component raise a toast (e.g. an OP.GG or database error found while rendering).
 * The id keeps re-renders from stacking duplicates.
 */
export function ServerToast({
  id,
  kind,
  title,
  description,
}: {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
}) {
  useEffect(() => {
    notify(kind, title, description, id);
  }, [id, kind, title, description]);
  return null;
}
