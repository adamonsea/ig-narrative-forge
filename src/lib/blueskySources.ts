/** Bluesky accounts in the app: the shared rules (re-exported) plus the sentences shown when something can't be done. */
export * from "../../supabase/functions/_shared/blueskySources.ts";

const ADD_ERRORS: Record<string, string> = {
  off: "Bluesky accounts aren't switched on for this feed.",
  not_account: "That isn't an account. Paste a handle or profile link.",
  not_found: "We couldn't find that account. Check the handle.",
  private: "This account asks not to be shown outside Bluesky.",
};
/** The one sentence shown when an account could not be followed. */
export const accountAddError = (reason?: string) => (reason && ADD_ERRORS[reason]) || "The account couldn't be added. Try again.";
/** The one sentence shown when accounts could not be suggested. */
export const accountSuggestError = () => "We couldn't find accounts just now.";
