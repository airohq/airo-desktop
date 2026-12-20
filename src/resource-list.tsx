import {
  Breadcrumb,
  ResourceActions,
  ResourceChevron,
} from "./ui/resource-page";
import { FormActions } from "./ui/dialog";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { Button } from "./ui/button";
import type { SettingsPage } from "./tenant-settings";
import type { ResourceRef, Result, WatchAction } from "./api";

export function useWatchedList<T extends WatchAction>(
  action: T,
  onData?: (data: Result<T>) => void,
) {
  const [data, setData] = useState<Result<T>>();
  const [error, setError] = useState("");
  const receive = useEffectEvent((next: Result<T>) => {
    setData(next);
    setError("");
    onData?.(next);
  });
  const { scope } = action;
  const project = "project" in scope ? scope.project : undefined;
  useEffect(() => {
    setData(undefined);
    setError("");
    return window.airo.watch(action, (next) => receive(next), setError);
  }, [action.op, scope.account, scope.tenant, project]);
  return { data, watchError: error };
}

export type Edit<T> = { kind: "create" } | { kind: "edit" | "delete"; item: T };

type Change<T> = Edit<T> | { kind: "key"; item: T; label: string };
type View<T> =
  | { kind: "list" }
  | { kind: "detail"; item: { name: string; uid?: string } }
  | Change<T>;

