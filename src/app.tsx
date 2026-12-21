import { TenantSettings } from "./tenant-settings";
import { DialogHeader, FormActions } from "./ui/dialog";
import { McpPage, ToolPicker } from "./mcps";
import { MarkdownText } from "./markdown-text";
import { HarnessFields } from "./harness-fields";
import {
  dependencies,
  manifestYaml,
  validAgentName,
  type AgentManifest,
} from "./manifest";
import { Updates } from "./updates";
import { usePanelOpen } from "./use-panel-open";
import { TriggerFields } from "./trigger-fields";
import { SessionList } from "./session-list";
import {
  additions,
  type ItemKind,
  AgentDetails,
  AgentSettings,
  type SettingsUpdate,
} from "./agent-settings";
import { InteractiveBot, moods } from "./interactive-bot";
import { ProfileMenu, ProjectMenu, UserInitials } from "./navigation";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUp,
  Eye,
  ChevronRight,
  MessageCircle,
  Sparkles,
  Square,
  History,
  LoaderCircle,
  Plus,
  Search,
  Plug,
  X,
} from "lucide-react";
import { Button } from "./ui/button";
import type {
  Agent,
  Choice,
  Message,
  McpList,
  Session,
  TriggerConnection,
  Workspace,
} from "./api";
import "./style.css";

const { request } = window.airo;
const clean = (e: unknown) =>
  String(e).replace(
    /^Error: Error invoking remote method 'request': Error: /,
    "",
  );
function Avatar({
  mood = "calm",
}: {
  mood?: "calm" | "sleepy" | "active" | "focused";
}) {
  return (
    <img
      className="avatar"
      draggable={false}
      src={"./agents/" + mood + ".svg"}
      alt=""
    />
  );
}

function App() {
  // undefined while restoring, null when the user needs the account picker.
  const [workspace, enter] = useState<Workspace | null>();
  useEffect(() => {
    // Read the active kubeconfig context without selecting or switching accounts.
    void request({ op: "load" }).then(
      (data) => enter(data.account.current ? data : null),
      () => enter(null),
    );
  }, []);
  if (workspace === undefined)
    return (
      <main className="landing">
        <header />
        <section className="restoring">
          <LoaderCircle
            className="motion-safe:animate-spin"
            role="status"
            aria-label="Opening workspace"
          />
          <Button variant="ghost" onClick={() => window.airo.stop()}>
            Stop waiting
          </Button>
        </section>
      </main>
    );
  if (workspace === null) return <Accounts enter={enter} />;
  return <WorkspaceView initial={workspace} leave={() => enter(null)} />;
}

function Accounts({ enter }: { enter: (w: Workspace) => void }) {
  const [accounts, setAccounts] = useState<Choice>();
  const [opening, setOpening] = useState("");
  const [error, warn] = useState("");
  const [mood, cycle] = useState(0);
  async function list() {
    warn("");
    setAccounts(undefined);
    try {
      setAccounts(await request({ op: "accounts" }));
    } catch (e) {
      warn(clean(e));
    }
  }
  useEffect(() => {
    void list();
  }, []);
  async function open(account: string) {
    setOpening(account);
    warn("");
    try {
      const data = await request({ op: "load", account });
      if (data.account.current !== account)
        throw Error(
          data.warning || "The selected account is no longer available.",
        );
      enter(data);
    } catch (e) {
      warn(clean(e));
      setOpening("");
    }
  }
  return (
    <main className="landing">
      <header />
      <section>
        <InteractiveBot
          mood={mood}
          cycle={() => cycle((i) => (i + 1) % moods.length)}
        />
        <h1>Choose an account</h1>
        <Updates blocked={!!opening} />
        {accounts?.names.length ? (
          <div className="accounts">
            {accounts.names.map((account) => (
              <button
                key={account}
                aria-current={accounts.current === account}
                aria-label={account}
                disabled={!!opening}
                onClick={() => open(account)}
              >
                <UserInitials account={account} />
                <span>{account}</span>
                {opening === account ? (
                  <LoaderCircle className="animate-spin" size={17} />
                ) : (
                  <ChevronRight size={17} />
                )}
              </button>
            ))}
          </div>
        ) : accounts ? (
          <p>
            Run <code>airo login</code> in Terminal to connect your first
            account.
          </p>
        ) : (
          !error && <p role="status">Loading accounts…</p>
        )}
        {opening && (
          <Button
            className="stop-opening"
            variant="ghost"
            onClick={() => window.airo.stop()}
          >
            Stop waiting
          </Button>
        )}
        {error && <p role="alert">{error}</p>}
        {(error || accounts?.names.length === 0) && (
          <Button variant="outline" onClick={list}>
            Reload accounts
          </Button>
        )}
      </section>
    </main>
  );
}

