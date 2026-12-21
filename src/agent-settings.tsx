import React, { useState } from "react";
import {
  ArrowLeft,
  Download,
  Check,
  Cpu,
  LoaderCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Plug,
  Plus,
  Settings,
  TextAlignStart,
  Trash2,
  Zap,
  X,
} from "lucide-react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ActionsMenu } from "./ui/resource-page";
import { HarnessFields } from "./harness-fields";
import type { Agent, Trigger, Harness, ModelConfig } from "./api";
import { InteractiveBot } from "./interactive-bot";
import { Button } from "./ui/button";

import { MarkdownText } from "./markdown-text";

const Instruction = React.lazy(async () => ({
  default: (await import("./instruction.js")).Instruction,
}));

type Identity = { agent: Agent; bot: { mood: number; cycle: () => void } };
function Profile({ agent, bot }: Identity) {
  return (
    <div className="profile">
      <InteractiveBot {...bot} small />
      <h2>{agent.name}</h2>
      <span>
        <i className={agent.ready ? "ready" : ""} />
        {agent.ready ? "Ready" : "Not ready"}
      </span>
    </div>
  );
}
function Managed() {
  return (
    <p className="hint">
      Managed by an external template. Edit its configuration at the source.
    </p>
  );
}

function TriggerDetails({ t }: { t: Trigger }) {
  return (
    <details>
      <summary>
        <strong>{t.name}</strong>
        <ChevronDown size={15} />
        <span>
          <i className={t.readiness === "Ready" ? "ready" : ""} />
          {t.readiness} · {t.connection}
        </span>
      </summary>
      <dl>
        <dt>Event filter</dt>
        <dd>
          {t.filter ? (
            <code>{t.filter}</code>
          ) : (
            "All events from allowed senders"
          )}
        </dd>
        <dt>Allowed senders</dt>
        <dd>{t.from.join(", ")}</dd>
        <dt>Replies</dt>
        <dd>{t.reply}</dd>
      </dl>
    </details>
  );
}

export const additions = {
  skill: { label: "Add skill", Icon: BookOpen },
  mcp: { label: "Add MCP", Icon: Plug },
  trigger: { label: "New trigger", Icon: Zap },
};
export type ItemKind = keyof typeof additions;
type Controls = {
  add: (kind: ItemKind, server?: Agent["servers"][number]) => void;
  remove: (kind: ItemKind, value: string) => void;
  pending?: SettingsUpdate;
};

