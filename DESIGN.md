# Airo Desktop design

## Architecture

Prefer Kubernetes-native APIs, standard A2A and established protocols. Keep Airo-specific logic small and isolated. Before introducing a custom API, check whether a Kubernetes resource, status condition, watch or A2A operation already expresses it.

### Boundaries

- Electron main owns kubeconfig, network connections and credentials. The sandboxed renderer receives typed application data and requests specific actions. Never expose a general HTTP client, command runner or token to the renderer.
- Use Kubernetes contexts, namespaces and CRDs directly. Keep tenant metadata, resource versions, default selection annotations and project gateway discovery in the platform adapter. Use optimistic concurrency for edits. Watch resources and relist when a watch expires.
- Use the A2A 1.0 JSON-RPC binding for chat, history and cancellation. Keep kagent metadata interpretation at the boundary. Only display provider-supplied thought summaries marked as such. Tool arguments and credentials do not belong in activity indicators.
- Desktop and the terminal are independent clients. Avoid parsing CLI output or implementing shell workflows. Use the existing trusted kubeconfig and its credential plugin, currently installed by `airo login`. Desktop sign-in, token storage and refresh are deferred to a separate design.
- Keep interoperability tests at the protocol boundary. Test writes against disposable fixtures and use read-only checks for existing workspaces.

## Interface conventions

### Windows and dialogs

Use a page for work that spans several sections or requires sustained editing. Give tenant settings a separate, resizable window so people can refer to the project while configuring shared resources. Use a charcoal sidebar for tenant settings in both appearances. Keep the tenant, section navigation and account there. Use the content toolbar for breadcrumbs and page actions. Reopening settings focuses the existing window and preserves the current form.

Reserve modals for short, focused tasks such as a creation wizard, a confirmation or a choice that needs more room than the page provides.

### Actions

Use the shortest verb that makes the outcome clear in context. A form titled **New MCP** already identifies the object, so the primary button says **Create**. Keep the object in a standalone command such as **New project** or **Rotate key** when the verb alone would be ambiguous. This follows [Apple’s guidance on succinct action labels](https://developer.apple.com/design/human-interface-guidelines/alerts).

| Situation | Example | Button |
| --- | --- | --- |
| Open a list’s entry form | Connections | + Add |
| Create a resource | New agent, project, provider, connection, MCP or trigger | Create |
| Attach an item to an agent | Add skill or Add MCP | Add |
| Apply edits | Edit MCP or Set API key | Save |
| Confirm removal of a resource | Delete a named connection | Delete |
| Leave a form without applying changes | Any unsaved form | Cancel |

Use sentence case. Place **Cancel** to the left of the primary action. Give destructive actions a red button, name the affected item in the confirmation and explain the impact. Give icon buttons accessible names that include the target, such as **Delete acme-support**. Use specific verbs for distinct outcomes such as **Install**, **Retry** and **Restart now**.

### Action placement

- **Full pages** — Keep a fixed toolbar above the scrolling content. Back and breadcrumbs go on the left. Keep the primary action visible at the far right. On detail pages, group secondary and destructive actions in a **⋯** menu immediately to its left.
- **Lists, details and forms** — Use the same spot for **+ Add** on lists, **Edit** on details and **Create**, **Save** or **Delete** on forms and confirmations. Pair **Save** with **Cancel** for unsaved edits. Cancel discards local changes and leaves the editor. Show progress and prevent duplicate submissions.
- **Sections** — Put actions that affect only one section beside its heading. Keep row actions with their item. Place expand and collapse controls beside the field heading.
- **Dialogs** — Reserve the header for title, scope and close. Right-align confirmation actions at the bottom.

### Headings

Use a clear title on its own for pages, dialogs and sections. Omit explanatory subtitles. Put guidance next to the control it explains or in an empty state that tells the user what to do next. Keep scope, target names and destructive warnings visible.

### Dialog headers and scope

Place the task title on the left. Show the scope immediately before the close button on the right. For projects, use the folder icon and project name alone. Omit the visible “Project” prefix and keep the scope type available to screen readers and on hover. For tenants, keep the building icon and “Tenant” label. Keep this context visible when the dialog moves between list, create, edit and delete views. Show the full name on hover when space is limited.

| Task | Header context |
| --- | --- |
| New project | Tenant · acme |
| New agent | Folder icon and acme-development |
| Add a skill or MCP to an agent, create a trigger | Folder icon and project name on the right, target agent below the title |
| Software updates | No tenant or project |

Use the scope of the operation. Creating a project belongs to the tenant even when another project is open. Avoid repeating scope in the form or adding a generic heading like **Server details** above self-explanatory fields.

### Fields and help

Keep a visible label above each control. Put optional guidance directly below the field in 12px regular, muted text with a 5px gap. Use normal text alignment and baseline. Keep examples in placeholders and leave essential instructions visible after typing. Associate help with the control using `aria-describedby` so it supplements the accessible name.

For example, the **Allowed resources** field can show `owner/repository` as a placeholder and “Separate names with commas. Leave blank for all resources.” underneath. Keep errors and destructive consequences prominent and separate from routine hints.

### Resource references

Make resource names navigable wherever one resource references another. Open the referenced item directly in its own scope so people can follow how their setup fits together. For example, selecting **github** on an agent opens **MCP / github**.

Choose the trailing icon by where the link opens.

- Use a right chevron (`ChevronRight`) for navigation within the current window, such as an agent’s MCP reference.
- Use the up-right arrow leaving a square (`ExternalLink`) for another Airo window or the browser. This includes focusing an existing window. For example, an MCP’s connection opens in Tenant settings, and **Install** opens in the browser. Describe the destination to screen readers and keep the icon decorative.

Back returns to the source with its tab, scroll position and draft intact. Breadcrumbs follow the destination’s hierarchy. Keep navigation separate from editing or detaching a reference. If the target is unavailable, explain why and keep a way back.

### Resource pages

Use the full workspace. Show the active project once in the sidebar. Repeat scope in a page header only when the sidebar is hidden or the page uses a different scope. Show a breadcrumb on nested pages, such as **MCP / github**. Each parent takes the user back to that level.

- **Browse** — Show a bordered list with row dividers, key facts and **+ Add**. Support search for long lists. Make the whole row clickable and its name keyboard accessible. Use the shared `ResourceChevron` at the far right of every row that opens a detail page in the same window. The muted chevron is a visual cue and has no separate tab stop.
- **Inspect** — Show the item name, status and configuration read-only. Describe the result, such as **Enabled tools**, and keep choices such as **Allow selected** in the editor. Show **Edit** directly and keep **Delete** in the three-dot menu.
- **Change** — Open a focused form. Return to the item after editing and the list after deletion. Confirm destructive actions and protect unsaved changes.

Preserve filters on return. Handle loading, empty results, errors and items removed elsewhere. Use Kubernetes watches for live updates. Escape closes the active menu first, then goes up one level.

Place **MCP** first in the scrollable sidebar, followed by a small **Agents** heading and the agent list. Keep the project switcher and account fixed. Highlight the current destination.

Use the shared [breadcrumb and actions menu](src/ui/resource-page.tsx) on detail pages.

Use `DialogHeader`, `FormActions` and `Field` from [src/ui/dialog.tsx](src/ui/dialog.tsx). Check light and dark appearances, long names, the minimum window size, keyboard navigation and Escape.
