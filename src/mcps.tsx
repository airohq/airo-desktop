import { useState, useRef, useEffect } from "react";
import type { Scope, McpList, ManagedMcp } from "./api";
import { Button } from "./ui/button";

function McpFields({ data, item }: { data: McpList; item?: ManagedMcp }) {
  const [selected, select] = useState(
    item?.connection ?? data.connections[0]?.name ?? "",
  );
  const connection = data.connections.find((c) => c.name === selected);
  return (
    <>
      {!item && (
        <label>
          Server name
          <input required name="name" placeholder="github-issues" />
        </label>
      )}
      <label>
        Connection
        <select
          required
          name="connection"
          value={selected}
          onChange={(e) => select(e.target.value)}
        >
          {!connection && <option value="">Choose a connection</option>}
          {data.connections.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      <label>
        Allowed tools
        <input
          name="tools"
          defaultValue={item?.tools.join(", ")}
          placeholder="list_issues, issue_read"
        />
      </label>
      {connection?.tools.length ? (
        <small className="select-text">
          Reported tools · {connection.tools.join(", ")}
        </small>
      ) : null}
      <label>
        Allowed resources
        <input
          name="resources"
          defaultValue={item?.resources.join(", ")}
          placeholder="owner/repository"
        />
      </label>
      <p className="text-(--muted)">
        Separate names with commas. Leaving a field blank allows all tools or
        all resources. Resource limits can disable callers that don’t support
        them.
      </p>
    </>
  );
}
function names(form: FormData, key: string) {
  return [
    ...new Set(
      String(form.get(key) ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

export function McpDialog({
  scope,
  data,
  item,
  onClose,
  onSaved,
}: {
  scope: Scope;
  data: McpList;
  item?: ManagedMcp;
  onClose: () => void;
  onSaved: (servers: string[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function save(form: FormData | null) {
    const remove = form === null;
    if (busy) return;
    if (
      remove &&
      !confirm(
        "Delete " +
          item?.name +
          "? Agents in " +
          scope.project +
          " may lose access to its tools.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const name = item?.name ?? String(form?.get("name")).trim();
      if (!form) {
        if (!item) return;
        await window.airo.request({ op: "deleteMcp", scope, server: item });
      } else {
        const spec = {
          connection: String(form.get("connection")),
          tools: names(form, "tools"),
          resources: names(form, "resources"),
        };
        if (item)
          await window.airo.request({
            op: "updateMcp",
            scope,
            server: item,
            spec,
          });
        else await window.airo.request({ op: "createMcp", scope, name, spec });
      }
      const servers = data.items.map((s) => s.name).filter((n) => n !== name);
      if (!remove) servers.push(name);
      onSaved(servers.sort());
      dialog.current?.close();
    } catch (e) {
      setError(
        String(e).replace(
          /^Error: Error invoking remote method 'request': Error: /,
          "",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="MCP server"
      className="wrap-anywhere"
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(new FormData(e.currentTarget));
        }}
      >
        <fieldset disabled={busy}>
          <div>
            <h1>{item?.name ?? "New MCP server"}</h1>
            <p className="text-(--muted)">Project · {scope.project}</p>
            {item && (
              <p>
                {item.status}
                {item.callers &&
                  " · " +
                    ([
                      item.callers.agents && "Agents",
                      item.callers.people && "People",
                    ]
                      .filter(Boolean)
                      .join(", ") || "No callers")}
              </p>
            )}
          </div>
          {data.connections.length ? (
            <McpFields data={data} item={item} />
          ) : (
            <p>Add a connection in Tenant settings first.</p>
          )}
          <div className="flex items-center justify-end gap-2">
            {item && (
              <Button
                className="mr-auto text-red-600 dark:text-red-400"
                type="button"
                variant="ghost"
                onClick={() => void save(null)}
              >
                Delete MCP server
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!data.connections.length}>
              {item ? "Save changes" : "Create MCP server"}
            </Button>
          </div>
        </fieldset>
      </form>
      {busy && (
        <div
          role="status"
          className="flex items-center justify-between px-6 pb-5"
        >
          Saving…
          <Button variant="ghost" onClick={() => window.airo.stop()}>
            Stop waiting
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="px-6 pb-5 text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </dialog>
  );
}
