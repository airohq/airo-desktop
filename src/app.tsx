import { McpDialog } from "./mcps";
import { MarkdownText } from "./markdown-text";
import { ModelFields } from "./model-fields";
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
  Folder,
  LoaderCircle,
  Plus,
  Search,
  Server,
  X,
} from "lucide-react";
import { Button } from "./ui/button";
import type {
  Agent,
  Choice,
  Message,
  McpList,
  ManagedMcp,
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
  const [showServers, setShowServers] = useState(false);
  const [mcp, setMcp] = useState<{ data: McpList; item?: ManagedMcp }>();
  const [query, search] = useState("");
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
  const [form, setForm] = useState<"agent" | "project" | ItemKind>();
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
  const dirty = promptChanged || modelChanged;
  const scope = {
    account: w?.account.current ?? "",
    tenant: w?.tenant.current ?? "",
    project: w?.project.current ?? "",
  };
  const target = { scope, agent };
  function discard() {
    return !(dirty || draft) || confirm("Discard unsaved edits and drafts?");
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
    if (!data.project.current) setShowServers(false);
    const next = data.agents.find((a) => a.name === name);
    const unchanged = Object.entries(scope).every(
      ([k, v]) => data[k as keyof typeof scope].current === v,
    );
    const active = unchanged ? next : undefined;
    select(active?.name ?? "");
    setModel(undefined);
    edit(active?.prompt ?? "");
    if (!keepChat || !active) {
      manage(false);
      reset();
      setSessions([]);
    }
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
    const unsubscribe = window.airo.watchAgents(scope, apply);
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

  function pullToRefresh(e: React.WheelEvent<HTMLDivElement>) {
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
    if (!discard()) return;
    reset();
    manage(false);
    setModel(undefined);
    select(name);
    edit(w?.agents.find((a) => a.name === name)?.prompt ?? "");
    setSessions([]);
    void run("Loading sessions", async () =>
      setSessions(await request({ op: "sessions", scope, agent: name })),
    );
  }
  function send() {
    if (!draft.trim()) return;
    void run("chat", async () => {
      followReply.current = true;
      setStream({ text: "", activity: "Thinking…", thought: "" });
      const text = draft;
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
        show(messages);
        compose(text);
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
          show(messages);
          compose(text);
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
  function addItem(kind: ItemKind) {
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
        form === "skill" ? "Adding skill" : "Adding MCP server",
        async () => {
          await request({
            op: "tool",
            ...target,
            kind: form,
            value: name,
            add: true,
          });
          dialog.current?.close();
          setForm(undefined);
          await refreshAgents();
        },
      );
      return;
    }
    void run("Creating " + form, async () => {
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
      else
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
    form && form !== "agent" && form !== "project"
      ? additions[form]
      : undefined;
  const availableServers = w.servers.filter(
    (name) => !selected?.servers.includes(name),
  );
  const filtered = w.agents.filter((a) =>
    a.name.toLowerCase().includes(query.toLowerCase()),
  );
  const filteredServers = w.servers.filter((n) =>
    n.toLowerCase().includes(query.toLowerCase()),
  );
  const searchLabel = showServers ? "Search MCP servers" : "Search agents";
  function openServer(name?: string) {
    void run("Loading MCP servers", async () => {
      const data = await request({ op: "listMcps", scope });
      setW((prev) => ({ ...prev, servers: data.items.map((s) => s.name) }));
      const item = data.items.find((s) => s.name === name);
      if (name && !item)
        throw Error("Server no longer available in this project.");
      setMcp({ data, item });
    });
  }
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
              title={searchLabel}
              aria-label={searchLabel}
              aria-expanded={finding}
              onClick={() => {
                find(!finding);
                search("");
              }}
            >
              <Search />
            </Button>
            {showServers ? (
              <Button
                size="icon-sm"
                variant="outline"
                aria-label="New MCP server"
                title="New MCP server"
                disabled={!!busy}
                onClick={() => openServer()}
              >
                <Plus />
              </Button>
            ) : (
              newAgent
            )}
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
            <span
              className="agent-count"
              title={showServers ? "MCP servers" : "Agents"}
            >
              {showServers ? filteredServers.length : filtered.length}
            </span>
          </div>
          {scope.project && (
            <div
              role="group"
              aria-label="Project resources"
              className="project-resources"
            >
              {["Agents", "MCP servers"].map((label) => (
                <button
                  key={label}
                  aria-pressed={showServers === (label === "MCP servers")}
                  onClick={() => {
                    setShowServers(label === "MCP servers");
                    search("");
                    find(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {finding && (
            <label className="search">
              <Search size={16} />
              <input
                ref={finder}
                type="search"
                placeholder={searchLabel}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    search("");
                    find(false);
                  }
                  if (e.key === "Enter") {
                    if (showServers && filteredServers[0])
                      openServer(filteredServers[0]);
                    else if (!showServers && filtered[0])
                      choose(filtered[0].name);
                  }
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
          <div
            key={showServers ? "servers" : "agents"}
            className="list"
            onWheel={pullToRefresh}
          >
            {pull > 0 && (
              <div className="pull" style={{ opacity: pull }}>
                Pull to refresh
              </div>
            )}
            {showServers
              ? filteredServers.map((name) => (
                  <button
                    key={name}
                    title={name}
                    className="row"
                    onClick={() => openServer(name)}
                    disabled={!!busy}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--tint)">
                      <Server size={17} />
                    </span>
                    <span className="row-label">
                      <strong>{name}</strong>
                    </span>
                  </button>
                ))
              : filtered.map((a) => (
                  <button
                    key={a.name}
                    title={a.name}
                    className="row"
                    aria-pressed={agent === a.name}
                    onClick={() => choose(a.name)}
                  >
                    <span className="portrait">
                      <Avatar
                        mood={
                          !a.ready
                            ? "sleepy"
                            : agent === a.name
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
            {!(showServers ? filteredServers : filtered).length && !busy && (
              <p className="hint p-4">
                {query
                  ? "No matches"
                  : showServers
                    ? "No MCP servers yet. Use + to create one."
                    : "No agents to show"}
              </p>
            )}
          </div>
          <ProfileMenu
            blocked={!!busy || !!form || !!mcp}
            discard={discard}
            key={scope.account}
            {...navigation}
            leave={() => {
              if (discard()) leave();
            }}
          />
        </aside>
        {selected ? (
          <>
            {managing && (
              <AgentSettings
                agent={selected}
                bot={bot}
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
                      model: modelChanged ? model : undefined,
                    });
                    await load(agent, true);
                  })
                }
                back={() => {
                  if (dirty && !confirm("Discard unsaved settings?")) return;
                  setModel(undefined);
                  edit(selected.prompt ?? "");
                  manage(false);
                }}
              />
            )}
            {historyOpen && !managing && (
              <SessionList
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
                  disabled={replying}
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
                agent={selected}
                bot={bot}
                close={() => toggle(false)}
                manage={() => manage(true)}
              />
            )}
          </>
        ) : (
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
        )}
      </main>
      {mcp && (
        <McpDialog
          scope={scope}
          {...mcp}
          onClose={() => setMcp(undefined)}
          onSaved={(servers) => {
            setW((prev) => ({ ...prev, servers }));
            search("");
          }}
        />
      )}
      <dialog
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
            <form onSubmit={create}>
              <fieldset disabled={!!busy}>
                <div className="dialog-title">
                  {addition ? (
                    <addition.Icon />
                  ) : form === "agent" ? (
                    <Avatar />
                  ) : (
                    <Folder />
                  )}
                  <h1>{addition?.label ?? "New " + form}</h1>
                </div>
                {form === "trigger" && (
                  <p className="hint break-all">
                    Send events to <strong>{agent}</strong>
                  </p>
                )}
                {form === "skill" ? (
                  <label>
                    Skill source
                    <input
                      name="name"
                      required
                      pattern=".*\S.*"
                      placeholder="owner/repo@skill"
                    />
                  </label>
                ) : form === "mcp" ? (
                  <label>
                    MCP server
                    <select
                      name="name"
                      required
                      defaultValue=""
                      disabled={!availableServers.length}
                    >
                      <option disabled value="">
                        {availableServers.length
                          ? "Choose an MCP server"
                          : w.servers.length
                            ? "All servers connected"
                            : "No project MCPs"}
                      </option>
                      {availableServers.map((server) => (
                        <option key={server}>{server}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label>
                    Name
                    <input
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
                    <input
                      name="harness"
                      placeholder="Harness (project default)"
                    />
                    <ModelFields models={w.models} />
                  </>
                )}
                <div className="flex gap-2 justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      dialog.current?.close();
                      setForm(undefined);
                      warn("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button disabled={form === "mcp" && !availableServers.length}>
                    {addition ? "Add" : "Create"}
                  </Button>
                </div>
              </fieldset>
            </form>
            {notice}
          </>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
