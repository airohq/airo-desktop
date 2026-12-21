export type Choice = { current: string; names: string[] };
export type Scope = { account: string; tenant: string; project: string };
export type TenantScope = Pick<Scope, "account" | "tenant">;
export type Provider = {
  name: string;
  uid: string;
  generation: number;
  type: string;
  baseURL?: string;
  ready: boolean;
  reason?: string;
  models: number;
};
export type ProviderAction = { scope: TenantScope } & (
  | { op: "providers" }
  | { op: "createProvider"; name: string; type: string; baseURL: string }
  | { op: "updateProvider"; provider: Provider; type: string; baseURL: string }
  | { op: "setupProvider"; provider: Provider; apiKey: string }
  | { op: "deleteProvider"; provider: Provider }
);
export type TriggerConnection = {
  name: string;
  presets: { name: string; description: string }[];
  reply?: { modes: string[]; default: string };
};
export type Trigger = {
  name: string;
  connection: string;
  filter: string;
  from: string[];
  reply: string;
  readiness: "Ready" | "Not ready" | "Unknown";
};
export type Agent = {
  triggers: Trigger[] | null;
  name: string;
  prompt: string | null;
  harness: string;
  local: boolean;
  model: string;
  skills: string[];
  servers: { name: string; tools: string[] }[];
  ready: boolean;
};
export type ModelConfig = { name: string; provider: string; model: string };
export type Harness = {
  name: string;
  kind: string;
  preferred: boolean;
  byo: boolean;
  models: string[];
};
export type Workspace = {
  harnesses: Harness[] | null;
  models: ModelConfig[] | null;
  account: Choice;
  tenant: Choice;
  project: Choice;
  agents: Agent[];
  servers: string[];
  warning: string;
};
export type Session = {
  id: string;
  state?: string;
  cancelTaskId?: string;
  firstPrompt?: string;
  lastActive?: string;
  started?: string;
};
export type Message = { thought?: string; from: string; text: string };
type Target = { scope: Scope; agent: string };
export type Action =
  | McpAction
  | ConnectionAction
  | ProviderAction
  | { op: "accounts" }
  | (Target & { op: "exportAgent" })
  | {
      op: "importAgent";
      scope: Scope;
      manifest: import("./manifest").AgentManifest;
    }
  | { op: "load"; account?: string }
  | { op: "connections"; scope: Scope }
  | { op: "servers"; scope: Scope }
  | { op: "agents"; scope: Scope }
  | { op: "switch"; kind: keyof Scope; name: string }
  | { op: "project"; scope: Scope; name: string }
  | (Target &
      (
        | {
            op: "create";
            prompt: string;
            model?: string;
            harness?: string;
          }
        | {
            op: "update";
            harness?: string;
            prompt?: string;
            model?: string;
          }
        | {
            op: "createTrigger";
            name: string;
            connection: string;
            preset: string;
            filter: string;
            reply: string;
          }
        | { op: "deleteTrigger"; name: string }
        | { op: "tool"; kind: "skill" | "mcp"; add: boolean; value: string }
        | {
            op: "setMcpTools";
            value: string;
            previous?: string[];
            tools: string[] | null;
          }
        | { op: "sessions" }
        | { op: "cancelTask"; taskId: string }
        | { op: "history"; id: string }
        | { op: "chat"; id?: string; text: string }
      ));
export type Reply = {
  thought?: string;
  id?: string;
  output: string;
  error: string;
};
export type Result<T extends Action> = T extends { op: "servers" }
  ? string[]
  : T extends { op: "listMcps" }
    ? McpList
    : T extends { op: "listConnections" }
      ? ConnectionList
      : T extends { op: "accounts" }
        ? Choice
        : T extends { op: "connections" }
          ? TriggerConnection[]
          : T extends { op: "sessions" }
            ? Session[]
            : T extends { op: "history" }
              ? Message[]
              : T extends { op: "chat" }
                ? Reply
                : T extends { op: "load" }
                  ? Workspace
                  : T extends { op: "agents" }
                    ? Agent[]
                    : T extends { op: "providers" }
                      ? Provider[]
                      : void;
export type ChatEvent =
  { thought: string } | { delta: string } | { activity: string };
export type WatchAction = Extract<
  Action,
  { op: "agents" | "providers" | "listConnections" | "listMcps" | "servers" }
>;
export type SettingsTarget = { scope: TenantScope; connection?: string };
export interface API {
  onImport(
    listener: (
      manifest: import("./manifest").AgentManifest | null,
      error?: string,
    ) => void,
  ): () => void;
  settingsTarget(): Promise<SettingsTarget | undefined>;
  settings(target?: SettingsTarget): void;
  onOpenConnection(listener: (name: string) => void): () => void;
  watch<T extends WatchAction>(
    action: T,
    listener: (items: Result<T>) => void,
    onError?: (message: string) => void,
  ): () => void;
  onChat(listener: (event: ChatEvent) => void): () => void;
  update(command: UpdateCommand): Promise<UpdateState | null>;
  onUpdate(listener: (state: UpdateState | "show") => void): () => void;
  request<T extends Action>(action: T): Promise<Result<T>>;
  stop(): void;
}
declare global {
  interface Window {
    airo: API;
  }
}

export type Channel = "stable" | "dev";
export type UpdateState = {
  current: string;
  manualMac: boolean;
  channel: Channel;
  automatic: boolean;
  status:
    | "idle"
    | "checking"
    | "current"
    | "available"
    | "downloading"
    | "opened"
    | "ready"
    | "installing"
    | "error";
  version?: string;
  percent?: number;
};
export type UpdateCommand =
  "state" | "check" | "download" | "install" | Channel | "enable" | "disable";

export type ResourceRef = { name: string; uid: string; generation: number };
export type ManagedConnection = ResourceRef & {
  connector: string;
  teamID?: string;
  tokenSecret?: string;
  account?: string;
  status: string;
  installHost?: string;
  webhook?: string;
};
export type ConnectionList = {
  items: ManagedConnection[];
  connectors: { name: string; type: string; description?: string }[] | null;
};
export type ConnectionAction = { scope: TenantScope } & (
  | { op: "listConnections" }
  | {
      op: "createConnection";
      name: string;
      connector: string;
      teamID: string;
      tokenSecret: string;
    }
  | {
      op: "updateConnection";
      connection: ManagedConnection;
      teamID: string;
      tokenSecret: string;
    }
  | {
      op: "installConnection" | "deleteConnection";
      connection: ManagedConnection;
    }
);

export type McpSpec = {
  connection: string;
  tools: string[];
  resources: string[];
};
export type ManagedMcp = ResourceRef &
  McpSpec & {
    status: string;
    callers?: { agents: boolean; people: boolean };
  };
export type McpTool = { name: string; description?: string };
export type McpList = {
  items: ManagedMcp[];
  connections: { name: string; tools: McpTool[] }[];
};
export type McpAction = { scope: Scope } & (
  | { op: "listMcps" }
  | { op: "createMcp"; name: string; spec: McpSpec }
  | { op: "updateMcp"; server: ResourceRef; spec: McpSpec }
  | { op: "deleteMcp"; server: ResourceRef }
);
