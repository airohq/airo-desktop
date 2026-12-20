import { shell } from "electron";
import { Cluster, name } from "./kube";
import type {
  ConnectionAction,
  ConnectionList,
  ResourceRef,
  McpTool,
} from "./api";

const version = "airohq.dev/v1alpha1";
const base = "/apis/" + version + "/";
const path = base + "connections";
const label = "airohq.dev/tenant";

export type Resource = {
  metadata: ResourceRef & {
    resourceVersion: string;
    labels?: Record<string, string>;
  };
  status?: {
    conditions?: {
      type: string;
      status: string;
      reason?: string;
      observedGeneration?: number;
    }[];
  };
};
type Connection = Resource & {
  spec: {
    connectorRef: { name: string };
    slack?: { teamID?: string };
    cloudevents?: { tokenSecretRef: { name: string } };
  };
  status?: {
    account?: { name: string };
    mcp?: { tools?: McpTool[] };
    install?: { url: string };
    webhook?: { url: string };
  };
};

export function ref({ metadata: { name, uid, generation } }: Resource) {
  return { name, uid, generation };
}
export function readiness(item: Resource) {
  const condition = item.status?.conditions?.find(
    (c) =>
      c.type === "Ready" &&
      (c.observedGeneration === undefined ||
        c.observedGeneration === item.metadata.generation),
  );
  return condition?.status === "True"
    ? "Ready"
    : condition?.reason || "Pending";
}
export function checkRevision(item: Resource, expected: ResourceRef) {
  const m = item.metadata;
  if (
    !m.uid ||
    !m.resourceVersion ||
    m.uid !== expected.uid ||
    m.generation !== expected.generation
  )
    throw Error("Resource changed. Reopen the item to check its details.");
}
export async function remove(
  k: Cluster,
  path: string,
  { metadata: { uid, resourceVersion } }: Resource,
) {
  await k.json(path, "DELETE", {
    apiVersion: "v1",
    kind: "DeleteOptions",
    preconditions: { uid, resourceVersion },
  });
}
function installLink(item: Connection) {
  const url = item.status?.install?.url;
  if (!url || !URL.canParse(url) || readiness(item) === "ConnectorNotReady")
    return;
  const link = new URL(url);
  if (link.protocol === "https:" && !link.username && !link.password)
    return link;
}
export async function tenantConnections(k: Cluster, tenant: string) {
  const { items = [] }: { items?: Connection[] } = await k.list(
    path + "?labelSelector=" + encodeURIComponent(label + "=" + name(tenant)),
  );
  return items.filter((c) => c.metadata.labels?.[label] === tenant);
}
async function connectors(k: Cluster) {
  const {
    items = [],
  }: {
    items?: {
      metadata: { name: string };
      spec: { type: string; description?: string };
    }[];
  } = await k.list(base + "connectors");
  return items.map(({ metadata, spec }) => ({
    name: metadata.name,
    type: spec.type,
    description: spec.description,
  }));
}
export async function manageConnections(
  k: Cluster,
  a: ConnectionAction,
): Promise<ConnectionList | void> {
  const tenant = name(a.scope.tenant);
  if (a.op === "listConnections") {
    const [list, definitions] = await Promise.all([
      tenantConnections(k, tenant),
      connectors(k).catch(() => null),
    ]);
    return {
      connectors: definitions,
      items: list.map((c) => ({
        ...ref(c),
        connector: c.spec.connectorRef.name,
        teamID: c.spec.slack?.teamID,
        tokenSecret: c.spec.cloudevents?.tokenSecretRef.name,
        account: c.status?.account?.name,
        status: readiness(c),
        installHost: installLink(c)?.host,
        webhook: c.status?.webhook?.url,
      })),
    };
  }
  if (a.op === "createConnection") {
    const prefix = tenant + "-";
    const id = name(a.name.startsWith(prefix) ? a.name : prefix + a.name);
    if (!a.name || id.length > 242)
      throw Error(
        "Enter a connection name of at most 242 characters including the tenant prefix.",
      );
    const connector = (await connectors(k)).find((c) => c.name === a.connector);
    if (!connector)
      throw Error("Connector unavailable. Try again in a moment.");
    await k.json(path, "POST", {
      apiVersion: version,
      kind: "Connection",
      metadata: { name: id, labels: { [label]: tenant } },
      spec: {
        connectorRef: { name: connector.name },
        cloudevents:
          connector.type === "cloudevents"
            ? { tokenSecretRef: { name: name(a.tokenSecret) } }
            : undefined,
        slack:
          connector.type === "slack" && a.teamID
            ? { teamID: a.teamID }
            : undefined,
      },
    });
    return;
  }
  const target = path + "/" + name(a.connection.name);
  const current: Connection = await k.json(target);
  if (current.metadata.labels?.[label] !== tenant)
    throw Error("Connection unavailable in this tenant.");
  checkRevision(current, a.connection);
  if (a.op === "deleteConnection") return remove(k, target, current);
  if (a.op === "updateConnection") {
    const connector = (await connectors(k)).find(
      (c) => c.name === current.spec.connectorRef.name,
    );
    if (connector?.type !== "slack" && connector?.type !== "cloudevents")
      throw Error("No editable settings for this connector.");
    await k.json(target, "PATCH", {
      metadata: { resourceVersion: current.metadata.resourceVersion },
      spec:
        connector.type === "slack"
          ? { slack: { teamID: a.teamID || null } }
          : { cloudevents: { tokenSecretRef: { name: name(a.tokenSecret) } } },
    });
    return;
  }
  const link = installLink(current);
  if (!link || link.host !== a.connection.installHost)
    throw Error("Install link unavailable. Try again in a moment.");
  await shell.openExternal(link.href);
}
