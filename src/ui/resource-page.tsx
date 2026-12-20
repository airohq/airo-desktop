import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ChevronRight,
  Ellipsis,
  ExternalLink,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "./button";

export function ResourceChevron() {
  return (
    <td className="resource-chevron" aria-hidden="true">
      <ChevronRight className="ml-auto text-(--muted)" size={16} />
    </td>
  );
}

export function Breadcrumb({
  parents,
  current,
}: {
  parents: { label: string; open: () => void }[];
  current: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex items-center gap-2 text-[13px]">
        {parents.map(({ label, open }, index) => (
          <li
            className="flex min-w-0 items-center gap-2 text-(--muted)"
            key={index}
          >
            <button
              className="truncate hover:text-(--ink) hover:underline"
              title={label}
              onClick={open}
            >
              {label}
            </button>
            <span aria-hidden="true">/</span>
          </li>
        ))}
        <li aria-current="page" className="truncate" title={current}>
          {current}
        </li>
      </ol>
    </nav>
  );
}

export function ActionsMenu({
  name,
  children,
  disabled,
}: {
  name: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={"Actions for " + name}
          title="More actions"
          disabled={disabled}
        >
          <Ellipsis />
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="resource-actions"
          onKeyDown={(e) => {
            if (e.key === "Escape") e.stopPropagation();
          }}
        >
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function ResourceActions({
  name,
  edit,
  remove,
  secondary,
}: {
  name: string;
  edit?: () => void;
  secondary?: { label: string; open: () => void; browser: boolean };
  remove: () => void;
}) {
  return (
    <>
      <ActionsMenu name={name}>
        {secondary && (
          <Menu.Item
            onSelect={secondary.open}
            aria-description={
              secondary.browser ? "Opens in your browser" : undefined
            }
          >
            {secondary.label}
            {secondary.browser && (
              <ExternalLink size={14} className="ml-auto" aria-hidden="true" />
            )}
          </Menu.Item>
        )}
        <Menu.Item onSelect={remove} className="text-red-700 dark:text-red-400">
          <Trash2 size={15} /> Delete
        </Menu.Item>
      </ActionsMenu>
      {edit && (
        <Button size="sm" onClick={edit}>
          <Pencil /> Edit
        </Button>
      )}
    </>
  );
}
