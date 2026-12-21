import { agentManifest, apiVersion as agentVersion } from "./manifest";
import { manageMcps } from "./mcp-resources";
import { manageConnections } from "./connection-resources";
import { manageProviders } from "./provider-resources";
import { name, configuration, Cluster } from "./kube";
import { chat } from "./chat";
import { resolveSkill } from "./skill";
import { setTimeout as delay } from "node:timers/promises";
import type {
  Action,
  WatchAction,
  Agent,
  ChatEvent,
  Scope,
  ModelConfig,
  Trigger,
  TriggerConnection,
  Workspace,
} from "./api";

type AgentTool = {
  mcp?: {
    server: { name: string; kind?: string; namespace?: string };
    tools?: string[];
  };
};
type Resource = {
  metadata: Metadata;
  spec: {
    harnessRef?: { name: string };
    template?: {
      inline?: {
        systemPrompt?: string;
        modelConfig?: { name: string };
        skills?: { name: string }[];
        tools?: AgentTool[];
      };
    };
  };
  status?: { conditions?: { type: string; status: string }[] };
};
type TriggerResource = Pick<Resource, "metadata" | "status"> & {
  spec: {
    target: { agentRef: { name: string } };
    connectionRef: { name: string };
    filter?: string;
    from?: string[];
    reply?: { mode?: string };
  };
};