function observeListFades(list: HTMLDivElement) {
  function updateFades() {
    const remaining = list.scrollHeight - list.clientHeight - list.scrollTop;
    // Cover a full agent row even when only a few pixels are offscreen.
    const fade = (distance: number) => (distance > 0.5 ? "56px" : "0px");
    list.style.setProperty("--fade-top", fade(list.scrollTop));
    list.style.setProperty("--fade-bottom", fade(remaining));
  }
  const observer = new ResizeObserver(updateFades);
  observer.observe(list);
  observer.observe(list.firstElementChild!);
  list.addEventListener("scroll", updateFades);
  return () => {
    observer.disconnect();
    list.removeEventListener("scroll", updateFades);
  };
}

function ImportPreview({
  manifest,
  available,
}: {
  manifest: AgentManifest;
  available: string[];
}) {
  const { servers, ...refs } = dependencies(manifest);
  const missing = servers.filter((name) => !available.includes(name));
  return (
    <div className="grid gap-3 text-[13px]">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {Object.entries(refs).map(
          ([label, value]) =>
            value && (
              <React.Fragment key={label}>
                <dt className="hint">{label}</dt>
                <dd className="break-all">{value}</dd>
              </React.Fragment>
            ),
        )}
      </dl>
      {missing.length > 0 && (
        <p className="break-all font-medium">
          MCP servers not listed in this project — {missing.join(", ")}
        </p>
      )}
      <details>
        <summary className="cursor-pointer font-medium">
          Review full configuration
        </summary>
        <textarea
          readOnly
          aria-label="Agent configuration"
          className="mt-2 font-mono text-xs"
          value={manifestYaml(manifest.spec)}
        />
      </details>
      <p className="hint">
        Only import trusted files. Tools may access project data. Referenced
        resources must exist here. Triggers and conversations stay in the source
        project.
      </p>
    </div>
  );
}

