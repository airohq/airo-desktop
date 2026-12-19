import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Provider, ProviderAction } from "./api";
import { Button } from "./ui/button";

type Edit = { kind: "create" } | { kind: "key" | "delete"; provider: Provider };

import { ListHeading, useWatchedList } from "./resource-list";
import type { SettingsPage } from "./tenant-settings";
export function Providers({ scope, busy, setBusy }: SettingsPage) {
  const { data: items, watchError } = useWatchedList({
    op: "providers",
    scope,
  });
  const [edit, setEdit] = useState<Edit>();
  const [type, setType] = useState("OpenAI");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const provider = edit && edit.kind !== "create" ? edit.provider : undefined;

  function navigate(next?: Edit) {
    setEdit(next);
    setError("");
    setNotice("");
  }

  async function save(change: Exclude<ProviderAction, { op: "providers" }>) {
    setError("");
    setNotice("");
    try {
      setBusy(
        change.op === "deleteProvider" ? "Deleting provider…" : "Saving…",
      );
      await window.airo.request(change);
      setEdit(undefined);
      setNotice(
        change.op === "createProvider"
          ? "Provider created. Set its API key to connect."
          : change.op === "setupProvider"
            ? "Key saved. Model discovery updates automatically."
            : "Provider deleted.",
      );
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

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !edit) return;
          const data = new FormData(e.currentTarget);
          const field = (key: string) => String(data.get(key) ?? "").trim();
          if (edit.kind === "create")
            void save({
              op: "createProvider",
              scope,
              name: field("name"),
              type,
              baseURL: field("baseURL"),
            });
          else if (edit.kind === "delete")
            void save({
              op: "deleteProvider",
              scope,
              provider: edit.provider,
            });
          else {
            const apiKey = field("apiKey");
            e.currentTarget.reset();
            void save({
              op: "setupProvider",
              scope,
              provider: edit.provider,
              apiKey,
            });
          }
        }}
      >
        <fieldset disabled={!!busy}>
          <ListHeading
            title="Model providers"
            description="Shared by all projects in this tenant."
            disabled={!items}
            add={edit ? undefined : () => navigate({ kind: "create" })}
          />
          {!edit ? (
            <div className="summary">
              {!items && !watchError && <p role="status">Loading…</p>}
              {items?.length === 0 && (
                <p className="hint">No model providers yet</p>
              )}
              {!!items?.length && (
                <ul>
                  {items.map((item) => (
                    <li key={item.uid}>
                      <div className="min-w-0 flex-1">
                        <h2>{item.name}</h2>
                        <p className="text-(--muted)">
                          {item.type} ·{" "}
                          {item.ready
                            ? "Ready"
                            : item.reason === "CredentialsRequired"
                              ? "API key required"
                              : item.reason || "Pending"}{" "}
                          · {item.models}{" "}
                          {item.models === 1 ? "model" : "models"}
                        </p>
                        {item.baseURL && <small>{item.baseURL}</small>}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          navigate({ kind: "key", provider: item })
                        }
                      >
                        {item.ready ? "Rotate key" : "Set API key"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={"Delete " + item.name}
                        onClick={() =>
                          navigate({ kind: "delete", provider: item })
                        }
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              {edit.kind === "create" ? (
                <>
                  <label>
                    Provider name
                    <input
                      autoFocus
                      name="name"
                      required
                      pattern="[a-z0-9][a-z0-9\-]*"
                      placeholder="production"
                    />
                  </label>
                  <label>
                    Provider type
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value)}
                    >
                      <option>OpenAI</option>
                      <option>Anthropic</option>
                      <option value="OpenAICompatible">
                        OpenAI compatible
                      </option>
                      <option>Jev</option>
                    </select>
                  </label>
                  {(type === "OpenAICompatible" || type === "Anthropic") && (
                    <label key={type}>
                      HTTPS base URL{type === "Anthropic" && " (optional)"}
                      <input
                        name="baseURL"
                        type="url"
                        pattern="https://.+"
                        required={type === "OpenAICompatible"}
                        placeholder={
                          type === "Anthropic"
                            ? "https://api.anthropic.com"
                            : "https://example.com/v1"
                        }
                      />
                    </label>
                  )}
                </>
              ) : (
                <>
                  <h2>
                    {provider?.name} · {provider?.type}
                  </h2>
                  {provider?.baseURL && <p>{provider.baseURL}</p>}
                  {edit.kind === "delete" ? (
                    <p>
                      Deleting this provider can interrupt agents using its
                      models in any project in {scope.tenant}.
                    </p>
                  ) : (
                    <>
                      <p>
                        This key replaces any existing key for this provider
                        across all projects.
                      </p>
                      <label>
                        API key
                        <input
                          autoFocus
                          type="password"
                          autoComplete="new-password"
                          name="apiKey"
                          required
                        />
                      </label>
                    </>
                  )}
                </>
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
                    ? "Delete provider"
                    : edit.kind === "key"
                      ? "Save key"
                      : "Create provider"}
                </Button>
              </div>
            </>
          )}
        </fieldset>
      </form>
      {watchError && (
        <p role="status" className="px-6 pb-5">
          {watchError}
        </p>
      )}
      {notice && (
        <p className="px-6 pb-5" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="px-6 pb-5 text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
