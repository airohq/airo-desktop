import { useRef, useState } from "react";
import {
  Building2,
  Settings,
  Check,
  ChevronDown,
  CircleUserRound,
  Folder,
  Plus,
  LogOut,
} from "lucide-react";
import { TenantSettings } from "./tenant-settings";
import { useUpdates } from "./updates";
import type { Scope, Workspace } from "./api";

type Props = {
  data?: Workspace;
  switchTo: (kind: keyof Scope, name: string) => void;
};

function Choices({ data, kind, switchTo }: Props & { kind: keyof Scope }) {
  const Icon = { account: CircleUserRound, tenant: Building2, project: Folder }[
    kind
  ];
  return (
    <div role="group" aria-label={kind}>
      <h3>
        <Icon size={15} />
        {kind}
      </h3>
      {data?.[kind].names.map((name) => (
        <button
          type="button"
          key={name}
          title={name}
          aria-pressed={name === data[kind].current}
          onClick={(e) => {
            e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
            if (name !== data[kind].current) switchTo(kind, name);
          }}
        >
          <span>{name}</span>
          {name === data[kind].current && <Check size={15} />}
        </button>
      ))}
      {!data?.[kind].names.length && <p>No {kind}s available</p>}
    </div>
  );
}

export function ProjectMenu({
  create,
  ...props
}: Props & { create: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  const name = props.data?.project.current;
  return (
    <>
      <button
        className="project-trigger"
        popoverTarget="projects"
        aria-label="Switch project"
        title={name}
      >
        <Folder size={17} />
        <span className="truncate">{name || "Choose project"}</span>
        <ChevronDown size={15} />
      </button>
      <div popover="auto" id="projects" ref={menu} className="nav-menu">
        <Choices kind="project" {...props} />
        <button
          disabled={!props.data?.tenant.current}
          onClick={() => {
            menu.current?.hidePopover();
            create();
          }}
        >
          <Plus size={16} />
          New project
        </button>
      </div>
    </>
  );
}

export function UserInitials({ account }: { account: string }) {
  const initials = account
    .split(/[@+]/)[0]
    .split(/[._ -]+/)
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <span className="user-initials">{initials || <CircleUserRound />}</span>
  );
}

export function ProfileMenu(
  props: Props & {
    leave: () => void;
    onServers: (names: string[]) => void;
    blocked: boolean;
    discard: () => boolean;
  },
) {
  const [settingsOpen, showTenantSettings] = useState(false);
  const tenant = props.data?.tenant.current ?? "";
  const updates = useUpdates({
    ...props,
    blocked: props.blocked || settingsOpen,
  });
  const indicator = updates?.pending ? (
    <updates.Icon
      size={18}
      className={
        updates.busy ? "update-icon motion-safe:animate-spin" : "update-icon"
      }
    />
  ) : null;
  const account = props.data?.account.current ?? "";
  return (
    <footer>
      <button
        popoverTarget="profile-nav"
        aria-label="Account and tenant"
        aria-description={updates?.pending ? updates.title : undefined}
        title={updates?.pending ? updates.title : account}
        className="user-trigger"
      >
        <UserInitials account={account} />
        <span className="identity">
          <strong>{account || "Choose account"}</strong>
          <small>{props.data?.tenant.current || "Choose tenant"}</small>
        </span>
        {indicator}
      </button>
      <div popover="auto" id="profile-nav" className="nav-menu">
        <Choices kind="tenant" {...props} />
        <button
          disabled={!tenant || !account}
          onClick={(e) => {
            e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
            showTenantSettings(true);
          }}
        >
          <Settings size={16} /> Tenant settings…
        </button>
        {updates?.pending && (
          <button
            onClick={(e) => {
              e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
              updates.show();
            }}
          >
            {indicator}
            {updates.status === "available" ? "Update Airo…" : updates.title}
          </button>
        )}
        <div className="switch-account">
          <button onClick={props.leave}>
            <LogOut size={16} />
            Switch account…
          </button>
        </div>
      </div>
      {settingsOpen && (
        <TenantSettings
          onServers={props.onServers}
          scope={{
            account,
            tenant,
            project: props.data?.project.current ?? "",
          }}
          onClose={() => showTenantSettings(false)}
        />
      )}
      {updates?.dialog}
    </footer>
  );
}
