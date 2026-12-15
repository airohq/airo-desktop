import { useState } from "react";

const defaults = { sessions: false, agentDetails: true };

// Store explicit layout choices only. Temporary changes for narrow windows
// must not overwrite the user's preferred desktop layout.
export function usePanelOpen(panel: keyof typeof defaults) {
  const key = "layout:" + panel;
  const [open, setOpen] = useState(() => {
    try {
      const value = localStorage.getItem(key);
      if (value === "true" || value === "false") return value === "true";
    } catch {
      // Storage can be unavailable in a restricted profile.
    }
    return defaults[panel];
  });

  function change(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      // Keep the control usable even if the profile is read-only or full.
    }
  }
  return [open, change] as const;
}