function WorkspaceView({
  initial,
  leave,
}: {
  initial: Workspace;
  leave: () => void;
}) {
  const [w, setW] = useState<Workspace>(initial);
  const [agent, select] = useState("");
  const [mood, setMood] = useState(0);
  const bot = {
    mood,
    cycle: () => setMood((index) => (index + 1) % moods.length),
  };
  const [mcpOpen, showMcp] = useState<{ name?: string; key: number }>();
  const sourceLink = useRef<HTMLElement | null>(null);
  function openMcp(name?: string) {
    if (busy || !canLeaveMcp()) return;
    if (!mcpOpen)
      sourceLink.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    warn("");
    setMcpDirty(false);
    showMcp({ name, key: (mcpOpen?.key ?? 0) + 1 });
  }
  const [mcpDirty, setMcpDirty] = useState(false);
  function canLeaveMcp() {
    return !mcpDirty || confirm("Discard unsaved MCP changes?");
  }
  function closeMcp() {
    showMcp(undefined);
    setMcpDirty(false);
    warn("");
  }
  const [query, search] = useState("");
  const [harness, setHarness] = useState<string>();
  const [model, setModel] = useState<string>();
  const [prompt, edit] = useState("");
  const [draft, compose] = useState("");
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (!draft) setPreview(false);
  }, [draft]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [id, resume] = useState("");
  const [messages, show] = useState<Message[]>([]);
  const [busy, working] = useState<string | SettingsUpdate>("");
  const replying = busy === "chat";
  const [stream, setStream] = useState({ text: "", activity: "", thought: "" });
  const followReply = useRef(true);
  const pending = typeof busy === "object" ? busy : undefined;
  const [failedUpdate, setFailedUpdate] = useState<SettingsUpdate>();
  const [error, warn] = useState(initial.warning);
  const [managing, manage] = useState(false);
  const [details, toggle] = usePanelOpen("agentDetails");
  const [historyOpen, setHistoryOpen] = usePanelOpen("sessions");
  const historyButton = useRef<HTMLButtonElement>(null);
  const [compact, setCompact] = useState(() => window.innerWidth < 1360);
  useEffect(() => {
    const query = window.matchMedia("(width < 1360px)");
    const resize = () => setCompact(query.matches);
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);
  const showDetails = details && !(compact && historyOpen);
  function closeHistory() {
    setHistoryOpen(false);
    historyButton.current?.focus();
  }
  const [editingServer, setEditingServer] =
    useState<Agent["servers"][number]>();
  const [serverName, chooseServer] = useState("");
  const [catalog, setCatalog] = useState<McpList>();
  const [form, setForm] = useState<"agent" | "project" | "import" | ItemKind>();
  const [manifest, setManifest] = useState<AgentManifest>();
  const [importName, setImportName] = useState("");
  const importError = !validAgentName(importName)
    ? "Enter a valid Kubernetes resource name."
    : w.agents.some((a) => a.name === importName)
      ? "This name is taken. Choose a new name to keep both agents."
      : "";

  const [connections, setConnections] = useState<TriggerConnection[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [finding, find] = useState(false);
  const [pull, setPull] = useState(0);
  const wheel = useRef({ distance: 0, last: 0, timeout: 0, armed: false });
  const finder = useRef<HTMLInputElement>(null);
  const writer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        find(true);
        finder.current?.focus();
        finder.current?.select();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (finding) finder.current?.focus();
  }, [finding]);
  const bottom = useRef<HTMLDivElement>(null);
  const selected = w?.agents.find((a) => a.name === agent);
  const promptChanged = prompt !== (selected?.prompt ?? "");
  const modelChanged = model !== undefined && model !== selected?.model;
  const harnessChanged = harness !== undefined && harness !== selected?.harness;
  const dirty = promptChanged || modelChanged || harnessChanged;
  const scope = {
    account: w?.account.current ?? "",
    tenant: w?.tenant.current ?? "",
    project: w?.project.current ?? "",
  };
  const target = { scope, agent };
  function discard() {
    return (
      !(dirty || draft || mcpDirty) ||
      confirm("Discard unsaved edits and drafts?")
    );
  }
  const reviewAgent = React.useEffectEvent(
    (parsed: AgentManifest | null, error?: string) => {
      if (document.querySelector("dialog[open]")) return;
      if (!parsed) return warn(error || "Unable to read agent.");
      if (!discard()) return;
      warn("");
      setManifest(parsed);
      setImportName(parsed.metadata.name);
      setForm("import");
    },
  );
  useEffect(() => {
    if (scope.project && !busy && !form)
      return window.airo.onImport(reviewAgent);
  }, [scope.project, busy, form]);
  function cancelTurn(sessionId: string, taskId: string) {
    void run("Stopping turn", async () => {
      await request({ op: "cancelTask", ...target, taskId });
      setSessions(await request({ op: "sessions", ...target }));
      if (sessionId === id)
        show(await request({ op: "history", ...target, id }));
    });
  }
  function openSession(next: string) {
    if (next && next === id) return;
    if (draft && !confirm("Discard message draft?")) return;
    if (!next) {
      reset();
      writer.current?.focus();
      return;
    }
    void run("Opening session", async () => {
      show(await request({ op: "history", ...target, id: next }));
      resume(next);
      compose("");
    });
  }
  function reset() {
    resume("");
    show([]);
    compose("");
  }
  async function run(label: string | SettingsUpdate, fn: () => Promise<void>) {
    if (busy) return;
    working(label);
    setFailedUpdate(undefined);
    warn("");
    try {
      await fn();
    } catch (e) {
      if (typeof label !== "string") setFailedUpdate(label);
      warn(clean(e));
    } finally {
      working("");
    }
  }
  async function load(name = "", keepChat = false) {
    const data = await request({ op: "load" });
    if (data.account.current !== initial.account.current) {
      leave();
      return;
    }
    setW(data);
    const next = data.agents.find((a) => a.name === name);
    const unchanged = Object.entries(scope).every(
      ([k, v]) => data[k as keyof typeof scope].current === v,
    );
    const active = unchanged ? next : undefined;
    select(active?.name ?? "");
    setModel(undefined);
    setHarness(undefined);
    edit(active?.prompt ?? "");
    if (!keepChat || !active) {
      manage(false);
      reset();
      setSessions([]);
    }
    if (!unchanged || !keepChat) closeMcp();
    if (!unchanged) {
      search("");
      find(false);
      setMood(0);
    }
    if (active && !keepChat)
      setSessions(
        await request({
          op: "sessions",
          scope: {
            account: data.account.current,
            tenant: data.tenant.current,
            project: data.project.current,
          },
          agent: active.name,
        }),
      );
    if (data.warning) warn(data.warning);
  }

  useEffect(() => {
    bottom.current?.scrollIntoView();
  }, [messages]);
  useEffect(() => {
    if (!mcpOpen && sourceLink.current) {
      sourceLink.current.focus({ preventScroll: true });
      sourceLink.current = null;
    }
  }, [mcpOpen]);
  useEffect(() => {
    if (replying && followReply.current) bottom.current?.scrollIntoView();
  }, [replying, stream]);
  useEffect(() => {
    if (form) dialog.current?.showModal();
  }, [form]);
  useEffect(() => {
    if (!w || busy || form || !scope.project) return;
    let stale = false;
    async function sync() {
      if (document.hidden) return;
      try {
        apply(await request({ op: "agents", scope }));
      } catch {
        /* Keep the last snapshot on connection loss. */
      }
    }
    function apply(agents: Agent[]) {
      if (stale) return;
      const current = agents.find((a) => a.name === agent);
      if (agent && !current) {
        if (dirty || draft) return;
        manage(false);
        select("");
        reset();
        edit("");
        setSessions([]);
      } else if (current && !promptChanged) edit(current.prompt ?? "");
      setW((prev) => (prev ? { ...prev, agents } : prev));
    }
    const unsubscribe = window.airo.watch({ op: "agents", scope }, apply);
    window.addEventListener("focus", sync);
    return () => {
      stale = true;
      unsubscribe();
      window.removeEventListener("focus", sync);
    };
  }, [
    w?.project.current,
    w?.account.current,
    w?.tenant.current,
    agent,
    busy,
    form,
    dirty,
    promptChanged,
    !!draft,
  ]);

  useEffect(() => {
    if (form !== "mcp" || !scope.project) return;
    return window.airo.watch(
      { op: "listMcps", scope },
      (data) => {
        setCatalog(data);
        setW((prev) => ({
          ...prev,
          servers: data.items.map((item) => item.name),
        }));
      },
      warn,
    );
  }, [form, scope.account, scope.tenant, scope.project]);

  function pullToRefresh(e: React.WheelEvent<HTMLDivElement>) {
    if (mcpOpen) return;
    const gesture = wheel.current;
    const now = performance.now();
    const atTop = e.currentTarget.scrollTop <= 0 && e.deltaY < 0;
    // A scroll that started further down the list can have a long momentum tail.
    if (!gesture.last || now - gesture.last > 200) {
      gesture.armed = atTop;
      gesture.distance = 0;
    }
    if (!atTop || e.ctrlKey) gesture.armed = false;
    gesture.last = now;
    clearTimeout(gesture.timeout);
    gesture.timeout = window.setTimeout(() => setPull(0), 200);
    if (!gesture.armed) {
      setPull(0);
      return;
    }
    gesture.distance += Math.min(-e.deltaY, 55);
    if (gesture.distance < 140) {
      setPull(gesture.distance / 140);
      return;
    }
    gesture.armed = false;
    setPull(0);
    if (discard()) {
      void run("Refreshing", () => load(agent, true));
    }
  }
  function choose(name: string) {
    if (mcpOpen && name === agent) {
      if (canLeaveMcp()) closeMcp();
      return;
    }
    if (!discard()) return;
    closeMcp();
    reset();
    manage(false);
    setModel(undefined);
    setHarness(undefined);
    select(name);
    edit(w?.agents.find((a) => a.name === name)?.prompt ?? "");
    setSessions([]);
    void run("Loading sessions", async () =>
      setSessions(await request({ op: "sessions", scope, agent: name })),
    );
  }
  function send() {
    if (busy || !draft.trim()) return;
    writer.current?.focus();
    void run("chat", async () => {
      followReply.current = true;
      setStream({ text: "", activity: "Thinking…", thought: "" });
      const text = draft;
      function restoreDraft() {
        show(messages);
        compose((current) => (current ? text + "\n" + current : text));
      }
      show([...messages, { from: "you", text }]);
      compose("");
      const unsubscribe = window.airo.onChat((event) => {
        setStream((prev) =>
          "delta" in event
            ? { ...prev, text: prev.text + event.delta, activity: "Writing…" }
            : "thought" in event
              ? { ...prev, thought: event.thought, activity: "Thinking…" }
              : { ...prev, activity: event.activity },
        );
      });
      let reply;
      try {
        reply = await request({ op: "chat", ...target, text, id });
      } catch (e) {
        restoreDraft();
        throw e;
      } finally {
        unsubscribe();
      }
      const latest = await request({ op: "sessions", ...target }).catch(
        () => sessions,
      );
      setSessions(latest);
      const next = reply.id || "";
      resume(next);
      if (reply.error) {
        if (next)
          show(
            await request({ op: "history", ...target, id: next }).catch(() => [
              ...messages,
              { from: "you", text },
              { from: "agent", text: reply.error },
            ]),
          );
        else {
          restoreDraft();
        }
        warn(reply.error);
      } else {
        show([
          ...messages,
          { from: "you", text },
          { from: "agent", text: reply.output, thought: reply.thought },
        ]);
        if (!next) warn("Choose the session from history before continuing.");
      }
    });
  }
  async function refreshAgents() {
    const agents = await request({ op: "agents", scope });
    setW((prev) => prev && { ...prev, agents });
  }
  function removeItem(kind: ItemKind, value: string) {
    if (
      kind === "trigger" &&
      !confirm(
        'Delete trigger "' +
          value +
          '"? It will stop sending events to ' +
          agent +
          ".",
      )
    )
      return;
    void run({ kind, value }, async () => {
      if (kind === "trigger")
        await request({ op: "deleteTrigger", ...target, name: value });
      else await request({ op: "tool", ...target, kind, value, add: false });
      await refreshAgents();
    });
  }
  // The kubeconfig selection has already changed. Never return to the old
  // workspace if the subsequent read is cancelled.
  async function loadSwitchedWorkspace() {
    try {
      await load();
    } catch {
      leave();
    }
  }
  function addItem(kind: ItemKind, server?: Agent["servers"][number]) {
    if (kind === "mcp") {
      setEditingServer(server);
      chooseServer(server?.name ?? "");
      setCatalog(undefined);
    }
    warn("");
    if (kind !== "trigger") {
      setForm(kind);
      return;
    }
    void run("Loading connections", async () => {
      const options = await request({ op: "connections", scope });
      if (!options.length)
        throw Error(
          "No connections available. Create a connection with airo connection create first.",
        );
      setConnections(options);
      setForm("trigger");
    });
  }
  function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const get = (k: string) => String(fields.get(k) ?? "").trim();
    const name = get("name");
    if (form === "skill" || form === "mcp") {
      void run(
        form === "skill"
          ? "Adding skill"
          : editingServer
            ? "Saving tool access"
            : "Adding MCP",
        async () => {
          if (form === "mcp") {
            if (!projectMcp || !fields.has("policy"))
              throw Error("Choose an MCP and tool access.");
            await request({
              op: "setMcpTools",
              ...target,
              value: projectMcp.name,
              previous: editingServer?.tools,
              tools:
                get("policy") === "all"
                  ? null
                  : fields.getAll("tools").map(String),
            });
          } else {
            await request({
              op: "tool",
              ...target,
              kind: form,
              value: name,
              add: true,
            });
          }
          dialog.current?.close();
          setForm(undefined);
          await refreshAgents();
        },
      );
      return;
    }
    const label = form === "import" ? "Importing agent" : "Creating " + form;
    void run(label, async () => {
      if (form === "trigger") {
        await request({
          op: "createTrigger",
          ...target,
          name,
          connection: get("connection"),
          preset: fields.has("filter") ? "" : get("event"),
          filter: get("filter"),
          reply: get("reply"),
        });
        dialog.current?.close();
        setForm(undefined);
        await refreshAgents();
        return;
      }
      if (form === "project") await request({ op: "project", scope, name });
      else if (form === "import") {
        if (!manifest || importError) return;
        await request({
          op: "importAgent",
          scope,
          manifest: { ...manifest, metadata: { name } },
        });
      } else
        await request({
          op: "create",
          scope,
          agent: name,
          prompt: String(fields.get("prompt") ?? ""),
          harness: get("harness"),
          model: get("model"),
        });
      dialog.current?.close();
      setForm(undefined);
      search("");
      if (form === "project") await loadSwitchedWorkspace();
      else await load(name);
    });
  }
  const addition =
    form && form !== "import" && form !== "agent" && form !== "project"
      ? additions[form]
      : undefined;
  const formTitle =
    form === "mcp" && editingServer
      ? "Edit MCP tools"
      : form === "import"
        ? "Import agent"
        : (addition?.label ?? "New " + form);
  function cancelForm() {
    dialog.current?.close();
    setForm(undefined);
    warn("");
  }
  const availableServers = w.servers.filter(
    (name) => !selected?.servers.some((s) => s.name === name),
  );
  const projectMcp = catalog?.items.find((item) => item.name === serverName);
  const connectionTools =
    catalog?.connections.find((c) => c.name === projectMcp?.connection)
      ?.tools ?? [];
  const filtered = w.agents.filter((a) =>
    a.name.toLowerCase().includes(query.toLowerCase()),
  );
  const navigation = {
    data: w,
    switchTo: (kind: "project" | "account" | "tenant", name: string) => {
      if (discard())
        void run("Switching " + kind, async () => {
          await request({ op: "switch", kind, name });
          await loadSwitchedWorkspace();
        });
    },
  };
  const notice =
    typeof busy === "string" && busy && !replying ? (
      <div className="notice progress" role="status">
        <LoaderCircle className="animate-spin" />
        {busy}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Stop waiting"
          title="Stop waiting"
          onClick={() => window.airo.stop()}
        >
          <X />
        </Button>
      </div>
    ) : error ? (
      <div className="notice error" role="alert">
        <span>{error}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={() => warn("")}
        >
          <X />
        </Button>
      </div>
    ) : null;
  const newAgent = (
    <Button
      size="icon-sm"
      variant="outline"
      aria-label="New agent"
      title="New agent"
      disabled={!scope.project}
      onClick={() => {
        if (discard()) {
          warn("");
          setForm("agent");
        }
      }}
    >
      <Plus />
    </Button>
  );
  return (
    <>
      {!form && notice}
      <main
        className={replying ? "replying" : undefined}
        inert={!!busy && !pending && !replying}
        aria-busy={!!busy}
      >
        <aside inert={!!pending}>
          <header className="sidebar-actions">
            <Button
              variant="outline"
              size="icon-sm"
              title="Search agents"
              aria-label="Search agents"
              aria-expanded={finding}
              onClick={() => {
                find(!finding);
                search("");
              }}
            >
              <Search />
            </Button>
            {newAgent}
          </header>
          <div className="project-row">
            <ProjectMenu
              {...navigation}
              create={() => {
                if (discard()) {
                  warn("");
                  setForm("project");
                }
              }}
            />
          </div>
          {finding && (
            <label className="search">
              <Search size={16} />
              <input
                ref={finder}
                type="search"
                placeholder="Search agents"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    search("");
                    find(false);
                  }
                  if (e.key === "Enter" && filtered[0])
                    choose(filtered[0].name);
                }}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {!query && (
                <kbd>
                  {navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl "}K
                </kbd>
              )}
            </label>
          )}
          <div ref={observeListFades} className="list" onWheel={pullToRefresh}>
            <div className="flow-root">
              {pull > 0 && (
                <div className="pull" style={{ opacity: pull }}>
                  Pull to refresh
                </div>
              )}
              <button
                className="mcp-nav"
                aria-current={mcpOpen ? "page" : undefined}
                disabled={!scope.project || !!busy}
                onClick={() => openMcp()}
              >
                <Plug size={18} /> MCP
              </button>
              <h3 className="agent-heading">
                Agents <span className="agent-count">{filtered.length}</span>
              </h3>
              {filtered.map((a) => (
                <button
                  key={a.name}
                  title={a.name}
                  className="row"
                  aria-pressed={!mcpOpen && agent === a.name}
                  onClick={() => choose(a.name)}
                >
                  <span className="portrait">
                    <Avatar
                      mood={
                        !a.ready
                          ? "sleepy"
                          : !mcpOpen && agent === a.name
                            ? "active"
                            : "calm"
                      }
                    />
                    <i
                      title={a.ready ? "Ready" : "Not ready"}
                      className={a.ready ? "ready" : ""}
                    />
                  </span>
                  <span className="row-label">
                    <strong>{a.name}</strong>
                    {a.model && <small>{a.model}</small>}
                  </span>
                </button>
              ))}
              {!filtered.length && !busy && (
                <p className="hint p-4">
                  {query ? "No matches" : "No agents to show"}
                </p>
              )}
            </div>
          </div>
          <ProfileMenu
            blocked={!!busy || !!form || mcpDirty}
            discard={discard}
            key={scope.account}
            {...navigation}
            leave={() => {
              if (discard()) leave();
            }}
          />
        </aside>
        {mcpOpen && (
          <McpPage
            key={mcpOpen.key}
            initialName={mcpOpen.name}
            sourceAgent={mcpOpen.name ? agent : undefined}
            scope={scope}
            onBack={closeMcp}
            canLeave={canLeaveMcp}
            setDirty={setMcpDirty}
            run={run}
            onServers={(servers) => setW((prev) => ({ ...prev, servers }))}
          />
        )}
        {selected ? (
          <div className={mcpOpen ? "hidden" : "contents"}>
            {managing && (
              <AgentSettings
                openMcp={openMcp}
                exportAgent={() =>
                  run("Exporting agent", async () => {
                    await request({ op: "exportAgent", ...target });
                  })
                }
                agent={selected}
                bot={bot}
                harnesses={w.harnesses}
                harness={harness ?? selected.harness}
                changeHarness={(name) =>
                  setHarness(name === selected.harness ? undefined : name)
                }
                models={w.models}
                model={model ?? selected.model}
                changeModel={(name) =>
                  setModel(name === selected.model ? undefined : name)
                }
                prompt={prompt}
                edit={edit}
                add={addItem}
                remove={removeItem}
                pending={pending}
                failed={error ? failedUpdate?.kind : undefined}
                save={() =>
                  run({ kind: "instruction" }, async () => {
                    await request({
                      op: "update",
                      ...target,
                      prompt: promptChanged ? prompt : undefined,
                      harness: harnessChanged ? harness : undefined,
                      model: modelChanged ? model : undefined,
                    });
                    await load(agent, true);
                  })
                }
                cancel={() => {
                  if (failedUpdate?.kind === "instruction") {
                    setFailedUpdate(undefined);
                    warn("");
                  }
                  setModel(undefined);
                  setHarness(undefined);
                  edit(selected.prompt ?? "");
                  manage(false);
                }}
              />
            )}
            {historyOpen && !managing && (
              <SessionList
                cancel={cancelTurn}
                sessions={sessions}
                active={id}
                open={openSession}
                close={closeHistory}
              />
            )}
            <section className="chat" hidden={managing}>
              <header>
                <button
                  className="agent-pill"
                  aria-expanded={showDetails}
                  title={agent + " · Toggle details"}
                  aria-label="Toggle agent details"
                  onClick={() => {
                    if (compact && historyOpen) setHistoryOpen(false);
                    toggle(!showDetails);
                  }}
                >
                  <Avatar />
                  <span className="truncate">{agent}</span>
                  <ChevronRight className="detail-arrow" size={14} />
                </button>
                <Button
                  ref={historyButton}
                  className="history"
                  variant="ghost"
                  size="icon-sm"
                  title="Sessions"
                  aria-label="Sessions"
                  aria-expanded={historyOpen}
                  aria-controls={historyOpen ? "sessions" : undefined}
                  onClick={() => setHistoryOpen(!historyOpen)}
                >
                  <History />
                </Button>
              </header>
              <div
                className="transcript"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  followReply.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                }}
              >
                {!messages.length && (
                  <div className="empty">
                    <InteractiveBot {...bot} />
                    <h1>Start a conversation</h1>
                    <div className="suggestions">
                      {["What can you do?", "How do I get started?"].map(
                        (text, i) => (
                          <Button
                            key={text}
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              compose(text);
                              writer.current?.focus();
                            }}
                          >
                            {i ? <Sparkles /> : <MessageCircle />}
                            {text}
                          </Button>
                        ),
                      )}
                    </div>
                  </div>
                )}
                {messages.map((m, i) => (
                  <article key={i} className={m.from === "you" ? "mine" : ""}>
                    {m.from !== "you" && (
                      <div className="author">
                        <Avatar />
                        {agent}
                      </div>
                    )}
                    {m.thought && (
                      <details className="thought">
                        <summary>Thinking summary</summary>
                        <MarkdownText text={m.thought} />
                      </details>
                    )}
                    <MarkdownText text={m.text} />
                  </article>
                ))}
                {replying && (
                  <article>
                    <div className="author">
                      <Avatar mood="focused" />
                      {stream.text && agent}
                      <span role="status" className="thinking">
                        {stream.activity}
                      </span>
                    </div>
                    {stream.thought && (
                      <details className="thought">
                        <summary>Thinking summary</summary>
                        <MarkdownText text={stream.thought} />
                      </details>
                    )}
                    {stream.text && <MarkdownText text={stream.text} />}
                  </article>
                )}
                <div ref={bottom} />
              </div>
              <div className="composer">
                {preview && draft.trim() && (
                  <div
                    className="draft-preview"
                    aria-label="Markdown preview"
                    role="region"
                  >
                    <MarkdownText text={draft} />
                  </div>
                )}
                <textarea
                  ref={writer}
                  placeholder={"Message " + agent}
                  value={draft}
                  onChange={(e) => compose(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <div className="compose-actions">
                  {draft.trim() && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Preview Markdown"
                      title="Preview Markdown"
                      aria-pressed={preview}
                      onClick={() => {
                        setPreview(!preview);
                        writer.current?.focus();
                      }}
                    >
                      <Eye />
                    </Button>
                  )}
                  {replying ? (
                    <Button
                      size="icon-sm"
                      className="rounded-full"
                      aria-label="Stop response"
                      title="Stop response"
                      onClick={() => window.airo.stop()}
                    >
                      <Square fill="currentColor" />
                    </Button>
                  ) : (
                    <Button
                      size="icon-sm"
                      aria-label="Send"
                      className="rounded-full"
                      disabled={!draft.trim()}
                      onClick={send}
                    >
                      <ArrowUp />
                    </Button>
                  )}
                </div>
              </div>
            </section>
            {showDetails && !managing && (
              <AgentDetails
                openMcp={openMcp}
                agent={selected}
                bot={bot}
                close={() => toggle(false)}
                manage={() => manage(true)}
              />
            )}
          </div>
        ) : (
          !mcpOpen && (
            <section className="empty agent-selection">
              <header />
              <InteractiveBot {...bot} />
              <h1>
                {w.agents.length
                  ? "Select an agent"
                  : scope.project
                    ? "No agents yet"
                    : scope.tenant
                      ? "Choose a project"
                      : "Choose a tenant"}
              </h1>
              {!w.agents.length && (
                <p className="hint">
                  {scope.project
                    ? "Use + to create an agent in " + scope.project + "."
                    : scope.tenant
                      ? "Open the project menu above the agent list."
                      : "Open your profile to choose a tenant."}
                </p>
              )}
            </section>
          )
        )}
      </main>
      <dialog
        className="workspace-dialog"
        aria-label={form ? formTitle : undefined}
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else {
            setForm(undefined);
            warn("");
          }
        }}
      >
        {form && (
          <>
            <DialogHeader
              title={formTitle}
              agent={addition && form !== "mcp" ? agent : undefined}
              scope={
                form === "project"
                  ? { kind: "Tenant", name: scope.tenant }
                  : { kind: "Project", name: scope.project }
              }
              onClose={cancelForm}
              disabled={!!busy}
            />
            <form onSubmit={create}>
              <fieldset disabled={!!busy}>
                {form === "import" && manifest ? (
                  <>
                    <label>
                      Name
                      <input
                        autoFocus
                        name="name"
                        required
                        value={importName}
                        onChange={(e) => setImportName(e.target.value)}
                      />
                    </label>
                    {importError && (
                      <p className="hint" role="alert">
                        {importError}
                      </p>
                    )}
                    <ImportPreview manifest={manifest} available={w.servers} />
                  </>
                ) : form === "skill" ? (
                  <label>
                    Skill source
                    <input
                      autoFocus
                      name="name"
                      required
                      pattern=".*\S.*"
                      placeholder="owner/repo@skill"
                    />
                  </label>
                ) : form === "mcp" ? (
                  <>
                    <label>
                      MCP
                      {editingServer ? (
                        <input readOnly value={serverName} />
                      ) : (
                        <select
                          required
                          value={serverName}
                          disabled={!availableServers.length}
                          onChange={(e) => chooseServer(e.target.value)}
                        >
                          <option disabled value="">
                            {availableServers.length
                              ? "Choose an MCP"
                              : w.servers.length
                                ? "All MCPs connected"
                                : "No project MCPs"}
                          </option>
                          {availableServers.map((server) => (
                            <option key={server}>{server}</option>
                          ))}
                        </select>
                      )}
                    </label>
                    {projectMcp ? (
                      <ToolPicker
                        projectTools={projectMcp.tools}
                        key={serverName}
                        tools={connectionTools}
                        initial={editingServer?.tools ?? []}
                      />
                    ) : (
                      serverName && (
                        <p className="field-help">
                          {catalog
                            ? "This MCP is no longer in the project."
                            : "Loading tools…"}
                        </p>
                      )
                    )}
                  </>
                ) : (
                  <label>
                    Name
                    <input
                      autoFocus
                      name="name"
                      required
                      pattern="[a-z0-9][a-z0-9.\-]*"
                      defaultValue={
                        form === "project" ? scope.tenant + "-" : ""
                      }
                    />
                  </label>
                )}
                {form === "trigger" && (
                  <TriggerFields connections={connections} />
                )}
                {form === "agent" && (
                  <>
                    <label>
                      Instruction
                      <textarea name="prompt" required />
                    </label>
                    <HarnessFields harnesses={w.harnesses} models={w.models} />
                  </>
                )}
                <FormActions
                  action={
                    form === "import"
                      ? "Import"
                      : form === "mcp" && editingServer
                        ? "Save"
                        : form === "skill" || form === "mcp"
                          ? "Add"
                          : "Create"
                  }
                  cancel={cancelForm}
                  disabled={
                    (form === "import" && !!importError) ||
                    (form === "mcp" && !projectMcp) ||
                    (form === "agent" && !w.harnesses?.length)
                  }
                />
              </fieldset>
            </form>
            {notice}
          </>
        )}
      </dialog>
    </>
  );
}
void window.airo.settingsTarget().then((target) => {
  if (target) document.title = "Tenant settings — " + target.scope.tenant;
  createRoot(document.getElementById("root")!).render(
    target ? <TenantSettings {...target} /> : <App />,
  );
});