function parseModels(items: ModelResource[]): ModelConfig[] {
  return items
    .map(({ metadata, spec }) => ({
      name: metadata.name,
      provider: spec.provider,
      model: spec.model,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function groupTriggers(items: TriggerResource[]) {
  const groups = new Map<string, Trigger[]>();

  for (const { metadata, spec, status } of items) {
    const agent = spec.target.agentRef.name;
    const triggers = groups.get(agent) ?? [];
    const ready = status?.conditions?.find((c) => c.type === "Ready")?.status;
    triggers.push({
      name: metadata.name,
      connection: spec.connectionRef.name,
      filter: spec.filter ?? "",
      from: spec.from ?? ["member"],
      reply: spec.reply?.mode || "Connection default",
      readiness:
        ready === "True"
          ? "Ready"
          : ready === "False"
            ? "Not ready"
            : "Unknown",
    });
    groups.set(agent, triggers);
  }
  return groups;
}

function parseAgent(a: Resource, triggers: Trigger[] | null): Agent {
  const spec = a.spec.template?.inline;
  return {
    name: a.metadata.name,
    harness: a.spec.harnessRef?.name ?? "",
    local: a.metadata.labels?.["airohq.dev/local"] === "true",
    triggers,
    prompt: spec ? (spec.systemPrompt ?? "") : null,
    model: spec?.modelConfig?.name ?? "",
    skills: spec?.skills?.map((s) => s.name) ?? [],
    servers:
      spec?.tools?.flatMap((t) =>
        t.mcp?.server?.name
          ? [{ name: t.mcp.server.name, tools: t.mcp.tools ?? [] }]
          : [],
      ) ?? [],
    ready: !!a.status?.conditions?.some(
      (c) => c.type === "Ready" && c.status === "True",
    ),
  };
}

type Metadata = {
  name: string;
  annotations?: Record<string, string>;
  labels?: Record<string, string>;
  creationTimestamp?: string;
  resourceVersion?: string;
};
type Runtime = { metadata: Metadata; spec: Record<string, unknown> };
type ModelResource = Runtime & { spec: { provider: string; model: string } };
type Preset = {
  name: string;
  description: string;
  trigger: { filter?: string; message?: string; session?: { create?: string } };
};
type Connection = {
  metadata: Metadata;
  spec: { connectorRef: { name: string } };
  status?: { reply?: TriggerConnection["reply"] };
};
const tenantLabel = "capsule.clastix.io/tenant";
const triggerVersion = "triggers.airohq.dev/v1alpha1";
const platform = "/apis/airohq.dev/v1alpha1/";
const namespaces = "/api/v1/namespaces";
const paths = (project: string) => {
  const ns = "/namespaces/" + name(project) + "/";
  const base = "/apis/" + agentVersion + ns;
  return {
    agents: base + "agents",
    models: base + "modelconfigs",
    harnesses: base + "harnesses",
    triggers: "/apis/" + triggerVersion + ns + "triggers",
    mcps: "/apis/mcp.airohq.dev/v1alpha1" + ns + "mcps",
  };
};
function preferred(items: Runtime[], kind: string) {
  const defaults = items.filter(
    (i) => i.metadata.annotations?.["airohq.dev/default-" + kind] === "true",
  );
  return items.length === 1
    ? items[0]
    : defaults.sort((a, b) =>
        (b.metadata.creationTimestamp || "").localeCompare(
          a.metadata.creationTimestamp || "",
        ),
      )[0];
}
function choose(items: Runtime[], kind: string, requested?: string) {
  const picked = requested
    ? items.find((i) => i.metadata.name === requested)
    : preferred(items, kind);
  if (!picked)
    throw Error(
      requested
        ? "Unavailable " + kind + ": " + requested
        : "Choose a " + kind + " for this agent.",
    );
  return picked;
}
function chooseModel(models: Runtime[], requested?: string) {
  if (requested) return choose(models, "model", requested);
  const provider = (m: Runtime) =>
    m.metadata.labels?.["models.airohq.dev/provider"];
  const labeled = models.filter(provider);
  if (!labeled.length) return choose(models, "model");
  if (new Set(labeled.map(provider)).size > 1)
    throw Error("Choose a model provider for this agent.");
  return (
    labeled.find(
      (m) => m.metadata.annotations?.["models.airohq.dev/alias"] === "default",
    ) ?? choose(labeled, "model")
  );
}
function accepts(h: Runtime, m: Runtime) {
  const format = m.metadata.annotations?.["models.airohq.dev/api-format"];
  const formats = h.metadata.annotations?.["models.airohq.dev/api-formats"]
    ?.split(",")
    .map((f) => f.trim())
    .filter(Boolean);
  return !format || !formats?.length || formats.includes(format);
}
async function projects(k: Cluster, tenant: string) {
  const result = await k.json(
    namespaces +
      "?labelSelector=" +
      encodeURIComponent(tenantLabel + "=" + name(tenant)),
  );
  return result.items.map((x: Runtime) => x.metadata.name).sort() as string[];
}
async function snapshot(k: Cluster, scope: Scope) {
  const p = paths(scope.project);
  const [agents, triggers] = await Promise.all([
    k.list(p.agents),
    k.list(p.triggers).catch(() => null),
  ]);
  k.signal.throwIfAborted();
  const groups = triggers ? groupTriggers(triggers.items ?? []) : null;
  return (agents.items ?? []).map((a: Resource) =>
    parseAgent(a, groups ? (groups.get(a.metadata.name) ?? []) : null),
  ) as Agent[];
}

async function serverNames(k: Cluster, project: string): Promise<string[]> {
  const list = await k.list(paths(project).mcps);
  return (list.items ?? []).map((m: Runtime) => m.metadata.name);
}

// Only allow read operations on the subscription channel.
async function readSnapshot(k: Cluster, a: WatchAction) {
  switch (a.op) {
    case "agents":
      return snapshot(k, a.scope);
    case "servers":
      return serverNames(k, a.scope.project);
    case "providers":
      return manageProviders(k, a);
    case "listConnections":
      return manageConnections(k, a);
    case "listMcps":
      return manageMcps(k, paths(a.scope.project).mcps, a);
    default:
      throw Error("Unsupported watch");
  }
}

// Relist all joined collections on the first change, stream end or expired version.
export async function watchResources(
  action: WatchAction,
  signal: AbortSignal,
  notify: (data: unknown, error?: string) => void,
) {
  const cfg = configuration();
  const scope =
    action.op === "providers" || action.op === "listConnections"
      ? { ...action.scope, project: cfg.project }
      : action.scope;
  const client = cfg.connect(scope, signal);
  if (
    action.op === "listMcps" &&
    (!scope.project ||
      !(await projects(client, scope.tenant)).includes(scope.project))
  )
    throw Error("Select a project in this tenant.");
  let last: string | undefined;
  while (!signal.aborted) {
    const round = new AbortController();
    const k = new Cluster(
      client.config,
      AbortSignal.any([signal, round.signal]),
    );
    let retry = 250;
    try {
      const data = await readSnapshot(k, action);
      signal.throwIfAborted();
      const next = JSON.stringify(data);
      if (last !== next) notify(data);
      last = next;
      if (!k.versions.size) throw Error("Missing Kubernetes resource version.");
      await Promise.race(
        [...k.versions].map(async ([path, version]) => {
          const params = new URLSearchParams({
            watch: "true",
            timeoutSeconds: "300",
            resourceVersion: version,
          });
          const response = await k.request(
            path + (path.includes("?") ? "&" : "?") + params,
            "GET",
            undefined,
            true,
          );
          await response.body?.getReader().read();
        }),
      );
    } catch (error) {
      if (signal.aborted) return;
      if ((error as { status?: number }).status !== 410) {
        notify(
          undefined,
          (error as Error).message + " Retrying automatically.",
        );
        last = undefined;
        retry = 5000;
      }
    } finally {
      round.abort();
    }
    await delay(retry, undefined, { signal });
  }
}

async function connections(k: Cluster, tenant: string) {
  const [list, definitions] = await Promise.all([
    k.json(
      platform +
        "connections?labelSelector=" +
        encodeURIComponent("airohq.dev/tenant=" + name(tenant)),
    ),
    k.json(platform + "connectors").catch(() => null),
  ]);
  const presets = new Map<string, Preset[]>();
  for (const c of definitions?.items ?? [])
    presets.set(c.metadata.name, c.status?.presets ?? []);
  return (list.items as Connection[]).map((c) => ({
    name: c.metadata.name,
    reply: c.status?.reply,
    presets: presets.get(c.spec.connectorRef.name) ?? [],
  }));
}

export async function execute(
  a: Action,
  signal: AbortSignal,
  emit: (event: ChatEvent) => void = () => {},
) {
  let cfg = configuration();
  if (a.op === "accounts") return cfg.account;
  if (a.op === "switch") {
    if (a.kind === "project") {
      const k = cfg.connect(
        {
          account: cfg.account.current,
          tenant: cfg.tenants.current,
          project: cfg.project,
        },
        signal,
      );
      if (!(await projects(k, cfg.tenants.current)).includes(a.name))
        throw Error("Project unavailable");
    } else if (a.kind !== "tenant" && a.kind !== "account")
      throw Error("Invalid selection");
    return cfg.select(a.kind, a.name);
  }
  if (a.op === "load") {
    if (a.account && cfg.account.current !== a.account) {
      cfg.select("account", a.account);
      cfg = configuration();
    }
    const w: Workspace = {
      account: cfg.account,
      tenant: cfg.tenants,
      project: { names: [], current: "" },
      agents: [],
      models: null,
      harnesses: null,
      servers: [],
      warning: "",
    };
    if (!cfg.account.current) return w;
    try {
      const scope = {
        account: cfg.account.current,
        tenant: cfg.tenants.current,
        project: cfg.project,
      };
      const k = cfg.connect(scope, signal);
      w.project.names = await projects(k, scope.tenant);
      if (!w.project.names.includes(scope.project))
        throw Error("Select a project to continue.");
      w.project.current = scope.project;
      const p = paths(scope.project);
      const [agents, mcps, models, harnesses] = await Promise.all([
        snapshot(k, scope),
        serverNames(k, scope.project).catch((e) => {
          w.warning = e.message;
          return null;
        }),
        k.json(p.models).catch(() => null),
        k.json(p.harnesses).catch(() => null),
      ]);
      w.agents = agents;
      w.servers = mcps ?? [];
      if (harnesses) {
        const items: Runtime[] = harnesses.items ?? [];
        const selected = preferred(items, "harness");
        w.harnesses = items.map((h) => ({
          name: h.metadata.name,
          kind:
            ["claude", "codex", "kagent"].find((key) => h.spec[key]) ??
            h.metadata.name,
          preferred: h === selected,
          byo: !!h.spec.byo,
          models: (models?.items ?? [])
            .filter((m: Runtime) => accepts(h, m))
            .map((m: Runtime) => m.metadata.name),
        }));
      }
      w.models = models ? parseModels(models.items ?? []) : null;
    } catch (e) {
      w.warning = (e as Error).message;
    }
    signal.throwIfAborted();
    return w;
  }
  switch (a.op) {
    case "listConnections":
    case "updateConnection":
    case "createConnection":
    case "installConnection":
    case "deleteConnection":
      return manageConnections(
        cfg.connect({ ...a.scope, project: cfg.project }, signal),
        a,
      );
    case "providers":
    case "updateProvider":
    case "createProvider":
    case "setupProvider":
    case "deleteProvider":
      return manageProviders(
        cfg.connect({ ...a.scope, project: cfg.project }, signal),
        a,
      );
  }
  const k = cfg.connect(a.scope, signal);
  const { project, tenant } = a.scope;
  switch (a.op) {
    case "listMcps":
    case "createMcp":
    case "updateMcp":
    case "deleteMcp":
      if (!project || !(await projects(k, tenant)).includes(project))
        throw Error("Select a project in this tenant.");
      return manageMcps(k, paths(project).mcps, a);
  }
  if (a.op === "project") {
    await k.json(namespaces, "POST", {
      apiVersion: "v1",
      kind: "Namespace",
      metadata: { name: name(a.name), labels: { [tenantLabel]: tenant } },
    });
    return cfg.select("project", a.name);
  }
  if (a.op === "connections")
    return (await connections(k, tenant)).map((c) => ({
      ...c,
      presets: c.presets.map(({ name, description }) => ({
        name,
        description,
      })),
    }));
  if (a.op === "servers") return serverNames(k, project);
  if (a.op === "agents") return snapshot(k, a.scope);
  const p = paths(project);
  if (a.op === "importAgent") {
    await k.json(p.agents, "POST", agentManifest(a.manifest));
    return;
  }
  const agent = name(a.agent),
    url = p.agents + "/" + agent;
  switch (a.op) {
    case "exportAgent":
      return agentManifest(await k.json(url));
    case "createTrigger": {
      if (!!a.preset === !!a.filter.trim())
        throw Error("Choose one event preset or enter a custom filter.");
      const connection = (await connections(k, tenant)).find(
        (c) => c.name === a.connection,
      );
      if (!connection) throw Error("Connection unavailable");
      const preset = a.preset
        ? connection.presets.find((x) => x.name === a.preset)?.trigger
        : { filter: a.filter.trim() };
      if (!preset) throw Error("Event preset unavailable");
      if (
        a.reply &&
        a.reply !== "none" &&
        connection.reply?.modes.length &&
        !connection.reply.modes.includes(a.reply)
      )
        throw Error("Reply mode unavailable");
      await k.json(p.triggers, "POST", {
        apiVersion: triggerVersion,
        kind: "Trigger",
        metadata: { name: name(a.name) },
        spec: {
          connectionRef: { name: connection.name },
          target: { agentRef: { name: agent } },
          filter: preset.filter,
          message: preset.message,
          session: preset.session?.create
            ? { create: preset.session.create }
            : undefined,
          reply: a.reply ? { mode: a.reply } : undefined,
        },
      });
      return;
    }
    case "deleteTrigger": {
      const path = p.triggers + "/" + name(a.name);
      const t = await k.json(path);
      if (t.spec.target.agentRef.name !== agent)
        throw Error("This trigger no longer targets the selected agent.");
      await k.json(path, "DELETE", {
        apiVersion: "v1",
        kind: "DeleteOptions",
        preconditions: {
          uid: t.metadata.uid,
          resourceVersion: t.metadata.resourceVersion,
        },
      });
      return;
    }
    case "create": {
      const hs: Runtime[] = (await k.json(p.harnesses)).items;
      const available = a.harness ? [choose(hs, "harness", a.harness)] : hs;
      const preferred =
        !a.model && available.some((h) => h.spec.byo)
          ? choose(available, "harness", a.harness)
          : undefined;
      const candidates = preferred ? [preferred] : available;
      const m = preferred?.spec.byo
        ? undefined
        : chooseModel(
            ((await k.json(p.models)).items as Runtime[]).filter((m) =>
              candidates.some((h) => accepts(h, m)),
            ),
            a.model,
          );
      const h = choose(
        candidates.filter((h) => !m || accepts(h, m)),
        "harness",
        a.harness,
      );
      await k.json(p.agents, "POST", {
        apiVersion: agentVersion,
        kind: "Agent",
        metadata: { name: agent },
        spec: {
          harnessRef: { name: h.metadata.name },
          template: {
            inline: {
              systemPrompt: a.prompt,
              modelConfig: m ? { name: m.metadata.name } : undefined,
            },
          },
        },
      });
      return;
    }
    case "update":
    case "setMcpTools":
    case "tool": {
      const current = await k.json(url);
      const inline = current.spec.template.inline;
      if (!inline) throw Error("External templates are read-only");
      const metadata: {
        resourceVersion: string;
        annotations?: Record<string, string | null>;
      } = { resourceVersion: current.metadata.resourceVersion };
      const patch: Record<string, unknown> = {};
      if (a.op === "update") {
        if (a.prompt !== undefined) patch.systemPrompt = a.prompt;
        if (a.harness || a.model) {
          if (
            a.harness &&
            current.metadata.labels?.["airohq.dev/local"] === "true"
          )
            throw Error("Local agents must keep their relay harness.");
          const harness = a.harness || current.spec.harnessRef.name;
          const model = a.model || inline.modelConfig?.name;
          const [h, m] = await Promise.all([
            k.json(p.harnesses + "/" + name(harness)),
            model ? k.json(p.models + "/" + name(model)) : undefined,
          ]);
          if (!m && !h.spec.byo)
            throw Error("Choose a model for this harness.");
          if (m && !accepts(h, m))
            throw Error("This harness does not support the selected model.");
          if (a.model) patch.modelConfig = { name: a.model, namespace: null };
        }
      } else if (a.op === "tool" && a.kind === "skill") {
        const skills = inline.skills ?? [];
        const key = "airohq.dev/skill-versions";
        const versions = JSON.parse(
          current.metadata.annotations?.[key] || "{}",
        );
        if (a.add) {
          const { entry, version } = await resolveSkill(a.value, signal);
          if (skills.some((s: Metadata) => s.name === entry.name))
            throw Error("Skill already added");
          patch.skills = [...skills, entry];
          if (version) versions[entry.name] = version;
        } else {
          patch.skills = skills.filter((s: Metadata) => s.name !== a.value);
          delete versions[a.value];
        }
        metadata.annotations = {
          [key]: Object.keys(versions).length ? JSON.stringify(versions) : null,
        };
      } else if (a.op === "setMcpTools" || a.kind === "mcp") {
        const tools: AgentTool[] = inline.tools ?? [];
        const server = { kind: "RemoteMCPServer", name: name(a.value) };
        const matches = tools.filter((t) => t.mcp?.server.name === server.name);
        const binding = matches[0];
        const ref = binding?.mcp?.server;
        if (
          matches.length > 1 ||
          (ref?.kind && ref.kind !== server.kind) ||
          (ref?.namespace && ref.namespace !== project)
        )
          throw Error("This binding cannot be edited as a project MCP.");
        if (a.op === "tool") {
          if (a.add) throw Error("Choose tool access before adding an MCP.");
          patch.tools = tools.filter((t) => t !== binding);
        } else {
          if (
            JSON.stringify(binding ? (binding.mcp?.tools ?? []) : undefined) !==
            JSON.stringify(a.previous)
          )
            throw Error("MCP access changed. Reopen the dialog to review it.");
          if (
            a.tools !== null &&
            (!a.tools.length || a.tools.some((tool) => !tool.trim()))
          )
            throw Error("Select at least one tool or choose Allow all.");
          const mcp = {
            ...(binding?.mcp ?? { server }),
            tools: a.tools ?? undefined,
          };
          patch.tools = binding
            ? tools.map((t) => (t === binding ? { ...t, mcp } : t))
            : [...tools, { mcp }];
        }
      } else throw Error("Unsupported tool");
      await k.json(url, "PATCH", {
        metadata,
        spec: {
          harnessRef:
            a.op === "update" && a.harness ? { name: a.harness } : undefined,
          template: { inline: patch },
        },
      });
      return;
    }
    case "chat": {
      const deadline = Date.now() + 180000;
      let uid: string | undefined;
      for (;;) {
        const selected = await k.json(url);
        if (uid && selected.metadata.uid !== uid)
          throw Error("Agent replaced. Refresh before sending.");
        uid = selected.metadata.uid;
        const conditions = (selected.status?.conditions ?? []).filter(
          (c: { observedGeneration?: number }) =>
            c.observedGeneration === undefined ||
            c.observedGeneration === selected.metadata.generation,
        );
        const ready = conditions.find(
          (c: { type: string }) => c.type === "Ready",
        );
        if (ready?.status === "True") break;
        const failed = conditions.find(
          (c: { type: string; status: string }) =>
            c.type !== "Ready" && c.status === "False",
        );
        if (failed || Date.now() > deadline)
          throw Error(
            failed?.message || ready?.message || "Agent is not ready",
          );
        emit({ activity: "Waiting for agent readiness…" });
        await delay(1500, undefined, { signal });
      }
      return chat(k, a, emit);
    }
    case "cancelTask":
    case "sessions":
    case "history":
      return chat(k, a, emit);
    default:
      throw Error("Unknown action");
  }
}
