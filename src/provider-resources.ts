import { Cluster, name } from "./kube";
import type { Provider, ProviderAction } from "./api";

const version = "models.airohq.dev/v1alpha1";
const providers = "/apis/" + version + "/providers";
const tenantLabel = "airohq.dev/tenant";

type Resource = {
  metadata: {
    name: string;
    uid: string;
    generation: number;
    resourceVersion: string;
    labels?: Record<string, string>;
    ownerReferences?: { uid: string; controller?: boolean }[];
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
type ProviderResource = Resource & {
  spec: { type: string; baseURL?: string; credentialRef?: { name: string } };
  status?: { modelCount?: number; request?: string; audience?: string };
};

function ready(resource: Resource) {
  return resource.status?.conditions?.find(
    (c) =>
      c.type === "Ready" &&
      (c.observedGeneration === undefined ||
        c.observedGeneration === resource.metadata.generation),
  );
}

function parse(item: ProviderResource): Provider {
  const { metadata, spec, status } = item;
  const condition = ready(item);
  return {
    name: metadata.name,
    uid: metadata.uid,
    generation: metadata.generation,
    type: spec.type,
    baseURL: spec.baseURL,
    ready: condition?.status === "True",
    reason: condition?.reason,
    models: status?.modelCount ?? 0,
  };
}

export async function manageProviders(k: Cluster, a: ProviderAction) {
  const tenant = name(a.scope.tenant);
  const belongs = (item: Resource) =>
    item.metadata.labels?.[tenantLabel] === tenant;
  if (a.op === "providers") {
    const { items = [] }: { items?: ProviderResource[] } = await k.list(
      providers +
        "?labelSelector=" +
        encodeURIComponent(tenantLabel + "=" + tenant),
    );
    return items.filter(belongs).map(parse);
  }
  if (a.op === "createProvider" || a.op === "updateProvider") {
    if (!["Anthropic", "OpenAI", "OpenAICompatible", "Jev"].includes(a.type))
      throw Error("Unknown provider type.");
    if (a.type === "OpenAICompatible" && !a.baseURL)
      throw Error("Enter an HTTPS base URL.");
    if (a.baseURL) {
      const url = new URL(a.baseURL);
      if (
        !["Anthropic", "OpenAICompatible"].includes(a.type) ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||
        url.search ||
        url.hash
      )
        throw Error(
          "Use an HTTPS provider URL without credentials, query or fragment.",
        );
    }
  }
  if (a.op === "createProvider") {
    const prefix = tenant + "-";
    const id = name(a.name.startsWith(prefix) ? a.name : prefix + a.name);
    if (id.length > 63 || id.includes("."))
      throw Error(
        "Use a DNS label of at most 63 characters including the tenant prefix.",
      );
    await k.json(providers, "POST", {
      apiVersion: version,
      kind: "Provider",
      metadata: { name: id, labels: { [tenantLabel]: tenant } },
      spec: { type: a.type, baseURL: a.baseURL || undefined },
    });
    return;
  }
  const path = providers + "/" + name(a.provider.name);
  const item: ProviderResource = await k.json(path);
  const { metadata, status, spec } = item;
  if (
    !belongs(item) ||
    !metadata.resourceVersion ||
    !metadata.uid ||
    metadata.uid !== a.provider.uid ||
    metadata.generation !== a.provider.generation
  )
    throw Error("Provider changed. Reopen the item to check its details.");
  if (a.op === "updateProvider") {
    await k.json(path, "PATCH", {
      metadata: { resourceVersion: metadata.resourceVersion },
      spec: { type: a.type, baseURL: a.baseURL || null },
    });
    return;
  }
  if (a.op === "deleteProvider") {
    await k.json(path, "DELETE", {
      apiVersion: "v1",
      kind: "DeleteOptions",
      preconditions: {
        uid: metadata.uid,
        resourceVersion: metadata.resourceVersion,
      },
    });
    return;
  }

  // Bind the submission to the reconciled destination and the exact request revision.
  if (!a.apiKey.trim()) throw Error("Enter an API key.");
  const condition = ready(item);
  if (condition?.reason === "InvalidEndpoint")
    throw Error("Check the provider endpoint.");
  if (!condition || !status?.request || !status.audience)
    throw Error("Provider setup is pending. Try again in a moment.");
  const request: Resource & {
    spec: { audience: string; fields?: { name: string }[] };
  } = await k.json(
    "/apis/credentials.airohq.dev/v1alpha1/credentialrequests/" +
      name(status.request),
  );
  const { uid, resourceVersion, ownerReferences } = request.metadata;
  if (
    !belongs(request) ||
    !ready(request) ||
    !uid ||
    !resourceVersion ||
    request.spec.audience !== status.audience ||
    request.spec.fields?.length !== 1 ||
    request.spec.fields[0].name !== "apiKey" ||
    (spec.credentialRef
      ? spec.credentialRef.name !== status.request
      : !ownerReferences?.some(
          (ref) => ref.controller && ref.uid === metadata.uid,
        ))
  )
    throw Error(
      "Credential request does not match this provider or is still pending. Try again in a moment.",
    );
  const apiVersion = "submissions.airohq.dev/v1alpha1";
  try {
    await k
      .request("/apis/" + apiVersion + "/credentialsubmissions", "POST", {
        apiVersion,
        kind: "CredentialSubmission",
        spec: {
          requestRef: { name: status.request, uid, resourceVersion },
          values: { apiKey: a.apiKey },
        },
      })
      .then((res) => res.body?.cancel());
  } catch {
    // The server's diagnostics may echo credential input.
    throw Error(
      "Could not save the API key. Check your permissions and provider status, then try again.",
    );
  }
}
