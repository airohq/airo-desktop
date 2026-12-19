import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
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

export function ListHeading({
  title,
  description,
  add,
  disabled,
}: {
  title?: string;
  description: string;
  add?: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        {title && <h1>{title}</h1>}
        <p className="text-(--muted)">{description}</p>
      </div>
      {add && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={add}
        >
          <Plus /> Add
        </Button>
      )}
    </div>
  );
}

export type Edit<T> = { kind: "create" } | { kind: "edit" | "delete"; item: T };
export function ResourceList<T extends ResourceRef, D extends { items: T[] }>({
  busy,
  setBusy,
  title,
  noun,
  description,
  data,
  watchError,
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
  data?: D;
  watchError: string;
  details: (item: T) => ReactNode;
  fields: (data: D, item?: T) => ReactNode;
  save: (edit: Edit<T>, form: FormData) => Promise<void>;
  actions?: (item: T, run: (task: () => Promise<void>) => void) => ReactNode;
  warning: string;
  canAdd: (data: D) => string;
  editable?: boolean;
}) {
  const [options, setOptions] = useState<D>();
  const [edit, setEdit] = useState<Edit<T>>();
  const [error, setError] = useState("");
  function navigate(next?: Edit<T>) {
    setOptions(next ? data : undefined);
    setEdit(next);
    setError("");
  }
  async function run(task: () => Promise<void>) {
    setError("");
    setBusy("Working…");
    try {
      await task();
      navigate();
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
  const reason = data && canAdd(data);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        if (edit && !busy) void run(() => save(edit, form));
      }}
    >
      <fieldset disabled={!!busy}>
        {(!edit || title || edit.kind === "delete") && (
          <ListHeading
            title={title}
            description={description}
            disabled={!data || !!reason}
            add={edit ? undefined : () => navigate({ kind: "create" })}
          />
        )}
        {edit && options ? (
          <>
            {edit.kind === "delete" ? (
              <div>
                <h2>Delete {edit.item.name}?</h2>
                <p>{warning}</p>
              </div>
            ) : (
              fields(options, edit.kind === "edit" ? edit.item : undefined)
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
            <div className="summary">
              {!data && !watchError && <p role="status">Loading…</p>}
              {reason && <p>{reason}</p>}
              {data?.items.length === 0 && (
                <p className="hint">No {noun}s yet</p>
              )}
              {!!data?.items.length && (
                <ul>
                  {data.items.map((item) => (
                    <li key={item.uid}>
                      <div className="min-w-0 flex-1">
                        <h2>{item.name}</h2>
                        <div className="text-(--muted)">{details(item)}</div>
                      </div>
                      {actions?.(item, run)}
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
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
        {watchError && <p role="status">{watchError}</p>}
        {error && (
          <p role="alert" className="text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
