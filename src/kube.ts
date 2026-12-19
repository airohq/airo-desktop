import {
  KubeConfig,
  RequestContext,
  HttpMethod,
} from "@kubernetes/client-node";
import { fetch } from "undici";
import { parseDocument } from "yaml";
import { delimiter, join } from "node:path";
import { homedir } from "node:os";
import {
  readFileSync,
  existsSync,
  realpathSync,
  renameSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import type { Scope } from "./api";

if (process.platform === "darwin")
  process.env.PATH =
    (process.env.PATH || "/usr/bin:/bin") + ":/opt/homebrew/bin:/usr/local/bin";

type Extension = { name: string; extension: string };
type Entry = {
  name: string;
  context: {
    user: string;
    cluster: string;
    namespace?: string;
    extensions?: Extension[];
  };
};
const tenantKey = "airohq.dev/tenant",
  lastKey = "airohq.dev/last-context";
const tenant = (c?: Entry) =>
  c?.context.extensions?.find((x) => x.name === tenantKey)?.extension || "";
const unique = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort();

// The Kubernetes client drops extension fields when exporting. Edit only the
// selected YAML nodes, preserving unrelated contexts, plugins and comments.
export function configuration() {
  const paths = (process.env.KUBECONFIG || join(homedir(), ".kube", "config"))
    .split(delimiter)
    .filter((p) => p && existsSync(p))
    .map((real) => realpathSync(real));
  const files = [...new Set(paths)].map((path) => {
    const raw = readFileSync(path, "utf8"),
      doc = parseDocument(raw);
    if (doc.errors.length) throw Error("Invalid kubeconfig in " + path);
    const data = doc.toJS();
    return {
      path,
      raw,
      doc,
      contexts: (data?.contexts ?? []) as Entry[],
      users: (data?.users ?? []) as {
        name: string;
        user: { extensions?: Extension[] };
      }[],
      current: data?.["current-context"] as string | undefined,
    };
  });
  const primary = files.find((f) => f.current) || files[0];
  const all = files.flatMap((f) => f.contexts);
  const contexts = all.filter(
    (c, i) => all.findIndex((v) => v.name === c.name) === i && tenant(c),
  );
  const current = contexts.find((c) => c.name === primary?.current);
  const account = {
    names: unique(contexts.map((c) => c.context.user)),
    current: current?.context.user || "",
  };
  const tenants = {
    names: unique(
      contexts.filter((c) => c.context.user === account.current).map(tenant),
    ),
    current: tenant(current),
  };
  const project = current?.context.namespace || "";
  function select(kind: keyof Scope, value: string) {
    const user = kind === "account" ? value : account.current;
    const owner = files.find((f) => f.users.some((u) => u.name === user));
    if (!owner) throw Error("Unknown account");
    const index = owner.users.findIndex((u) => u.name === user);
    const extensions = owner.users[index].user.extensions || [];
    const last = extensions.find((e) => e.name === lastKey);
    const choices = contexts.filter((c) => c.context.user === user);
    const next =
      kind === "account"
        ? choices.find((c) => c.name === last?.extension) || choices[0]
        : kind === "tenant"
          ? choices.find((c) => tenant(c) === value)
          : current;
    if (!next) throw Error("Unknown context");
    const source = files.find((f) => f.contexts.includes(next))!;
    const changed = new Set<typeof source>();
    if (kind === "project") {
      source.doc.setIn(
        ["contexts", source.contexts.indexOf(next), "context", "namespace"],
        value,
      );
      changed.add(source);
    }
    if (primary.current !== next.name) {
      primary.doc.set("current-context", next.name);
      changed.add(primary);
    }
    if (last?.extension !== next.name) {
      const key = ["users", index, "user", "extensions"];
      if (last)
        owner.doc.setIn(
          [...key, extensions.indexOf(last), "extension"],
          next.name,
        );
      else
        owner.doc.setIn(key, [
          ...extensions,
          { name: lastKey, extension: next.name },
        ]);
      changed.add(owner);
    }
    for (const f of changed) {
      const lock = f.path + ".lock";
      writeFileSync(lock, f.doc.toString({ lineWidth: 0 }), {
        mode: 0o600,
        flag: "wx",
      });
      try {
        if (readFileSync(f.path, "utf8") !== f.raw)
          throw Error("Kubeconfig changed. Refresh and retry.");
        renameSync(lock, f.path);
      } catch (error) {
        unlinkSync(lock);
        throw error;
      }
    }
  }
  function connect(scope: Scope, signal: AbortSignal) {
    if (
      !current ||
      scope.account !== account.current ||
      scope.tenant !== tenants.current ||
      scope.project !== project
    )
      throw Error("Workspace changed. Refresh to continue.");
    const config = new KubeConfig();
    // Resolve relative certificate paths per file. KUBECONFIG uses the
    // first entry for a name, even when later files define the same name.
    for (const file of files) {
      const part = new KubeConfig();
      part.loadFromFile(file.path);
      for (const cluster of part.getClusters())
        if (!config.getCluster(cluster.name)) config.addCluster(cluster);
      for (const user of part.getUsers())
        if (!config.getUser(user.name)) config.addUser(user);
      for (const context of part.getContexts())
        if (!config.getContextObject(context.name)) config.addContext(context);
    }
    config.setCurrentContext(current.name);
    config.loadExecCredentialPluginPolicyFromKuberc();
    return new Cluster(config, signal);
  }
  return { account, tenants, project, select, connect };
}

export function name(s: string) {
  if (
    typeof s !== "string" ||
    !s ||
    s.length > 253 ||
    !s.split(".").every((x) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(x))
  )
    throw Error("Invalid Kubernetes resource name");
  return s;
}

export class Cluster {
  constructor(
    readonly config: KubeConfig,
    readonly signal: AbortSignal,
  ) {}
  get server() {
    return this.config.getCurrentCluster()!.server.replace(/\/$/, "");
  }
  async auth() {
    const ctx = new RequestContext(this.server, HttpMethod.GET);
    try {
      await this.config.applySecurityAuthentication(ctx);
    } catch {
      // Exec plugins may include credential material in stderr.
      throw Error(
        "Kubernetes authentication failed. Check kubeconfig and run airo login if needed.",
      );
    }
    return ctx;
  }
  async request(path: string, method = "GET", body?: unknown, watch = false) {
    const ctx = await this.auth();
    const dispatcher = ctx.getDispatcher();
    const res = await fetch(this.server + path, {
      method,
      signal: watch
        ? this.signal
        : AbortSignal.any([this.signal, AbortSignal.timeout(20000)]),
      dispatcher,
      redirect: "error",
      headers: {
        ...ctx.getHeaders(),
        Accept: "application/json",
        "Content-Type":
          method === "PATCH"
            ? "application/merge-patch+json"
            : "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).finally(() => {
      void dispatcher?.close();
    });
    if (!res.ok) {
      const error = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      throw Object.assign(Error(error.message || res.statusText), {
        status: res.status,
      });
    }
    return res;
  }
  // Keep the exact selector and resource version for each list in a snapshot.
  readonly versions = new Map<string, string>();
  async list(path: string) {
    const result = await this.json(path);
    if (result.metadata?.resourceVersion)
      this.versions.set(path, result.metadata.resourceVersion);
    return result;
  }
  async json(path: string, method = "GET", body?: unknown): Promise<any> {
    const res = await this.request(path, method, body);
    return res.status === 204 ? undefined : res.json();
  }
}
