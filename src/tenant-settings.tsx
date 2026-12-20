import { Connections } from "./connections";
import { useEffect, useState, useCallback } from "react";
import { Blocks, Building2, Cable } from "lucide-react";
import type { SettingsTarget, TenantScope } from "./api";
import { Button } from "./ui/button";
import { Providers } from "./providers";

const pages = [
  { title: "Model providers", icon: Blocks, view: Providers },
  { title: "Connections", icon: Cable, view: Connections },
];

export type SettingsPage = {
  scope: TenantScope;
  initialName?: string;
  setBusy: (message: string) => void;
  busy: string;
  setDirty: (dirty: boolean) => void;
  canLeave: () => boolean;
};

export function TenantSettings({ scope, connection }: SettingsTarget) {
  const [page, select] = useState(connection ? pages[1] : pages[0]);
  const [destination, setDestination] = useState({
    name: connection,
    revision: 0,
  });
  const [pending, openConnection] = useState<string>();
  const [busy, setBusy] = useState("");
  const [dirty, setDirty] = useState(false);
  const canLeave = useCallback(
    () => !dirty || confirm("Discard unsaved changes?"),
    [dirty],
  );
  useEffect(() => window.airo.onOpenConnection(openConnection), []);
  useEffect(() => {
    if (!pending || busy) return;
    openConnection(undefined);
    if (!canLeave()) return;
    setDirty(false);
    select(pages[1]);
    setDestination((previous) => ({
      name: pending,
      revision: previous.revision + 1,
    }));
  }, [pending, busy, canLeave]);
  return (
    <main className="tenant-window" aria-busy={!!busy}>
      <nav
        className="flex w-64 shrink-0 flex-col gap-1 p-4"
        aria-label="Tenant settings"
      >
        <div className="mb-3 flex items-center gap-3 px-2 py-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--violet) text-white">
            <Building2 size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-(--muted)">
              Tenant settings
            </div>
            <div
              title={scope.tenant}
              className="truncate text-lg font-semibold"
            >
              {scope.tenant}
            </div>
          </div>
        </div>
        {pages.map((item) => (
          <Button
            key={item.title}
            disabled={!!busy}
            variant="ghost"
            className="h-10 justify-start"
            aria-current={page === item ? "page" : undefined}
            onClick={() => {
              if (item !== page && canLeave()) {
                setDirty(false);
                setDestination({ name: undefined, revision: 0 });
                select(item);
              }
            }}
          >
            <item.icon />
            {item.title}
          </Button>
        ))}
        <div
          className="mt-auto truncate border-t px-2 pt-4 text-xs text-(--muted)"
          title={scope.account}
        >
          {scope.account}
        </div>
      </nav>
      <section>
        <page.view
          key={page.title + destination.revision}
          initialName={destination.name}
          scope={scope}
          busy={busy}
          setBusy={setBusy}
          setDirty={setDirty}
          canLeave={canLeave}
        />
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
      </section>
    </main>
  );
}
