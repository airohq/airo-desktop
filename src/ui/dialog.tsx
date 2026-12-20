import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { Building2, Folder, X } from "lucide-react";
import { Button } from "./button";

export type DialogScope = { kind: "Tenant" | "Project"; name: string };

export function DialogHeader({
  title,
  scope,
  onClose,
  disabled,
  agent,
  icon,
}: {
  title: string;
  scope?: DialogScope;
  onClose: () => void;
  disabled?: boolean;
  agent?: string;
  icon?: ReactNode;
}) {
  const Icon = scope?.kind === "Tenant" ? Building2 : Folder;
  return (
    <div className="dialog-header">
      <div className="min-w-0 flex-1">
        <h1 className="dialog-title" aria-live="polite">
          {icon}
          {title}
        </h1>
        {agent && (
          <p className="hint truncate" title={agent}>
            Agent · {agent}
          </p>
        )}
      </div>
      {scope && (
        <span className="dialog-scope" title={scope.kind + " · " + scope.name}>
          <Icon
            aria-label={scope.kind === "Project" ? "Project" : undefined}
            aria-hidden={scope.kind === "Tenant"}
            size={15}
            className="shrink-0"
          />
          <span className="truncate">
            {scope.kind === "Tenant" && "Tenant · "}
            {scope.name}
          </span>
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={"Close " + title}
        disabled={disabled}
        onClick={onClose}
      >
        <X />
      </Button>
    </div>
  );
}

export function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const id = useId();
  return (
    <div className="form-field">
      <label>
        {label}
        {help ? cloneElement(children, { "aria-describedby": id }) : children}
      </label>
      {help && (
        <p id={id} className="field-help">
          {help}
        </p>
      )}
    </div>
  );
}

export function FormActions({
  action,
  form,
  cancel,
  disabled,
}: {
  form?: string;
  action: "Import" | "Create" | "Add" | "Save" | "Delete";
  cancel: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" data-cancel onClick={cancel}>
        Cancel
      </Button>
      <Button
        type="submit"
        form={form}
        disabled={disabled}
        className={action === "Delete" ? "bg-red-700 hover:bg-red-800" : ""}
      >
        {action}
      </Button>
    </div>
  );
}
