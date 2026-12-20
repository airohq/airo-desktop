import { parseDocument, stringify } from "yaml";

export const apiVersion = "api.kagent.dev/v1alpha3";

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Rebuild the envelope on both sides of IPC. Never replay a source namespace,
// owner reference, last-applied annotation, status or additional resources.
export function agentManifest(value: unknown) {
  if (
    !object(value) ||
    value.kind !== "Agent" ||
    value.apiVersion !== apiVersion ||
    !object(value.metadata) ||
    typeof value.metadata.name !== "string" ||
    !object(value.spec) ||
    !object(value.spec.template) ||
    !(object(value.spec.template.inline) || object(value.spec.template.ref))
  )
    throw Error("Choose a single " + apiVersion + " Agent manifest.");
  const name = value.metadata.name;
  if (!validAgentName(name)) throw Error("Invalid agent name in manifest.");
  return { apiVersion, kind: "Agent", metadata: { name }, spec: value.spec };
}

export function validAgentName(name: string) {
  return (
    name.length <= 253 &&
    name
      .split(".")
      .every((part) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part))
  );
}

export type AgentManifest = ReturnType<typeof agentManifest>;

export function dependencies({ spec }: AgentManifest) {
  const name = (ref: unknown) =>
    object(ref) && typeof ref.name === "string" ? ref.name : "";
  const template = object(spec.template) ? spec.template : {};
  const inline = object(template.inline) ? template.inline : {};
  const servers = Array.isArray(inline.tools)
    ? inline.tools.map((tool) => name(tool?.mcp?.server)).filter(Boolean)
    : [];
  return {
    Harness: name(spec.harnessRef),
    Model: name(inline.modelConfig),
    Template: name(template.ref),
    Skills: Array.isArray(inline.skills)
      ? inline.skills.map(name).filter(Boolean).join(", ")
      : "",
    "MCP servers": servers.join(", "),
    servers,
  };
}

export function manifestYaml(value: AgentManifest | AgentManifest["spec"]) {
  // Quote ambiguous strings for Kubernetes clients that still read YAML 1.1.
  return stringify(value, { compat: "yaml-1.1", lineWidth: 0 });
}

export function readManifest(text: string, filename: string) {
  const json = filename.toLowerCase().endsWith(".json");
  let value: unknown;
  try {
    if (json) value = JSON.parse(text);
    else {
      const doc = parseDocument(text, { prettyErrors: false });
      if (doc.errors.length || doc.warnings.length)
        throw doc.errors[0] ?? doc.warnings[0];
      value = doc.toJS({ maxAliasCount: 0 });
    }
  } catch {
    throw Error(
      json
        ? "Invalid JSON. Choose an exported agent file."
        : "Invalid YAML. Choose one agent document without aliases or custom tags.",
    );
  }
  return agentManifest(value);
}
