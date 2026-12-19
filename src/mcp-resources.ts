import type { McpAction, McpList, McpSpec } from "./api";
import { Cluster, name } from "./kube";
import {
  ref,
  readiness,
  checkRevision,
  remove,
  tenantConnections,
  type Resource,
} from "./connection-resources";

type Server = Resource & {
  spec: McpSpec;
  status?: { callers?: { agents: boolean; people: boolean } };
};

export async function manageMcps(
  k: Cluster,
  path: string,
  a: McpAction,
): Promise<McpList | void> {
  const { tenant, project } = a.scope;
  if (a.op === "listMcps") {
    const [{ items = [] }, connections]: [
      { items?: Server[] },
      Awaited<ReturnType<typeof tenantConnections>>,
    ] = await Promise.all([k.list(path), tenantConnections(k, tenant)]);
    return {
      items: items.map((item) => ({
        ...ref(item),
        connection: item.spec.connection,
        tools: item.spec.tools ?? [],
        resources: item.spec.resources ?? [],
        status: readiness(item),
        callers: item.status?.callers,
      })),
      connections: connections.map((c) => ({
        name: c.metadata.name,
        tools:
          c.status?.mcp?.tools?.map(({ name, description }) => ({
            name,
            description,
          })) ?? [],
      })),
    };
  }
  if (a.op === "deleteMcp") {
    const target = path + "/" + name(a.server.name);
    const current: Server = await k.json(target);
    checkRevision(current, a.server);
    return remove(k, target, current);
  }
  const connection = (await tenantConnections(k, tenant)).find(
    (c) => c.metadata.name === a.spec.connection,
  );
  if (!connection) throw Error("Choose a connection in this tenant.");
  const spec = {
    connection: connection.metadata.name,
    tools: a.spec.tools,
    resources: a.spec.resources,
  };
  if (a.op === "createMcp") {
    await k.json(path, "POST", {
      apiVersion: "mcp.airohq.dev/v1alpha1",
      kind: "MCP",
      metadata: { name: name(a.name), namespace: project },
      spec,
    });
    return;
  }
  const target = path + "/" + name(a.server.name);
  const current: Server = await k.json(target);
  checkRevision(current, a.server);
  await k.json(target, "PATCH", {
    metadata: { resourceVersion: current.metadata.resourceVersion },
    spec,
  });
}
