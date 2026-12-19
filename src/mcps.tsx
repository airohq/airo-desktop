import { useState } from "react";
import type { McpList, ManagedMcp } from "./api";
import { ResourceDialog } from "./resource-dialog";
import type { Scope } from "./api";
import { ResourceList } from "./resource-list";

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
      {item && <h2>Edit {item.name}</h2>}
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
  onClose,
  onServers,
}: {
  scope: Scope;
  onClose: () => void;
  onServers: (names: string[]) => void;
}) {
  const [busy, setBusy] = useState("");
  return (
    <ResourceDialog compact title="MCP servers" busy={busy} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ResourceList<ManagedMcp, McpList>
          busy={busy}
          setBusy={setBusy}
          noun="MCP server"
          editable
          description={"Project · " + scope.project}
          load={async () => {
            const data = await window.airo.request({ op: "listMcps", scope });
            onServers(data.items.map((s) => s.name));
            return data;
          }}
          canAdd={(data) =>
            data.connections.length ? "" : "Add a tenant connection first."
          }
          details={(s) => (
            <>
              {s.connection} · {s.status}
              <p>Tools · {s.tools.join(", ") || "All"}</p>
              <p>Resources · {s.resources.join(", ") || "All"}</p>
              {s.callers && (
                <p>
                  Available to ·{" "}
                  {[s.callers.agents && "Agents", s.callers.people && "People"]
                    .filter(Boolean)
                    .join(", ") || "No callers"}
                </p>
              )}
            </>
          )}
          fields={(data, item) => <McpFields data={data} item={item} />}
          warning={
            "Agents using this server in " +
            scope.project +
            " may lose access to its tools."
          }
          save={(edit, form) => {
            if (edit.kind === "delete")
              return window.airo.request({
                op: "deleteMcp",
                scope,
                server: edit.item,
              });
            const spec = {
              connection: String(form.get("connection")),
              tools: names(form, "tools"),
              resources: names(form, "resources"),
            };
            return edit.kind === "create"
              ? window.airo.request({
                  op: "createMcp",
                  scope,
                  name: String(form.get("name")).trim(),
                  spec,
                })
              : window.airo.request({
                  op: "updateMcp",
                  scope,
                  server: edit.item,
                  spec,
                });
          }}
        />
      </div>
    </ResourceDialog>
  );
}
