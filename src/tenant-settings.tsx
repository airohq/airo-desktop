import { ResourceDialog } from "./resource-dialog";
import { Connections } from "./connections";
import { useState } from "react";
import { Blocks, Building2, Cable } from "lucide-react";
import type { TenantScope } from "./api";
import { Button } from "./ui/button";
import { Providers } from "./providers";

const pages = [
  { title: "Model providers", icon: Blocks, view: Providers },
  { title: "Connections", icon: Cable, view: Connections },
];

export type SettingsPage = {
  scope: TenantScope;
  setBusy: (message: string) => void;
  busy: string;
};

export function TenantSettings({
  scope,
  onClose,
}: {
  scope: TenantScope;
  onClose: () => void;
}) {
  const [page, select] = useState(pages[0]);
  const [busy, setBusy] = useState("");
  return (
    <ResourceDialog title="Tenant settings" busy={busy} onClose={onClose}>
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
          <page.view scope={scope} busy={busy} setBusy={setBusy} />
        </div>
      </div>
    </ResourceDialog>
  );
}
