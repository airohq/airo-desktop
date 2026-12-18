import { useRef, useState } from "react";
import {
  Building2,
  Blocks,
  Camera,
  Check,
  ChevronDown,
  CircleUserRound,
  Folder,
  Plus,
  Trash2,
  LogOut,
} from "lucide-react";
import { Providers } from "./providers";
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

export function UserPhoto({
  account,
  photo = localStorage.getItem("profile-photo:" + account),
}: {
  account: string;
  photo?: string | null;
}) {
  const initials = account
    .split(/[@+]/)[0]
    .split(/[._ -]+/)
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <span className="user-photo">
      {photo ? <img src={photo} alt="" /> : initials || <CircleUserRound />}
    </span>
  );
}

export function ProfileMenu(
  props: Props & {
    leave: () => void;
    blocked: boolean;
    discard: () => boolean;
  },
) {
  const [providers, showProviders] = useState(false);
  const tenant = props.data?.tenant.current ?? "";
  const updates = useUpdates({ ...props, blocked: props.blocked || providers });
  const indicator = updates?.pending ? (
    <updates.Icon
      size={18}
      className={
        updates.busy ? "update-icon motion-safe:animate-spin" : "update-icon"
      }
    />
  ) : null;
  const account = props.data?.account.current ?? "";
  const key = "profile-photo:" + account;
  const [photo, update] = useState(() => localStorage.getItem(key));
  const file = useRef<HTMLInputElement>(null);
  const [error, warn] = useState("");
  async function pick(image: File) {
    try {
      const source = await createImageBitmap(image);
      const size = Math.min(source.width, source.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 112;
      canvas
        .getContext("2d")!
        .drawImage(
          source,
          (source.width - size) / 2,
          (source.height - size) / 2,
          size,
          size,
          0,
          0,
          112,
          112,
        );
      source.close();
      const url = canvas.toDataURL("image/png");
      localStorage.setItem(key, url);
      update(url);
      warn("");
    } catch {
      warn("Could not save this image. Try a smaller PNG or JPEG.");
    }
  }
  return (
    <footer>
      <button
        popoverTarget="profile-nav"
        aria-label="Account and tenant"
        aria-description={updates?.pending ? updates.title : undefined}
        title={updates?.pending ? updates.title : account}
        className="user-trigger"
      >
        <UserPhoto account={account} photo={photo} />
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
            showProviders(true);
          }}
        >
          <Blocks size={16} /> Model providers
        </button>
        <input
          hidden
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const image = e.target.files?.[0];
            if (image) void pick(image);
            e.target.value = "";
          }}
        />
        <div className="photo-options">
          <button disabled={!account} onClick={() => file.current?.click()}>
            <Camera size={16} />
            {photo ? "Change photo" : "Add photo"}
          </button>
          {photo && (
            <button
              aria-label="Remove photo"
              onClick={() => {
                localStorage.removeItem(key);
                update(null);
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
          {error && <p>{error}</p>}
        </div>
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
      {providers && (
        <Providers
          scope={{ account, tenant }}
          onClose={() => showProviders(false)}
        />
      )}
      {updates?.dialog}
    </footer>
  );
}
