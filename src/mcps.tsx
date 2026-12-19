import { Field } from "./ui/dialog";
import { useState } from "react";
import type { McpList, ManagedMcp, McpTool, Scope } from "./api";
import { ResourceDialog } from "./resource-dialog";
import { Button } from "./ui/button";
import { ChevronDown, Search, ListChecks } from "lucide-react";
import { ResourceList, useWatchedList, type Edit } from "./resource-list";

const selectionRequired = "Select at least one tool or choose Allow all.";

function toolLabel(name: string) {
  const words = name.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function ToolPicker({
  tools,
  initial,
}: {
  tools: McpTool[];
  initial?: string[];
}) {
  // An empty API allowlist includes future tools. Selecting every row must
  // instead save the individual names, even if the two sets match today.
  const [all, setAll] = useState(initial?.length === 0);
  const [enabled, setEnabled] = useState(() => new Set(initial));
  const [custom, setCustom] = useState(() => new Set(initial));
  const [query, search] = useState("");
  const [expanded, expand] = useState<string>();
  const catalog = new Map(tools.map((t) => [t.name, t.description]));
  const names = [...new Set([...catalog.keys(), ...custom, ...enabled])];
  const filter = query.trim().toLowerCase();
  const matches = names.filter(
    (name) =>
      name.toLowerCase().includes(filter) ||
      toolLabel(name).toLowerCase().includes(filter) ||
      catalog.get(name)?.toLowerCase().includes(filter),
  );
  const checked = matches.filter((name) => enabled.has(name)).length;
  const every = matches.length > 0 && checked === matches.length;
  const canAdd =
    filter &&
    !/[\s,]/.test(query.trim()) &&
    !names.some((name) => name.toLowerCase() === filter);
  function toggle(items: string[], checked: boolean) {
    const next = new Set(enabled);
    for (const name of items) {
      if (checked) next.add(name);
      else next.delete(name);
    }
    setEnabled(next);
  }
  function addCustom() {
    const name = query.trim();
    setCustom(new Set(custom).add(name));
    toggle([name], true);
    search("");
  }
  return (
    <div className="tool-picker" role="group" aria-label="Tool access">
      <h2>Tool access</h2>
      <div
        className="tool-policy"
        role="radiogroup"
        aria-label="Tool access policy"
      >
        {[true, false].map((unrestricted) => (
          <label key={String(unrestricted)}>
            <input
              type="radio"
              name="policy"
              value={unrestricted ? "all" : "selected"}
              checked={all === unrestricted}
              onChange={() => setAll(unrestricted)}
            />
            {unrestricted ? "Allow all" : "Allow selected"}
          </label>
        ))}
      </div>
      {all ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border bg-(--side) p-6 text-center">
          <ListChecks size={26} className="mb-1 text-(--violet)" />
          <h3>
            {catalog.size > 1
              ? "All " + catalog.size + " listed tools allowed"
              : "All tools allowed"}
          </h3>
          <p className="text-(--muted)">
            New tools on this connection are allowed automatically.
          </p>
        </div>
      ) : (
        <>
          <p className="field-help">
            Only checked tools are allowed. New tools stay off.
          </p>
          {[...enabled].map((name) => (
            <input key={name} type="hidden" name="tools" value={name} />
          ))}
          <div className="tool-table">
            <div className="tool-search">
              <Search size={16} />
              <input
                type="search"
                aria-label="Search tools"
                placeholder="Search tools"
                value={query}
                ref={(input) =>
                  input?.setCustomValidity(
                    enabled.size ? "" : selectionRequired,
                  )
                }
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    search("");
                  }
                }}
              />
              {canAdd && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={addCustom}
                >
                  Add by name
                </Button>
              )}
            </div>
            <ul className="tool-rows" aria-label="Available tools" key={filter}>
              {matches.map((name) => {
                const open = expanded === name;
                return (
                  <li key={name}>
                    <div className="flex items-center">
                      <label title={name}>
                        <input
                          type="checkbox"
                          aria-label={name}
                          checked={enabled.has(name)}
                          onChange={(e) => toggle([name], e.target.checked)}
                        />
                        <span>{toolLabel(name)}</span>
                        {!catalog.has(name) && (
                          <small className="text-(--muted)">Custom</small>
                        )}
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={"Details for " + name}
                        aria-expanded={open}
                        onClick={() => expand(open ? undefined : name)}
                      >
                        <ChevronDown className={open ? "rotate-180" : ""} />
                      </Button>
                    </div>
                    {open && (
                      <div className="tool-description">
                        <code>{name}</code>
                        {catalog.get(name) && <p>{catalog.get(name)}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
              {!matches.length && (
                <li className="p-4 text-(--muted)">
                  {filter
                    ? "No matching tools."
                    : "No tools listed. Enter a tool name above to add it."}
                </li>
              )}
            </ul>
            <div className="tool-bulk">
              <label>
                <input
                  type="checkbox"
                  disabled={!matches.length}
                  checked={every}
                  ref={(el) => {
                    if (el) el.indeterminate = checked > 0 && !every;
                  }}
                  onChange={() => toggle(matches, !every)}
                />
                {every ? "Deselect" : "Select"}{" "}
                {filter ? "matches (" + matches.length + ")" : "all"}
              </label>
              <span aria-live="polite">
                {enabled.size} of {names.length} selected
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function McpFields({ data, item }: { data: McpList; item?: ManagedMcp }) {
  const [selected, select] = useState(
    item?.connection ?? data.connections[0]?.name ?? "",
  );
  const connection = data.connections.find((c) => c.name === selected);
  return (
    <div className="mcp-fields">
      <div className="mcp-details">
        <label>
          Server name
          <input
            required
            name="name"
            readOnly={!!item}
            defaultValue={item?.name}
            placeholder="github-issues"
          />
        </label>
        <label>
          Connection
          <select
            required
            name="connection"
            value={connection ? selected : ""}
            onChange={(e) => select(e.target.value)}
          >
            {!connection && <option value="">Choose a connection</option>}
            {data.connections.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        <Field
          label="Allowed resources"
          help="Separate names with commas. Leave blank for all resources. Limits can block agents or people if the connector doesn’t support them."
        >
          <input
            name="resources"
            defaultValue={item?.resources.join(", ")}
            placeholder="owner/repository"
          />
        </Field>
      </div>
      <ToolPicker
        key={selected}
        tools={connection?.tools ?? []}
        initial={item?.connection === selected ? item.tools : undefined}
      />
    </div>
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
  const [edit, setEdit] = useState<Edit<ManagedMcp>>();
  const title = edit
    ? {
        create: "New MCP server",
        edit: "Edit MCP server",
        delete: "Delete MCP server",
      }[edit.kind]
    : "MCP servers";
  const [busy, setBusy] = useState("");
  const list = useWatchedList({ op: "listMcps", scope }, (data) =>
    onServers(data.items.map((s) => s.name)),
  );
  return (
    <ResourceDialog
      compact
      title={title}
      scope={{ kind: "Project", name: scope.project }}
      busy={busy}
      onClose={onClose}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ResourceList<ManagedMcp, McpList>
          busy={busy}
          setBusy={setBusy}
          noun="MCP server"
          editable
          edit={edit}
          setEdit={setEdit}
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
                  : s.tools.join(", ") || "All current and future tools"}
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
            if (!tools.length && form.get("policy") !== "all")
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
