import { DialogHeader, Field } from "./ui/dialog";
import React, { useEffect, useRef, useState } from "react";
import { ArrowDownCircle, RotateCw, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import type { UpdateState } from "./api";

export function useUpdates({
  blocked,
  discard,
}: {
  blocked: boolean;
  discard: () => boolean;
}) {
  const [state, set] = useState<UpdateState | null>(null);
  const [open, show] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    void window.airo.update("state").then(set);
    return window.airo.onUpdate((value) =>
      value === "show" ? show(true) : set(value),
    );
  }, []);
  useEffect(() => {
    if (!state || blocked) return;
    if (open) {
      dialog.current?.showModal();
      return;
    }
    const { status, channel, version } = state;
    if (status !== "available" && status !== "ready") return;
    const key = "update-prompt-" + status;
    if (localStorage.getItem(key) === version) return;
    if (channel === "dev") {
      const now = Date.now();
      if (now - Number(localStorage.getItem("update-last-dev")) < 86400000)
        return;
      localStorage.setItem("update-last-dev", String(now));
    }
    localStorage.setItem(key, version!);
    show(true);
  }, [state, blocked, open]);
  if (!state) return null;
  const { status, version, current, automatic, channel } = state;
  const busy = ["downloading", "checking", "installing"].includes(status);
  const title = {
    idle: "Software updates",
    checking: "Checking for updates…",
    current: "No newer version available",
    available: "Update available",
    downloading: `Downloading… ${state.percent}%`,
    opened: "Finish installation in Finder",
    ready: "Restart to update",
    installing: "Restarting…",
    error: "Update failed",
  }[status];
  const Icon =
    status === "ready"
      ? RotateCw
      : status === "available"
        ? ArrowDownCircle
        : RefreshCw;
  function close() {
    if (version && (status === "available" || status === "ready"))
      localStorage.setItem("update-prompt-" + status, version);
    dialog.current?.close();
    show(false);
  }
  const pending =
    status === "available" ||
    status === "ready" ||
    status === "downloading" ||
    status === "opened" ||
    status === "installing";
  return {
    title,
    status,
    Icon,
    pending,
    busy,
    show: () => show(true),
    dialog: (
      <dialog ref={dialog} aria-label={title} onCancel={close}>
        <DialogHeader
          title={title}
          icon={<Icon />}
          onClose={close}
          disabled={status === "installing"}
        />
        <fieldset>
          <p>
            Installed version {current}
            {version && (
              <>
                <br />
                New version {version}
              </>
            )}
          </p>
          {state.manualMac && (
            <p className="hint">
              {status === "opened"
                ? "Save your work, quit Airo, then drag Airo into Applications and reopen it."
                : "This development build opens a disk image for manual installation. macOS may ask you to approve the app."}
            </p>
          )}
          <Field
            label="Update channel"
            help={
              channel === "dev"
                ? "Get builds from every merge. Features may change or break."
                : "Only stable releases. Switching back waits for a newer stable version."
            }
          >
            <select
              className="rounded-md border p-2"
              value={channel}
              disabled={busy}
              onChange={(e) =>
                void window.airo.update(
                  e.target.value === "dev" ? "dev" : "stable",
                )
              }
            >
              <option value="stable">Stable</option>
              <option value="dev">Development</option>
            </select>
          </Field>
          <label className="update-check">
            <input
              type="checkbox"
              checked={automatic}
              disabled={busy}
              onChange={() =>
                void window.airo.update(automatic ? "disable" : "enable")
              }
            />
            Check automatically
          </label>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={close}
              disabled={status === "installing"}
            >
              {version && status !== "opened" ? "Later" : "Close"}
            </Button>
            <Button
              disabled={busy || blocked}
              onClick={() => {
                if (status === "ready") {
                  if (discard()) void window.airo.update("install");
                } else
                  void window.airo.update(
                    status === "available" ? "download" : "check",
                  );
              }}
            >
              {status === "ready"
                ? "Restart now"
                : status === "available"
                  ? "Update now"
                  : status === "error"
                    ? "Retry"
                    : "Check for updates"}
            </Button>
          </div>
        </fieldset>
      </dialog>
    ),
  };
}

export function Updates({ blocked }: { blocked: boolean }) {
  const updates = useUpdates({ blocked, discard: () => true });
  if (!updates) return null;
  const { Icon, busy, pending, title, show, dialog } = updates;
  return (
    <>
      <Button variant="ghost" size="sm" onClick={show}>
        <Icon className={busy ? "motion-safe:animate-spin" : ""} />
        {pending ? title : "Software updates"}
      </Button>
      {dialog}
    </>
  );
}
