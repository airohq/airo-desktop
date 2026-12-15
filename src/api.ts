export type Choice = { current: string; names: string[] };
export type Scope = { account: string; tenant: string; project: string };
export type Agent = {
  name: string;
  prompt: string | null;
  model: string;
  skills: string[];
  servers: string[];
  ready: boolean;
};
export type Workspace = {
  account: Choice;
  tenant: Choice;
  project: Choice;
  agents: Agent[];
  servers: string[];
  warning: string;
};
export type Session = {
  id: string;
  firstPrompt?: string;
  lastActive?: string;
  started?: string;
};
export type Message = { from: string; text: string };
type Target = { scope: Scope; agent: string };
export type Action =
  | { op: "accounts" }
  | { op: "load"; account?: string }
  | { op: "agents"; scope: Scope }
  | { op: "switch"; kind: keyof Scope; name: string }
  | { op: "project"; scope: Scope; name: string }
  | (Target &
      (
        | {
            op: "create" | "update";
            prompt: string;
            model?: string;
            harness?: string;
          }
        | { op: "tool"; kind: "skill" | "mcp"; add: boolean; value: string }
        | { op: "sessions" }
        | { op: "history"; id: string }
        | { op: "chat"; id?: string; text: string }
      ));
export type Reply = { id?: string; output: string; error: string };
export type Result<T extends Action> = T extends { op: "accounts" }
  ? Choice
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
            : void;
export interface API {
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
  channel: Channel;
  automatic: boolean;
  status:
    | "idle"
    | "checking"
    | "current"
    | "available"
    | "downloading"
    | "ready"
    | "installing"
    | "error";
  version?: string;
  percent?: number;
};
export type UpdateCommand =
  "state" | "check" | "download" | "install" | Channel | "enable" | "disable";
