import { useState } from "react";
import type { McpList, ManagedMcp, McpTool, Scope } from "./api";
import { ResourceDialog } from "./resource-dialog";
import { Button } from "./ui/button";
import { Search } from "lucide-react";
import { ResourceList, useWatchedList } from "./resource-list";

const selectionRequired =
  "Enable at least one tool or allow all current and future tools.";

function ToolPicker({
  tools,
  initial,
}: {
  tools: McpTool[];
  initial?: string[];
}) {
  // The MCP API treats an empty allowlist as unrestricted, including future tools.
  const [all, setAll] = useState(initial?.length === 0);
  const [enabled, setEnabled] = useState(() => new Set(initial));
  const [custom, setCustom] = useState(() => new Set(initial));
  const [query, search] = useState("");
  const catalog = new Map(tools.map((t) => [t.name, t.description]));
  const names = [...new Set([...catalog.keys(), ...custom, ...enabled])];
  const filter = query.trim().toLowerCase();
  const matches = names.filter(
    (name) =>
      name.toLowerCase().includes(filter) ||
      catalog.get(name)?.toLowerCase().includes(filter),
  );
  function toggle(name: string, checked: boolean) {
    const next = new Set(all ? names : enabled);
    if (checked) next.add(name);
    else next.delete(name);
    setAll(false);
    setEnabled(next);
  }
  function addCustom() {
    const name = query.trim();
    setCustom(new Set(custom).add(name));
    toggle(name, true);
    search("");
  }
  return (
    <div role="group" aria-label="Allowed tools" className="tool-picker">
      <div className="flex items-center justify-between">
        <strong>Allowed tools</strong>
        <span className="text-(--muted)" aria-live="polite">
          {all
            ? "All enabled"
            : enabled.size + " of " + names.length + " enabled"}
        </span>
      </div>
      {all ? (
        <input type="hidden" name="allTools" value="yes" />
      ) : (
        [...enabled].map((name) => (
          <input key={name} type="hidden" name="tools" value={name} />
        ))
      )}
      <div className="overflow-hidden rounded-xl border">
        <label className="tool-option bg-(--side)">
          <span>Allow all current and future tools</span>
          <input
            type="checkbox"
            role="switch"
            checked={all}
            onChange={(e) => {
              setAll(e.target.checked);
              setEnabled(new Set());
            }}
          />
        </label>
        <div className="tool-search">
          <Search size={15} />
          <input
            type="search"
            ref={(input) =>
              input?.setCustomValidity(
                all || enabled.size ? "" : selectionRequired,
              )
            }
            aria-label="Search tools"
            placeholder="Search tools or enter a tool name"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
              if (e.key === "Escape" && query) {
                e.preventDefault();
                search("");
              }
            }}
          />
          {!all &&
            filter &&
            !/[\s,]/.test(query.trim()) &&
            !names.some((name) => name.toLowerCase() === filter) && (
              <Button
                type="button"
                className="shrink-0"
                size="xs"
                variant="outline"
                onClick={addCustom}
              >
                Add by name
              </Button>
            )}
        </div>
        <div className="max-h-48 overflow-y-auto overscroll-contain">
          {matches.map((name) => (
            <label key={name} className="tool-option">
              <span>
                {name}
                {catalog.get(name) ? (
                  <small title={catalog.get(name)}>{catalog.get(name)}</small>
                ) : !catalog.has(name) ? (
                  <small>Not listed by this connection</small>
                ) : null}
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-label={name}
                checked={all || enabled.has(name)}
                onChange={(e) => toggle(name, e.target.checked)}
              />
            </label>
          ))}
          {!matches.length && (
            <div className="p-3 text-(--muted)">
              {filter
                ? "No matching tools."
                : "This connection hasn’t listed any tools. Enter a tool name above to add it."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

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
      <ToolPicker
        key={selected}
        tools={connection?.tools ?? []}
        initial={item?.connection === selected ? item.tools : undefined}
      />
      <label>
        Allowed resources
        <input
          name="resources"
          defaultValue={item?.resources.join(", ")}
          placeholder="owner/repository"
        />
      </label>
      <p className="text-(--muted)">
        Separate resource names with commas. Leave blank for all resources.
        Resource limits can disable callers that don’t support them.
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
  const list = useWatchedList({ op: "listMcps", scope }, (data) =>
    onServers(data.items.map((s) => s.name)),
  );
  return (
    <ResourceDialog compact title="MCP servers" busy={busy} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ResourceList<ManagedMcp, McpList>
          busy={busy}
          setBusy={setBusy}
          noun="MCP server"
          editable
          description={"Project · " + scope.project}
          {...list}
          canAdd={(data) =>
            data.connections.length ? "" : "Add a tenant connection first."
          }
          details={(s) => (
            <>
              {s.connection} · {s.status}
              <p>
                Tools ·{" "}
                {s.tools.length > 2
                  ? s.tools.length + " enabled"
                  : s.tools.join(", ") || "All"}
              </p>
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
          fields={(data, item) => (
            <McpFields data={list.data ?? data} item={item} />
          )}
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
            const tools = form.getAll("tools").map(String);
            if (!tools.length && !form.has("allTools"))
              throw Error(selectionRequired);
            const spec = {
              connection: String(form.get("connection")),
              tools,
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
