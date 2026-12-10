import { setResponseHeader } from "@tanstack/react-start/server";

/** Prevent authenticated or owner-scoped server-function responses from entering shared caches. */
export function setPrivateNoStore(): void {
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("Pragma", "no-cache");
}
