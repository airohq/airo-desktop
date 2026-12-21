import {
  Breadcrumb,
  ResourceActions,
  ResourceChevron,
} from "./ui/resource-page";
import { Field, FormActions } from "./ui/dialog";
import { useEffect, useEffectEvent, useState } from "react";
import type { McpList, ManagedMcp, McpTool, Scope } from "./api";
import { Button } from "./ui/button";
import {
  ArrowLeft,
  ChevronDown,
  Search,
  ListChecks,
  Plus,
  ExternalLink,
  Plug,
} from "lucide-react";
import { useWatchedList, type Edit } from "./resource-list";

const selectionRequired = "Select at least one tool or choose Allow all.";

function toolLabel(name: string) {
  const words = name.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ToolPicker({
  projectTools,
  tools,
  initial,
  onChange,
}: {
  projectTools?: string[];
  tools: McpTool[];
  initial?: string[];
  onChange?: () => void;
}) {
  // An empty API allowlist includes future tools. Selecting every row must
  // instead save the individual names, even if the two sets match today.
  const [all, setAll] = useState(initial?.length === 0);
  const [enabled, setEnabled] = useState(() => new Set(initial));
  const [custom, setCustom] = useState(() => new Set(initial));
  const [query, search] = useState("");
  const [expanded, expand] = useState<string>();
  const catalog = new Map(tools.map((t) => [t.name, t.description]));
  const agent = projectTools !== undefined;
  // Project MCPs can explicitly allow names missing from connection discovery.
  const allowed = new Set(projectTools?.length ? projectTools : catalog.keys());
  const available = (name: string) => !agent || allowed.has(name);
  const names = [
    ...new Set([...catalog.keys(), ...allowed, ...custom, ...enabled]),
  ];
  // Keep the connection's order within each group, even during search.
  if (agent) names.sort((a, b) => Number(available(b)) - Number(available(a)));
  const selected = names.filter(
    (name) => available(name) && (all || enabled.has(name)),
  ).length;
  const total = names.filter(available).length;
  const filter = query.trim().toLowerCase();
  const matches = names.filter(
    (name) =>
      name.toLowerCase().includes(filter) ||
      toolLabel(name).toLowerCase().includes(filter) ||
      catalog.get(name)?.toLowerCase().includes(filter),
  );
  const selectable = matches.filter(available);
  const checked = selectable.filter((name) => enabled.has(name)).length;
  const every = selectable.length > 0 && checked === selectable.length;
  const canAdd =
    !agent &&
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
    onChange?.();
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
      {all && !agent ? (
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
            {all
              ? "This agent gets all current and future tools allowed by the project MCP."
              : agent
                ? "Only checked tools are requested. Some harnesses may expose all project MCP tools."
                : "Only checked tools are allowed. New tools stay off."}
          </p>
          {!all && agent && [...enabled].some((name) => !available(name)) && (
            <p className="field-help" role="status">
              Unavailable selections stay saved and can take effect again if
              access returns. Choose Forget to remove a saved selection.
            </p>
          )}
          {!all &&
            [...enabled].map((name) => (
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
                    all || enabled.size ? "" : selectionRequired,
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
                const blocked = !available(name);
                const reason = blocked
                  ? projectTools?.length
                    ? "Disabled by MCP"
                    : "Not listed"
                  : undefined;
                return (
                  <li key={name}>
                    <div className="flex items-center">
                      <label title={name} data-blocked={blocked}>
                        <input
                          type="checkbox"
                          aria-label={name}
                          disabled={all || blocked}
                          aria-description={reason}
                          checked={all ? !blocked : enabled.has(name)}
                          onChange={(e) => toggle([name], e.target.checked)}
                        />
                        <span>{toolLabel(name)}</span>
                        {(blocked || (!agent && !catalog.has(name))) && (
                          <small className="text-(--muted)">
                            {reason ?? "Custom"}
                          </small>
                        )}
                      </label>
                      {!all && blocked && enabled.has(name) && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          aria-label={"Forget " + name}
                          onClick={() => toggle([name], false)}
                        >
                          Forget
                        </Button>
                      )}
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
                    : agent
                      ? "No tools listed for this MCP."
                      : "No tools listed. Enter a tool name above to add it."}
                </li>
              )}
            </ul>
            <div className="tool-bulk">
              {all ? (
                <span className="px-3 py-2">Project MCP</span>
              ) : (
                <label>
                  <input
                    type="checkbox"
                    disabled={!selectable.length}
                    checked={every}
                    ref={(el) => {
                      if (el) el.indeterminate = checked > 0 && !every;
                    }}
                    onChange={() => toggle(selectable, !every)}
                  />
                  {every ? "Deselect" : "Select"}{" "}
                  {filter ? "matches (" + selectable.length + ")" : "all"}
                </label>
              )}
              <span aria-live="polite">
                {selected} of {all ? names.length : total}{" "}
                {all ? "allowed" : "selected"}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function McpFields({
  data,
  item,
  onChange,
}: {
  data: McpList;
  item?: ManagedMcp;
  onChange: () => void;
}) {
  const [selected, select] = useState(
    item?.connection ?? data.connections[0]?.name ?? "",
  );
  const connection = data.connections.find((c) => c.name === selected);
  return (
    <div className="mcp-fields">
      <div className="mcp-details">
        <label>
          MCP name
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
        onChange={onChange}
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

function focusTitle(title: HTMLHeadingElement | null) {
  title?.focus({ preventScroll: true });
}

function audience({ callers }: ManagedMcp) {
  if (!callers) return null;
  return (
    [callers.agents && "Agents", callers.people && "People"]
      .filter(Boolean)
      .join(", ") || "No callers"
  );
}

function Status({ item }: { item: ManagedMcp }) {
  return (
    <span className="mcp-status" data-status={item.status}>
      {item.status}
    </span>
  );
}

function McpDetails({
  item,
  data,
  scope,
}: {
  item: ManagedMcp;
  data: McpList;
  scope: Scope;
}) {
  const catalog = new Map(
    data.connections
      .find((c) => c.name === item.connection)
      ?.tools.map((t) => [t.name, t.description]),
  );
  const tools = item.tools.length ? item.tools : [...catalog.keys()];
  return (
    <div className="mcp-details-page">
      <dl>
        <div>
          <dt>Connection</dt>
          <dd>
            <button
              type="button"
              className="resource-link"
              title="Open in the tenant settings window"
              aria-description="Opens in the tenant settings window"
              onClick={() =>
                window.airo.settings({
                  scope: { account: scope.account, tenant: scope.tenant },
                  connection: item.connection,
                })
              }
            >
              <span>{item.connection}</span>
              <ExternalLink size={14} aria-hidden="true" />
            </button>
          </dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <Status item={item} />
          </dd>
        </div>
        <div>
          <dt>Available to</dt>
          <dd>{audience(item) ?? "Unknown"}</dd>
        </div>
      </dl>
      <h2>Resources</h2>
      {item.resources.length ? (
        <ul className="flex flex-wrap gap-2">
          {item.resources.map((name) => (
            <li className="rounded-md border bg-(--side) px-2 py-1" key={name}>
              {name}
            </li>
          ))}
        </ul>
      ) : (
        <p>All resources</p>
      )}
      <h2>
        Enabled tools <span className="agent-count">{tools.length}</span>
      </h2>
      {tools.length ? (
        <ul className="mcp-catalog">
          {tools.map((name) => (
            <li key={name}>
              <details>
                <summary>
                  <ChevronDown size={15} />
                  <span>{toolLabel(name)}</span>
                  <code>{name}</code>
                </summary>
                <p>{catalog.get(name) || "No description available."}</p>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3">No tools reported yet.</p>
      )}
    </div>
  );
}

function McpRow({ item, open }: { item: ManagedMcp; open: () => void }) {
  return (
    <tr>
      <td>
        <div className="mcp-identity">
          <span className="mcp-icon">
            <Plug size={18} />
          </span>
          <div>
            <button className="mcp-link" onClick={open}>
              {item.name}
            </button>
            <small>{item.connection}</small>
          </div>
        </div>
      </td>
      <td>
        <Status item={item} />
        <small>{audience(item)}</small>
      </td>
      <td>
        <span title={item.tools.join(", ")}>
          {item.tools.length
            ? item.tools.length + (item.tools.length === 1 ? " tool" : " tools")
            : "All tools"}
        </span>
        <small title={item.resources.join(", ")}>
          {item.resources.length
            ? item.resources.length +
              (item.resources.length === 1 ? " resource" : " resources")
            : "All resources"}
        </small>
      </td>
      <ResourceChevron />
    </tr>
  );
}

export function McpPage({
  initialName,
  sourceAgent,
  scope,
  onBack,
  canLeave,
  onServers,
  run,
  setDirty,
}: {
  initialName?: string;
  sourceAgent?: string;
  scope: Scope;
  onBack: () => void;
  canLeave: () => boolean;
  onServers: (servers: string[]) => void;
  run: (label: string, task: () => Promise<void>) => Promise<void>;
  setDirty: (dirty: boolean) => void;
}) {
  const [edit, setEdit] = useState<Edit<ManagedMcp>>();
  const [selection, select] = useState<
    { name: string; uid?: string } | undefined
  >(initialName ? { name: initialName } : undefined);
  const [filter, search] = useState("");
  const { data, watchError } = useWatchedList(
    { op: "listMcps", scope },
    (data) => onServers(data.items.map((s) => s.name)),
  );
  const fromAgent = selection && !selection.uid && sourceAgent;
  const selected = data?.items.find((i) =>
    selection?.uid ? i.uid === selection.uid : i.name === selection?.name,
  );
  const query = filter.trim().toLowerCase();
  const items = data?.items.filter((s) =>
    [s.name, s.connection].some((v) => v.toLowerCase().includes(query)),
  );
  function navigate(next?: Edit<ManagedMcp>) {
    setEdit(next);
    setDirty(false);
  }
  function list() {
    if (!canLeave()) return;
    select(undefined);
    navigate();
  }
  function back() {
    if (edit) {
      if (canLeave()) navigate();
    } else if (selection && !fromAgent) list();
    else onBack();
  }
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      document.querySelector(
        "dialog[open], main[inert], :popover-open, [role=menu]",
      )
    )
      return;
    if (
      event.target instanceof HTMLInputElement &&
      event.target.type === "search"
    )
      return;
    back();
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => escape(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  async function save(change: Edit<ManagedMcp>, form: FormData) {
    if (change.kind === "delete") {
      await window.airo.request({
        op: "deleteMcp",
        scope,
        server: change.item,
      });
      select(undefined);
    } else {
      const tools = form.getAll("tools").map(String);
      if (!tools.length && form.get("policy") !== "all")
        throw Error(selectionRequired);
      const spec = {
        connection: String(form.get("connection")),
        tools,
        resources: names(form, "resources"),
      };
      if (change.kind === "create") {
        await window.airo.request({
          op: "createMcp",
          scope,
          name: String(form.get("name")).trim(),
          spec,
        });
        search("");
      } else
        await window.airo.request({
          op: "updateMcp",
          scope,
          server: change.item,
          spec,
        });
    }
    navigate();
  }
  const title = edit
    ? { create: "New MCP", edit: "Edit MCP", delete: "Delete MCP" }[edit.kind]
    : (selection?.name ?? "MCP");
  const nested = !!edit || !!selection;
  const parents = [{ label: "MCP", open: list }];
  if (edit && selection) parents.push({ label: selection.name, open: back });
  return (
    <section aria-label="MCP" className="mcp-page">
      <header className="page-toolbar">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={
            edit && selection
              ? "Back to " + selection.name
              : fromAgent
                ? "Back to " + fromAgent
                : nested
                  ? "Back to MCP"
                  : "Back to workspace"
          }
          onClick={back}
        >
          <ArrowLeft />
        </Button>
        {nested && (
          <Breadcrumb
            parents={parents}
            current={
              edit && selection
                ? edit.kind === "edit"
                  ? "Edit"
                  : "Delete"
                : title
            }
          />
        )}
        <div className="page-actions">
          {!edit && selected && (
            <ResourceActions
              name={selected.name}
              edit={() => navigate({ kind: "edit", item: selected })}
              remove={() => navigate({ kind: "delete", item: selected })}
            />
          )}
          {!nested && (
            <Button
              disabled={!data?.connections.length}
              size="sm"
              onClick={() => navigate({ kind: "create" })}
            >
              <Plus /> Add
            </Button>
          )}
          {edit && data && (
            <FormActions
              form="mcp-form"
              action={
                edit.kind === "create"
                  ? "Create"
                  : edit.kind === "edit"
                    ? "Save"
                    : "Delete"
              }
              cancel={() => navigate()}
            />
          )}
        </div>
      </header>
      <div className="mcp-body" key={edit?.kind ?? selection?.uid ?? "list"}>
        <div className="mcp-content">
          <h1 tabIndex={-1} ref={focusTitle}>
            {title}
          </h1>
          {watchError && <p role="status">{watchError}</p>}
          {!data && !watchError && <p role="status">Loading…</p>}
          {edit && data ? (
            <form
              id="mcp-form"
              onChange={(event) => {
                if (
                  event.target instanceof HTMLSelectElement ||
                  (event.target instanceof HTMLInputElement &&
                    event.target.name)
                )
                  setDirty(true);
              }}
              onSubmit={(event) => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                void run(
                  edit.kind === "delete" ? "Deleting MCP…" : "Saving MCP…",
                  () => save(edit, fields),
                );
              }}
            >
              <fieldset>
                {edit.kind === "delete" ? (
                  <div className="mcp-confirm">
                    <h2>Delete {edit.item.name}?</h2>
                    <p>
                      Agents and people in {scope.project} may lose access to
                      its tools.
                    </p>
                  </div>
                ) : (
                  <McpFields
                    onChange={() => setDirty(true)}
                    data={data}
                    item={edit.kind === "edit" ? edit.item : undefined}
                  />
                )}
              </fieldset>
            </form>
          ) : selection ? (
            selected && data ? (
              <McpDetails item={selected} data={data} scope={scope} />
            ) : (
              data && (
                <p role="status">
                  This MCP is no longer available in this project.
                </p>
              )
            )
          ) : (
            data && (
              <>
                {!data.connections.length && (
                  <p className="hint">
                    Add a connection in Tenant settings to get started.
                  </p>
                )}
                {data.items.length > 0 && (
                  <label className="search">
                    <Search size={16} />
                    <input
                      aria-label="Search MCP"
                      type="search"
                      placeholder="Search by name or connection"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                )}
                {items?.length ? (
                  <div className="mcp-list">
                    <table>
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Status</th>
                          <th>Access</th>
                          <th aria-hidden="true" />
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => (
                          <McpRow
                            key={item.uid}
                            item={item}
                            open={() =>
                              select({ uid: item.uid, name: item.name })
                            }
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="mcp-empty">
                    <Plug size={28} />
                    <h2>{query ? "No matches" : "No MCPs yet"}</h2>
                    <p>
                      {query
                        ? "Try a different name or connection."
                        : "Add an MCP to share tools in this project."}
                    </p>
                  </div>
                )}
              </>
            )
          )}
        </div>
      </div>
    </section>
  );
}
