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
  servers: string[];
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
  | ProviderAction
  | { op: "accounts" }
  | { op: "load"; account?: string }
  | { op: "connections"; scope: Scope }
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
export type Result<T extends Action> = T extends { op: "accounts" }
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
export interface API {
  watchAgents(scope: Scope, listener: (agents: Agent[]) => void): () => void;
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