function ItemList({
  agent,
  kind,
  controls,
  openMcp,
  dirty = false,
}: {
  agent: Agent;
  kind: ItemKind;
  controls?: Controls;
  openMcp?: (name: string) => void;
  dirty?: boolean;
}) {
  const { Icon } = additions[kind];
  const { title, items, empty } = {
    skill: { title: "Skills", items: agent.skills, empty: "No skills added" },
    mcp: {
      title: "MCP",
      items: agent.servers.map((s) => s.name),
      empty: "No MCPs added",
    },
    trigger: {
      title: "Triggers",
      items: agent.triggers,
      empty: agent.triggers
        ? "No triggers configured"
        : "Couldn’t load triggers",
    },
  }[kind];
  const disabled = dirty && kind !== "trigger";
  const pending = controls?.pending;
  return (
    <div className={"summary " + (kind === "trigger" ? "triggers" : "")}>
      <h3>
        <Icon /> {title}
        {controls && (
          <Button
            className="ml-auto"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => controls.add(kind)}
          >
            <Plus /> Add
          </Button>
        )}
      </h3>
      {items?.length ? (
        <ul>
          {items.map((item) => {
            const name = typeof item === "string" ? item : item.name;
            const server =
              kind === "mcp" && agent.servers.find((s) => s.name === name);
            const removing = pending?.kind === kind && pending.value === name;
            return (
              <li key={name} aria-busy={removing}>
                {typeof item === "string" ? (
                  <>
                    {controls && <Icon size={16} />}
                    {kind === "mcp" && openMcp ? (
                      <button
                        className="resource-link"
                        onClick={() => openMcp(name)}
                      >
                        <span>{name}</span>
                        <ChevronRight size={14} />
                      </button>
                    ) : (
                      <span>{name}</span>
                    )}
                  </>
                ) : (
                  <TriggerDetails t={item} />
                )}
                {server && controls && !removing && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    aria-label={"Edit tools for " + name}
                    onClick={() => controls.add("mcp", server)}
                  >
                    {server.tools.length
                      ? server.tools.length +
                        (server.tools.length === 1 ? " tool" : " tools")
                      : "All tools"}
                  </Button>
                )}
                {controls &&
                  (removing ? (
                    <small>
                      <LoaderCircle
                        size={14}
                        className="motion-safe:animate-spin"
                      />{" "}
                      Removing…
                    </small>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={"Remove " + name}
                      title={"Remove " + name}
                      disabled={disabled}
                      onClick={() => controls.remove(kind, name)}
                    >
                      <Trash2 />
                    </Button>
                  ))}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">{empty}</p>
      )}
      {disabled && (
        <p className="edit-warning">
          Save your instruction before changing{" "}
          {kind === "skill" ? "skills" : "MCPs"}.
        </p>
      )}
      {controls && kind === "mcp" && (
        <div className="footnote">
          Tools run with the connector app’s permissions.
        </div>
      )}
    </div>
  );
}

export function AgentDetails({
  agent,
  bot,
  close,
  manage,
  openMcp,
}: Identity & {
  openMcp: (name: string) => void;
  close: () => void;
  manage: () => void;
}) {
  return (
    <aside className="settings" aria-label="Agent details">
      <header>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Agent settings"
          title="Agent settings"
          onClick={manage}
        >
          <Settings />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Close agent details"
          title="Close agent details"
          onClick={close}
        >
          <X />
        </Button>
      </header>
      <Profile agent={agent} bot={bot} />
      {agent.prompt === null ? (
        <Managed />
      ) : (
        <>
          <div className="summary">
            <h3>
              <TextAlignStart />
              Instruction
            </h3>
            <div className="instruction-summary">
              <MarkdownText text={agent.prompt || "No instruction"} />
            </div>
          </div>
          <div className="summary">
            <h3>
              <Cpu /> Runtime
            </h3>
            <dl className="runtime-summary">
              <dt>Harness</dt>
              <dd>
                {agent.harness ||
                  (agent.local ? "Local relay" : "Project default")}
              </dd>
              <dt>Model</dt>
              <dd>{agent.model || "No model"}</dd>
            </dl>
          </div>
          <ItemList agent={agent} kind="skill" />
          <ItemList agent={agent} kind="mcp" openMcp={openMcp} />
        </>
      )}
      <ItemList agent={agent} kind="trigger" />
    </aside>
  );
}

const tabs = [
  { name: "General", kind: "instruction" },
  { name: "Runtime", kind: "runtime" },
  { name: "Knowledge", kind: "skill" },
  { name: "Access", kind: "mcp" },
  { name: "Routines", kind: "trigger" },
] as const;
export type SettingsUpdate =
  { kind: "instruction" } | { kind: ItemKind; value: string };
type EditorProps = Identity &
  Controls & {
    openMcp: (name: string) => void;
    failed?: SettingsUpdate["kind"];
    harnesses: Harness[] | null;
    harness: string;
    changeHarness: (name: string) => void;
    models: ModelConfig[] | null;
    model: string;
    changeModel: (name: string) => void;
    prompt: string;
    edit: (value: string) => void;
    save: () => void;
    cancel: () => void;
    exportAgent: () => void;
  };
export function AgentSettings({
  agent,
  bot,
  harnesses,
  harness,
  changeHarness,
  models,
  model,
  changeModel,
  prompt,
  edit,
  save,
  add,
  remove,
  pending,
  failed,
  openMcp,
  cancel,
  exportAgent,
}: EditorProps) {
  const controls = { add, remove, pending };
  const [index, select] = useState(0);
  const [expanded, expand] = useState(false);
  const runtimeChanged = agent.harness !== harness || agent.model !== model;
  const selected = harnesses?.find((h) => h.name === harness);
  const needsModel =
    runtimeChanged &&
    selected &&
    (model ? models && !selected.models.includes(model) : !selected.byo);
  const dirty =
    agent.prompt !== null && (agent.prompt !== prompt || runtimeChanged);
  const current = agent.prompt === null ? "trigger" : tabs[index].kind;
  const editing = current === "instruction" || current === "runtime";
  function back() {
    if (!dirty || confirm("Discard unsaved settings?")) cancel();
  }
  const canSave =
    editing &&
    dirty &&
    !needsModel &&
    (agent.prompt === prompt || !!prompt.trim()) &&
    !pending;
  const status =
    pending?.kind === "instruction"
      ? runtimeChanged
        ? "Saving settings"
        : "Saving instruction"
      : "Removing " + (current === "mcp" ? "MCP" : current);

  return (
    <section
      className={expanded ? "editor expanded" : "editor"}
      aria-label="Agent settings"
      onKeyDown={(e) => {
        if (pending) return;
        if (e.key === "Escape") expanded ? expand(false) : back();
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          if (canSave) save();
        }
      }}
    >
      <div className="page-toolbar cover">
        {!expanded && (
          <Button
            disabled={!!pending}
            autoFocus
            size="sm"
            variant="ghost"
            onClick={back}
          >
            <ArrowLeft /> Back to chat
          </Button>
        )}
        <div className="page-actions">
          {!expanded && (
            <ActionsMenu name={agent.name} disabled={!!pending}>
              <Menu.Item
                disabled={dirty}
                onSelect={exportAgent}
                title={
                  dirty
                    ? "Save changes before exporting"
                    : "Export the full agent spec, including any sensitive values"
                }
              >
                <Download size={15} /> Export
              </Menu.Item>
            </ActionsMenu>
          )}
          {editing && dirty && !pending && (
            <Button size="sm" variant="ghost" onClick={cancel}>
              Cancel
            </Button>
          )}
          {(agent.prompt !== null || pending || failed) && (
            <div className="save-state" role="status" aria-live="polite">
              {pending ? (
                <div className="saving">
                  <LoaderCircle
                    className="motion-safe:animate-spin"
                    size={15}
                  />
                  {status}
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Stop waiting"
                    title="Stop waiting"
                    onClick={() => window.airo.stop()}
                  >
                    <X />
                  </Button>
                </div>
              ) : editing && dirty ? (
                <Button size="sm" disabled={!canSave} onClick={save}>
                  Save
                </Button>
              ) : failed === (editing ? "instruction" : current) ? (
                <span className="save-failed">Update failed</span>
              ) : (
                <span className="saved">
                  <Check size={15} />
                  Saved
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="editor-content" inert={!!pending}>
        <Profile agent={agent} bot={bot} />
        {agent.prompt === null ? (
          <>
            <Managed />
            <ItemList agent={agent} kind="trigger" controls={controls} />
          </>
        ) : (
          <>
            <div role="tablist" aria-label="Agent configuration">
              {tabs.map(({ name }, i) => (
                <button
                  key={name}
                  id={"agent-tab-" + i}
                  role="tab"
                  aria-selected={index === i}
                  aria-controls="config"
                  tabIndex={index === i ? 0 : -1}
                  onClick={() => select(i)}
                  onKeyDown={(e) => {
                    const next = (
                      {
                        ArrowRight: (i + 1) % tabs.length,
                        ArrowLeft: (i + tabs.length - 1) % tabs.length,
                        Home: 0,
                        End: tabs.length - 1,
                      } as Record<string, number>
                    )[e.key];
                    if (next === undefined) return;
                    e.preventDefault();
                    select(next);
                    document.getElementById("agent-tab-" + next)?.focus();
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <div
              id="config"
              role="tabpanel"
              aria-labelledby={"agent-tab-" + index}
            >
              {current === "instruction" ? (
                <React.Suspense fallback={null}>
                  <Instruction
                    key={agent.name}
                    value={prompt}
                    edit={edit}
                    expanded={expanded}
                    toggleExpanded={() => expand(!expanded)}
                  />
                </React.Suspense>
              ) : current === "runtime" ? (
                <>
                  <HarnessFields
                    harnesses={harnesses}
                    harness={harness}
                    changeHarness={changeHarness}
                    local={agent.local}
                    models={models}
                    model={needsModel ? "" : model}
                    changeModel={changeModel}
                  />
                  {needsModel && (
                    <p className="hint">
                      Choose a compatible model before saving.
                    </p>
                  )}
                </>
              ) : (
                <ItemList
                  agent={agent}
                  kind={current}
                  openMcp={openMcp}
                  controls={controls}
                  dirty={dirty}
                />
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
