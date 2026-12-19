import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { Button } from "./button";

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

export function ResourceActions({
  name,
  edit,
  remove,
}: {
  name: string;
  edit: () => void;
  remove: () => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={"Actions for " + name}
          title="More actions"
        >
          <Ellipsis />
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="resource-actions">
          <Menu.Item onSelect={edit}>
            <Pencil size={15} /> Edit
          </Menu.Item>
          <Menu.Separator className="my-1 border-t" />
          <Menu.Item
            onSelect={remove}
            className="text-red-700 dark:text-red-400"
          >
            <Trash2 size={15} /> Delete
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
