import "server-only";
import { cookies } from "next/headers";
import type { ToastKind } from "@/components/Toasts";

/** Leaves a toast for the next page (survives the redirect of a server action). */
export async function setFlash(kind: ToastKind, title: string, description?: string) {
  (await cookies()).set("flash", JSON.stringify({ kind, title, description }), {
    path: "/",
    maxAge: 60,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    // Read and cleared by the browser (AppToaster), so not httpOnly.
    httpOnly: false,
  });
}
