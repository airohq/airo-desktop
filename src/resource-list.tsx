import { useEffect, useState, type ReactNode } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import type { SettingsPage } from "./tenant-settings";
import type { ResourceRef } from "./api";

export type Edit<T> = { kind: "create" } | { kind: "edit" | "delete"; item: T };
export function ResourceList<T extends ResourceRef, D extends { items: T[] }>({
  busy,
  setBusy,
  title,
  noun,
  description,
  load,
  details,
  fields,
  save,
  actions,
  warning,
  canAdd,
  editable,
}: Pick<SettingsPage, "busy" | "setBusy"> & {
  title?: string;
  noun: string;
  description: string;
  load: () => Promise<D>;
  details: (item: T) => ReactNode;
  fields: (data: D, item?: T) => ReactNode;
  save: (edit: Edit<T>, form: FormData) => Promise<void>;
  actions?: (item: T, run: (task: () => Promise<void>) => void) => ReactNode;
  warning: string;
  canAdd: (data: D) => string;
  editable?: boolean;
}) {
  const [data, setData] = useState<D>();
  const [edit, setEdit] = useState<Edit<T>>();
  const [error, setError] = useState("");
  function navigate(next?: Edit<T>) {
    setEdit(next);
    setError("");
  }
  async function refresh(task?: () => Promise<void>) {
    setError("");
    try {
      if (task) {
        setBusy("Working…");
        await task();
        setEdit(undefined);
      }
      setBusy("Loading…");
      setData(undefined);
      setData(await load());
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
  useEffect(() => {
    void refresh();
  }, []);
  const reason = data && canAdd(data);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        if (edit && !busy) void refresh(() => save(edit, form));
      }}
    >
      <fieldset disabled={!!busy}>
        <div>
          {title && <h1>{title}</h1>}
          <p className="text-(--muted)">{description}</p>
        </div>
        {edit && data ? (
          <>
            {edit.kind === "delete" ? (
              <div>
                <h2>Delete {edit.item.name}?</h2>
                <p>{warning}</p>
              </div>
            ) : (
              fields(data, edit.kind === "edit" ? edit.item : undefined)
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                data-cancel
                onClick={() => navigate()}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className={
                  edit.kind === "delete" ? "bg-red-700 hover:bg-red-800" : ""
                }
              >
                {edit.kind === "delete"
                  ? "Delete " + noun
                  : edit.kind === "create"
                    ? "Create " + noun
                    : "Save changes"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void refresh()}
              >
                <RefreshCw />
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!data || !!reason}
                onClick={() => navigate({ kind: "create" })}
              >
                <Plus />
                Add {noun}
              </Button>
            </div>
            {reason && <p>{reason}</p>}
            {data?.items.length === 0 && (
              <p className="rounded-xl bg-(--side) p-5 text-center">
                No {noun}s yet
              </p>
            )}
            {data?.items.map((item) => (
              <div
                key={item.uid}
                className="flex items-center gap-2 border-t pt-4"
              >
                <div className="min-w-0 flex-1">
                  <h2>{item.name}</h2>
                  <div className="text-(--muted)">{details(item)}</div>
                </div>
                {actions?.(item, refresh)}
                {editable && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => navigate({ kind: "edit", item })}
                  >
                    Edit
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={"Delete " + item.name}
                  onClick={() => navigate({ kind: "delete", item })}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </>
        )}
        {error && (
          <p role="alert" className="text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
