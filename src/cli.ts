import { spawn } from "node:child_process";
import type { Action, Agent, Choice, Workspace } from "./api";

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
function parseAgent(a: Resource): Agent {
  const spec = a.spec.template?.inline;
  return {
    name: a.metadata.name,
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

function command(args: string[], signal: AbortSignal, input = "") {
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
      child.stdout.setEncoding("utf8").on("data", (s) => (out += s));
      child.stderr.setEncoding("utf8").on("data", (s) => (err += s));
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
export async function execute(a: Action, signal: AbortSignal) {
  async function run(args: string[], input?: string) {
    const { ok, out, err } = await command(args, signal, input);
    if (!ok) throw Error(err.trim() || out.trim() || "Airo command failed");
    return out;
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
      const [agents, servers] = await Promise.all([
        run([...args, "agent", "list", "-o", "json"]),
        run([...args, "mcp", "list"]).catch((e) => {
          w.warning = e.message;
          return "";
        }),
      ]);
      w.agents = (JSON.parse(agents).items ?? []).map(parseAgent);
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
  if (a.op === "agents") {
    const raw = await run([
      ...args,
      "agent",
      "list",
      "-o",
      "json",
      "--request-timeout=12s",
    ]);
    return (JSON.parse(raw).items ?? []).map(parseAgent);
  }
  const agent = name(a.agent);
  switch (a.op) {
    case "create":
    case "update":
      await run(
        [
          ...args,
          "agent",
          a.op,
          agent,
          "--prompt-file",
          "-",
          ...(a.model ? ["--model", name(a.model)] : []),
          ...(a.harness ? ["--harness", name(a.harness)] : []),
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
