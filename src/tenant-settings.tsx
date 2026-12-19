import { Mcps } from "./mcps";
import { Connections } from "./connections";
import { useEffect, useRef, useState } from "react";
import { Blocks, Building2, Cable, Server, X } from "lucide-react";
import type { Scope } from "./api";
import { Button } from "./ui/button";
import { Providers } from "./providers";

const pages = [
  { title: "Model providers", icon: Blocks, view: Providers },
  { title: "Connections", icon: Cable, view: Connections },
  { title: "MCP servers", icon: Server, view: Mcps },
];

export type SettingsPage = {
  scope: Scope;
  onServers: (names: string[]) => void;
  setBusy: (message: string) => void;
  busy: string;
};

export function TenantSettings({
  scope,
  onClose,
  onServers,
}: {
  scope: Scope;
  onServers: (names: string[]) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, select] = useState(pages[0]);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="tenant-settings"
      aria-label="Tenant settings"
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
          <h1>Tenant settings</h1>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close tenant settings"
            disabled={!!busy}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav
            className="flex w-56 shrink-0 flex-col gap-1 border-r bg-(--side) p-3"
            aria-label="Tenant settings"
          >
            <h3 className="px-3 py-2 text-(--muted)">
              <Building2 className="shrink-0" />
              {scope.tenant}
            </h3>
            {pages.map((item) => (
              <Button
                key={item.title}
                disabled={!!busy}
                variant="ghost"
                className="justify-start aria-current:bg-(--tint)"
                aria-current={page === item ? "page" : undefined}
                onClick={() => select(item)}
              >
                <item.icon />
                {item.title}
              </Button>
            ))}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto" key={page.title}>
            <page.view
              onServers={onServers}
              scope={scope}
              busy={busy}
              setBusy={setBusy}
            />
          </div>
        </div>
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
