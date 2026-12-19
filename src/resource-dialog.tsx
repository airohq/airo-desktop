import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./ui/button";

export function ResourceDialog({
  title,
  compact,
  busy,
  onClose,
  children,
}: {
  title: string;
  compact?: boolean;
  busy: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className={compact ? "resource-dialog compact" : "resource-dialog"}
      aria-label={title}
      ref={dialog}
      onClose={onClose}
      onCancel={(e) => {
        const cancel =
          dialog.current?.querySelector<HTMLButtonElement>("[data-cancel]");
        if (busy || cancel) e.preventDefault();
        if (!busy) cancel?.click();
      }}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b px-6 py-3">
          <h1>{title}</h1>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={"Close " + title}
            disabled={!!busy}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        {children}
        {busy && (
          <div
            role="status"
            className="flex items-center justify-between border-t px-6 py-2"
          >
            {busy}
            <Button variant="ghost" onClick={() => window.airo.stop()}>
              Stop waiting
            </Button>
          </div>
        )}
      </div>
    </dialog>
  );
}
