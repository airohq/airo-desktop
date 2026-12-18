import { useEffect, useRef, useState } from "react";
import { Building2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import type { Provider, ProviderAction, TenantScope } from "./api";
import { Button } from "./ui/button";

type Edit = { kind: "create" } | { kind: "key" | "delete"; provider: Provider };

export function Providers({
  scope,
  onClose,
}: {
  scope: TenantScope;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Provider[]>();
  const [edit, setEdit] = useState<Edit>();
  const [type, setType] = useState("OpenAI");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const provider = edit && edit.kind !== "create" ? edit.provider : undefined;

  function navigate(next?: Edit) {
    setEdit(next);
    setError("");
    setNotice("");
  }

  async function refresh(
    change?: Exclude<ProviderAction, { op: "providers" }>,
  ) {
    setError("");
    setNotice("");
    try {
      if (change) {
        setBusy(
          change.op === "deleteProvider" ? "Deleting provider…" : "Saving…",
        );
        await window.airo.request(change);
        setEdit(undefined);
        setNotice(
          change.op === "createProvider"
            ? "Provider created. Set its API key to connect."
            : change.op === "setupProvider"
              ? "Key saved. Refresh to check model discovery."
              : "Provider deleted.",
        );
      }
      setBusy("Loading providers…");
      setItems(undefined);
      setItems(await window.airo.request({ op: "providers", scope }));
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
    dialog.current?.showModal();
    void refresh();
  }, []);

  return (
    <dialog
      className="providers"
      aria-labelledby="providers-title"
      ref={dialog}
      onClose={onClose}
      onCancel={(e) => {
        if (busy || edit) e.preventDefault();
        if (!busy && edit) navigate();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !edit) return;
          const data = new FormData(e.currentTarget);
          const field = (key: string) => String(data.get(key) ?? "").trim();
          if (edit.kind === "create")
            void refresh({
              op: "createProvider",
              scope,
              name: field("name"),
              type,
              baseURL: field("baseURL"),
            });
          else if (edit.kind === "delete")
            void refresh({
              op: "deleteProvider",
              scope,
              provider: edit.provider,
            });
          else {
            const apiKey = field("apiKey");
            e.currentTarget.reset();
            void refresh({
              op: "setupProvider",
              scope,
              provider: edit.provider,
              apiKey,
            });
          }
        }}
      >
        <fieldset disabled={!!busy}>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-(--muted)">
                <Building2 /> Tenant · {scope.tenant}
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close providers"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </Button>
            </div>
            <h1 id="providers-title">Model providers</h1>
            <p className="text-(--muted)">
              Shared by all projects in this tenant.
            </p>
          </div>
          {!edit ? (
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
                  disabled={!items}
                  onClick={() => navigate({ kind: "create" })}
                >
                  <Plus />
                  Add provider
                </Button>
              </div>
              {items?.length === 0 && (
                <p className="rounded-xl bg-(--side) p-5 text-center">
                  No model providers yet
                </p>
              )}
              {items?.map((item) => (
                <div
                  key={item.uid}
                  className="flex items-center gap-2 border-t pt-4"
                >
                  <div className="min-w-0 flex-1">
                    <h2>{item.name}</h2>
                    <p className="text-(--muted)">
                      {item.type} ·{" "}
                      {item.ready
                        ? "Ready"
                        : item.reason === "CredentialsRequired"
                          ? "API key required"
                          : item.reason || "Pending"}{" "}
                      · {item.models} {item.models === 1 ? "model" : "models"}
                    </p>
                    {item.baseURL && <small>{item.baseURL}</small>}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate({ kind: "key", provider: item })}
                  >
                    {item.ready ? "Rotate key" : "Set API key"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={"Delete " + item.name}
                    onClick={() => navigate({ kind: "delete", provider: item })}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </>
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
      {busy && (
        <div
          className="flex items-center justify-between px-6 pb-5"
          role="status"
        >
          {busy}
          <Button variant="ghost" onClick={() => window.airo.stop()}>
            Stop waiting
          </Button>
        </div>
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
    </dialog>
  );
}