export function ResourceList<T extends ResourceRef>({
  title,
  initialName,
  noun,
  items,
  watchError,
  busy,
  setBusy,
  setDirty,
  canLeave,
  blocked,
  summary,
  details,
  fields,
  save,
  warning,
  editable,
  secondary,
}: SettingsPage & {
  title: string;
  noun: string;
  items?: T[];
  watchError: string;
  blocked?: string;
  summary: (item: T) => { type: string; status: string; note?: string };
  details: (item: T) => [string, string | undefined][];
  fields: (item?: T, keyForm?: boolean) => ReactNode;
  save: (change: Change<T>, data: FormData) => Promise<void>;
  warning: string;
  editable?: (item: T) => boolean;
  secondary?: (
    item: T,
  ) => { label: string; openInBrowser?: () => Promise<void> } | undefined;
}) {
  const [view, setView] = useState<View<T>>(
    initialName
      ? { kind: "detail", item: { name: initialName } }
      : { kind: "list" },
  );
  const [query, search] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const item = "item" in view ? view.item : undefined;
  const current =
    item &&
    items?.find((row) =>
      item.uid ? row.uid === item.uid : row.name === item.name,
    );
  const change =
    view.kind === "detail" || view.kind === "list" ? undefined : view;
  const extra = current && secondary?.(current);
  const heading =
    {
      list: title,
      detail: item?.name,
      key: view.kind === "key" ? view.label : "",
      create: "New " + noun,
      delete: "Delete " + noun,
      edit: "Edit " + noun,
    }[view.kind] ?? title;
  function navigate(next: View<T> = { kind: "list" }) {
    setDirty(false);
    setError("");
    setNotice("");
    setView(next);
  }
  function back() {
    if (change && item) navigate({ kind: "detail", item });
    else navigate();
  }
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (
      busy ||
      view.kind === "list" ||
      event.key !== "Escape" ||
      event.defaultPrevented ||
      document.querySelector("[role=menu]")
    )
      return;
    if (canLeave()) back();
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => escape(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const parents = [
    {
      label: title,
      open: () => {
        if (canLeave()) navigate();
      },
    },
  ];
  if (item && change)
    parents.push({
      label: item.name,
      open: () => {
        if (canLeave()) back();
      },
    });
  async function run(task: () => Promise<void>, success: () => void) {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(
      change?.kind === "delete"
        ? "Deleting…"
        : change
          ? "Saving…"
          : "Opening installation…",
    );
    try {
      await task();
      success();
    } catch (e) {
      setError(
        String(e).replace(
          /^Error: Error invoking remote method 'request': Error: /,
          "",
        ),
      );
    } finally {
      setBusy("");
    }
  }
  const filtered = items?.filter((row) =>
    [row.name, ...Object.values(summary(row))]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="mcp-page tenant-resources" aria-label={title}>
      <header className="page-toolbar" inert={!!busy}>
        {view.kind !== "list" && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={"Back to " + parents.at(-1)!.label}
              onClick={() => {
                if (canLeave()) back();
              }}
            >
              <ArrowLeft />
            </Button>
            <Breadcrumb
              parents={parents}
              current={
                view.kind === "edit"
                  ? "Edit"
                  : view.kind === "delete"
                    ? "Delete"
                    : heading
              }
            />
          </>
        )}
        <div className="page-actions">
          {view.kind === "list" && (
            <Button
              size="sm"
              disabled={!items || !!blocked}
              onClick={() => navigate({ kind: "create" })}
            >
              <Plus /> Add
            </Button>
          )}
          {view.kind === "detail" && current && (
            <ResourceActions
              name={current.name}
              edit={
                !editable || editable(current)
                  ? () => navigate({ kind: "edit", item: current })
                  : undefined
              }
              remove={() => navigate({ kind: "delete", item: current })}
              secondary={
                extra && {
                  label: extra.label,
                  browser: !!extra.openInBrowser,
                  open: () =>
                    extra.openInBrowser
                      ? void run(extra.openInBrowser, () => {})
                      : navigate({
                          kind: "key",
                          item: current,
                          label: extra.label,
                        }),
                }
              }
            />
          )}
          {change && (
            <FormActions
              form="tenant-form"
              action={
                change.kind === "delete"
                  ? "Delete"
                  : change.kind === "create"
                    ? "Create"
                    : "Save"
              }
              disabled={!!busy || (!!item && !current)}
              cancel={back}
            />
          )}
        </div>
      </header>
      <div className="mcp-body" key={view.kind}>
        <div className="mcp-content space-y-5">
          <h1>{heading}</h1>
          {watchError && <p role="status">{watchError}</p>}
          {error && (
            <p role="alert" className="text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {!items && !watchError && <p role="status">Loading…</p>}
          {items && item && !current && (
            <p role="status">This {noun} is no longer available.</p>
          )}
          {view.kind === "list" && items && (
            <>
              {blocked && <p>{blocked}</p>}
              {items.length === 0 ? (
                <p className="mcp-empty">No {noun}s yet</p>
              ) : (
                <>
                  <label className="search">
                    <Search size={16} />
                    <input
                      aria-label={"Search " + title.toLowerCase()}
                      placeholder={"Search " + title.toLowerCase()}
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  {!filtered?.length ? (
                    <p className="mcp-empty">No matching {noun}s</p>
                  ) : (
                    <div className="mcp-list">
                      <table>
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Type</th>
                            <th>Status</th>
                            <th aria-hidden="true" />
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map((row) => {
                            const { type, status, note } = summary(row);
                            return (
                              <tr key={row.uid}>
                                <td>
                                  <button
                                    className="mcp-link"
                                    onClick={() =>
                                      navigate({ kind: "detail", item: row })
                                    }
                                  >
                                    {row.name}
                                  </button>
                                  {note && <small>{note}</small>}
                                </td>
                                <td>{type}</td>
                                <td>
                                  <span
                                    className="mcp-status"
                                    data-status={status}
                                  >
                                    {status}
                                  </span>
                                </td>
                                <ResourceChevron />
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {view.kind === "detail" && current && (
            <dl className="tenant-details">
              {details(current).map(
                ([label, value]) =>
                  value && (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ),
              )}
            </dl>
          )}
          {change && (
            <form
              id="tenant-form"
              onChange={() => setDirty(true)}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                if (change.kind === "key") e.currentTarget.reset();
                void run(
                  () => save(change, data),
                  () => {
                    if (change.kind === "delete" || change.kind === "create") {
                      if (change.kind === "create") search("");
                      navigate();
                    } else back();
                    if (change.kind === "key")
                      setNotice(
                        "Key saved. Model discovery updates automatically.",
                      );
                  },
                );
              }}
            >
              <fieldset disabled={!!busy || (!!item && !current)}>
                {change.kind === "delete" ? (
                  <div className="mcp-confirm">
                    <h2>Delete {change.item.name}?</h2>
                    <p>{warning}</p>
                  </div>
                ) : (
                  fields(
                    change.kind === "create" ? undefined : change.item,
                    change.kind === "key",
                  )
                )}
              </fieldset>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
