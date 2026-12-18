import { spawn } from "node:child_process";
import type {
  Action,
  Agent,
  ChatEvent,
  Choice,
  ModelConfig,
  Trigger,
  TriggerConnection,
  Workspace,
} from "./api";

export function choices(table = ""): Choice {
  const names: string[] = [];
  let current = "";
  for (const row of table.trim().split(/\r?\n/).slice(1)) {
    const [first, second] = row.trim().split(/\s+/);
    if (first === "*") current = second;
    if (first) names.push(first === "*" ? second : first);
  }
  return { names, current };
}

type Resource = {
  metadata: { name: string };
  spec: {
    template?: {
      inline?: {
        systemPrompt?: string;
        modelConfig?: { name: string };
        skills?: { name: string }[];
        tools?: { mcp?: { server?: { name: string } } }[];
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

function parseModels(raw: string): ModelConfig[] {
  const items: {
    metadata: { name: string };
    spec: { provider: string; model: string };
  }[] = JSON.parse(raw).items ?? [];
  return items
    .map(({ metadata, spec }) => ({
      name: metadata.name,
      provider: spec.provider,
      model: spec.model,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function groupTriggers(raw: string) {
  const groups = new Map<string, Trigger[]>();
  const items: TriggerResource[] = JSON.parse(raw).items ?? [];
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
    triggers,
    prompt: spec ? (spec.systemPrompt ?? "") : null,
    model: spec?.modelConfig?.name ?? "",
    skills: spec?.skills?.map((s) => s.name) ?? [],
    servers:
      spec?.tools?.flatMap((t) =>
        t.mcp?.server?.name ? [t.mcp.server.name] : [],
      ) ?? [],
    ready: !!a.status?.conditions?.some(
      (c) => c.type === "Ready" && c.status === "True",
    ),
  };
}

function command(
  args: string[],
  signal: AbortSignal,
  input = "",
  onChat?: (event: ChatEvent) => void,
) {
  return new Promise<{ out: string; err: string; ok: boolean }>(
    (resolve, reject) => {
      const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
      if (process.platform === "darwin")
        env.PATH =
          (process.env.PATH ?? "/usr/bin:/bin") +
          ":/opt/homebrew/bin:/usr/local/bin";
      const child = spawn("airo", args, { env, signal, windowsHide: true });
      let out = "",
        err = "";
      child.stdout.setEncoding("utf8").on("data", (s: string) => {
        out += s;
        onChat?.({ delta: s });
      });
      // Plain airo chat writes tool summaries alongside diagnostics on stderr.
      // Only expose the tool name, never arguments or shell commands.
      let lineStart = 0;
      child.stderr.setEncoding("utf8").on("data", (s: string) => {
        err += s;
        if (!onChat) return;
        for (let end; (end = err.indexOf("\n", lineStart)) !== -1;) {
          const line = err.slice(lineStart, end);
          lineStart = end + 1;
          const tool = /^Used (a tool|[\w.:-]+)(?:\s|$)/.exec(line);
          if (tool) onChat({ activity: "Using " + tool[1] + "…" });
          else if (line.startsWith("Ran "))
            onChat({ activity: "Running a command…" });
        }
      });
      child.stdin.on("error", (e) => {
        if ((e as NodeJS.ErrnoException).code !== "EPIPE") reject(e);
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ out, err, ok: code === 0 }));
      child.stdin.end(input);
    },
  );
}

function name(value: string) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.startsWith("-") ||
    value.includes("\0")
  )
    throw Error("Invalid name");
  return value;
}
export async function execute(
  a: Action,
  signal: AbortSignal,
  onChat?: (event: ChatEvent) => void,
) {
  async function run(args: string[], input?: string) {
    const { ok, out, err } = await command(args, signal, input);
    if (!ok) throw Error(err.trim() || out.trim() || "Airo command failed");
    return out;
  }
  async function listAgents(args: string[], flags: string[] = []) {
    const [raw, groups] = await Promise.all([
      run([...args, "agent", "list", "-o", "json", ...flags]),
      run([...args, "trigger", "list", "-o", "json", "--request-timeout=12s"])
        .then(groupTriggers)
        .catch((error) => {
          if (signal.aborted) throw error;
          // Older CLIs and restricted projects can still list agents.
          return null;
        }),
    ]);
    const items: Resource[] = JSON.parse(raw).items ?? [];
    return items.map((a) =>
      parseAgent(a, groups ? (groups.get(a.metadata.name) ?? []) : null),
    );
  }
  if (a.op === "accounts") return choices(await run(["account", "list"]));
  if (a.op === "load") {
    if (
      a.account &&
      choices(await run(["account", "list"])).current !== a.account
    ) {
      await run(["account", "--", name(a.account)]);
    }
    const w: Workspace = {
      account: choices(),
      tenant: choices(),
      project: choices(),
      agents: [],
      models: null,
      servers: [],
      warning: "",
    };
    try {
      for (const kind of ["account", "tenant", "project"] as const) {
        w[kind] = choices(await run([kind, "list"]));
        if (!w[kind].current)
          throw Error(
            kind === "account"
              ? "Choose an account or run airo login in Terminal."
              : "Select a " + kind + " to continue.",
          );
      }
      const args = [
        "--account",
        w.account.current,
        "--tenant",
        w.tenant.current,
        "--project",
        w.project.current,
      ];
      const [agents, servers, models] = await Promise.all([
        listAgents(args),
        run([...args, "mcp", "list"]).catch((e) => {
          w.warning = e.message;
          return "";
        }),
        run([
          ...args,
          "modelconfig",
          "list",
          "-o",
          "json",
          "--request-timeout=12s",
        ])
          .then(parseModels)
          .catch((error) => {
            if (signal.aborted) throw error;
            return null;
          }),
      ]);
      w.models = models;
      w.agents = agents;
      w.servers = choices(servers).names;
    } catch (e) {
      if (signal.aborted) throw e;
      w.warning = (e as Error).message;
    }
    return w;
  }
  if (a.op === "switch") {
    if (!["account", "tenant", "project"].includes(a.kind))
      throw Error("Invalid selector");
    await run([a.kind, "--", name(a.name)]);
    return;
  }
  const args = [
    "--account",
    name(a.scope.account),
    "--tenant",
    name(a.scope.tenant),
  ];
  if (a.op === "project") {
    await run([...args, "project", "create", name(a.name)]);
    await run(["project", "--", a.name]);
    return;
  }
  args.push("--project", name(a.scope.project));
  if (a.op === "connections") {
    const list = (kind: string) =>
      run([...args, kind, "list", "-o", "json", "--request-timeout=12s"]);
    const [connections, connectors] = await Promise.all([
      list("connection"),
      list("connector").catch((error) => {
        if (signal.aborted) throw error;
        return "{}"; // Custom filters work without access to connector presets.
      }),
    ]);
    const presets = new Map<string, TriggerConnection["presets"]>();
    for (const item of JSON.parse(connectors).items ?? []) {
      presets.set(
        item.metadata.name,
        (item.status?.presets ?? []).map(
          ({ name, description }: TriggerConnection["presets"][number]) => ({
            name,
            description,
          }),
        ),
      );
    }
    const options: TriggerConnection[] = [];
    for (const item of JSON.parse(connections).items ?? []) {
      options.push({
        name: item.metadata.name,
        presets: presets.get(item.spec.connectorRef.name) ?? [],
        reply: item.status?.reply,
      });
    }
    return options;
  }
  if (a.op === "agents") return listAgents(args, ["--request-timeout=12s"]);
  const agent = name(a.agent);
  switch (a.op) {
    case "deleteTrigger": {
      const trigger = name(a.name);
      const raw = await run([...args, "trigger", "get", trigger, "-o", "json"]);
      const resource: TriggerResource = JSON.parse(raw);
      if (resource.spec.target.agentRef.name !== agent)
        throw Error("This trigger no longer targets the selected agent.");
      await run([...args, "trigger", "delete", trigger]);
      return;
    }
    case "createTrigger":
      if (!!a.preset === !!a.filter.trim() || a.preset.includes(","))
        throw Error("Choose one event preset or enter a custom filter.");
      await run([
        ...args,
        "trigger",
        "create",
        name(a.name),
        "--agent",
        agent,
        "--connection",
        name(a.connection),
        ...(a.preset
          ? ["--on", name(a.preset)]
          : ["--filter=" + a.filter.trim()]),
        ...(a.reply ? ["--reply", name(a.reply)] : []),
        "--wait=false",
      ]);
      return;
    case "create":
    case "update":
      if (a.prompt === undefined && !a.model)
        throw Error("No settings to update");
      await run(
        [
          ...args,
          "agent",
          a.op,
          agent,
          ...(a.prompt !== undefined ? ["--prompt-file", "-"] : []),
          ...(a.model ? ["--model", name(a.model)] : []),
          ...(a.op === "create" && a.harness
            ? ["--harness", name(a.harness)]
            : []),
        ],
        a.prompt,
      );
      return;
    case "tool":
      if (a.kind !== "skill" && a.kind !== "mcp") throw Error("Invalid tool");
      await run([
        ...args,
        "agent",
        a.kind,
        a.add ? "add" : "remove",
        "-a",
        agent,
        "--",
        name(a.value),
      ]);
      return;
    case "sessions":
      return (
        JSON.parse(
          await run([...args, "session", "list", "-a", agent, "-o", "json"]),
        ) ?? []
      );
    case "history":
      return (
        JSON.parse(
          await run([
            ...args,
            "session",
            "view",
            name(a.id),
            "-a",
            agent,
            "-o",
            "json",
          ]),
        ).turns ?? []
      ).flatMap((t: { messages?: unknown[] }) => t.messages ?? []);
    case "chat": {
      const { out, err, ok } = await command(
        [
          ...args,
          "chat",
          "-a",
          agent,
          ...(a.id ? ["--resume", name(a.id)] : []),
          "--",
          a.text,
        ],
        signal,
        "",
        onChat,
      );
      return {
        output: out,
        error: ok ? "" : err || out || "Chat failed",
        id: a.id || err.match(/^airo chat .* -r (\S+)/m)?.[1],
      };
    }
    default:
      throw Error("Unknown action");
  }
}
