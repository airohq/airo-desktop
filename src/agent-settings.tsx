import React, { useState } from "react";
import {
  ArrowLeft,
  Check,
  LoaderCircle,
  Maximize2,
  Minimize2,
  BookOpen,
  ChevronDown,
  Plug,
  Plus,
  Settings,
  TextAlignStart,
  Trash2,
  X,
} from "lucide-react";
import type { Agent } from "./api";
import { InteractiveBot } from "./interactive-bot";
import { Button } from "./ui/button";

import Markdown from "react-markdown";
import gfm from "remark-gfm";

export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ children, href }) => (
            <span className="md-link" title={href}>
              {children}
            </span>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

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
        {agent.model && " · " + agent.model}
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

export function AgentDetails({
  agent,
  bot,
  close,
  manage,
}: Identity & { close: () => void; manage: () => void }) {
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
          {[
            {
              name: "Skills",
              items: agent.skills,
              Icon: BookOpen,
              empty: "No skills added",
            },
            {
              name: "MCP servers",
              items: agent.servers,
              Icon: Plug,
              empty: "No servers connected",
            },
          ].map(({ name, items, Icon, empty }) => (
            <div className="summary" key={name}>
              <h3>
                <Icon />
                {name}
              </h3>
              {items.length ? (
                <ul>
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="hint">{empty}</p>
              )}
            </div>
          ))}
        </>
      )}
    </aside>
  );
}

const tabs = ["General", "Knowledge", "Access"] as const;
export type SettingsUpdate =
  | { kind: "instruction" }
  | { kind: "skill" | "mcp"; value: string; add: boolean };
type EditorProps = Identity & {
  pending?: SettingsUpdate;
  failed?: SettingsUpdate["kind"];
  servers: string[];
  prompt: string;
  skill: string;
  edit: (value: string) => void;
  setSkill: (value: string) => void;
  save: () => void;
  tool: (kind: "skill" | "mcp", name: string, add: boolean) => void;
  back: () => void;
};
export function AgentSettings({
  agent,
  bot,
  servers,
  prompt,
  skill,
  edit,
  setSkill,
  save,
  tool,
  pending,
  failed,
  back,
}: EditorProps) {
  const [index, select] = useState(0);
  const [expanded, expand] = useState(false);
  const canSave =
    index === 0 && agent.prompt !== prompt && !!prompt.trim() && !pending;
  const dirty = agent.prompt !== prompt;
  const skills = index === 1;
  const kind = skills ? "skill" : "mcp";
  const items = skills ? agent.skills : agent.servers;
  const Icon = skills ? BookOpen : Plug;
  const current = index === 0 ? "instruction" : kind;
  const updating = pending?.kind === kind ? pending : undefined;
  const row =
    updating && skills && updating.add
      ? updating.value.split("@").pop() || updating.value
      : updating?.value;
  const visible =
    updating?.add && row && !items.includes(row) ? [row, ...items] : items;
  const status =
    pending?.kind === "instruction"
      ? "Saving instruction"
      : (updating?.add ? "Saving " : "Removing ") + (skills ? "skill" : "MCP");
  const addSkill = skills && !!skill.trim();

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
      <div className="cover">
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
        {agent.prompt !== null && (
          <div>
            {index === 0 && (
              <Button
                disabled={!!pending}
                size="icon-sm"
                variant="ghost"
                aria-label={expanded ? "Exit full page" : "Full page"}
                title={expanded ? "Exit full page" : "Full page"}
                onClick={() => expand(!expanded)}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
            )}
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
              ) : index === 0 && dirty ? (
                <Button size="sm" disabled={!canSave} onClick={save}>
                  Save
                </Button>
              ) : addSkill ? (
                <Button
                  size="sm"
                  form="add-skill"
                  type="submit"
                  disabled={dirty}
                >
                  Add skill
                </Button>
              ) : failed === current ? (
                <span className="save-failed">Update failed</span>
              ) : (
                <span className="saved">
                  <Check size={15} />
                  Saved
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="editor-content" inert={!!pending}>
        <Profile agent={agent} bot={bot} />
        {agent.prompt === null ? (
          <Managed />
        ) : (
          <>
            <div role="tablist" aria-label="Agent configuration">
              {tabs.map((name, i) => (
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
              {index === 0 ? (
                <React.Suspense fallback={null}>
                  <Instruction key={agent.name} value={prompt} edit={edit} />
                </React.Suspense>
              ) : (
                <>
                  <h3>
                    <Icon />
                    {skills ? "Skills" : "MCP servers"}
                  </h3>
                  {skills ? (
                    <form
                      id="add-skill"
                      className="add-skill"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!dirty && skill.trim())
                          tool(kind, skill.trim(), true);
                      }}
                    >
                      <input
                        aria-label="Skill source"
                        placeholder="owner/repo@skill"
                        value={skills && updating?.add ? "" : skill}
                        onChange={(e) => setSkill(e.target.value)}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={dirty || !skill.trim()}
                      >
                        <Plus />
                        Add
                      </Button>
                    </form>
                  ) : (
                    <div className="mcp-select">
                      <select
                        aria-label="Connect MCP"
                        disabled={dirty || !servers.length}
                        value=""
                        onChange={(e) => tool(kind, e.target.value, true)}
                      >
                        <option disabled value="">
                          {servers.length ? "Connect MCP" : "No project MCPs"}
                        </option>
                        {servers.map((s) => (
                          <option key={s} disabled={items.includes(s)}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={15} />
                    </div>
                  )}
                  {visible.length ? (
                    <ul>
                      {visible.map((v) => (
                        <li key={v} aria-busy={row === v}>
                          <Icon size={16} />
                          <span>{v}</span>
                          {row === v ? (
                            <small>
                              <LoaderCircle
                                size={14}
                                className="motion-safe:animate-spin"
                              />
                              {updating?.add ? "Adding…" : "Removing…"}
                            </small>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={"Remove " + v}
                              title={"Remove " + v}
                              disabled={dirty}
                              onClick={() => tool(kind, v, false)}
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {dirty && (
                    <p className="edit-warning">
                      Save your instruction before changing{" "}
                      {skills ? "skills" : "MCP connections"}.
                    </p>
                  )}
                  {!skills && (
                    <p className="footnote">
                      Tools run with the connector app’s permissions.
                    </p>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
