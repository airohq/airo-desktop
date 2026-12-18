# Desktop architecture

Prefer Kubernetes-native APIs, standard A2A and established protocols. Keep Airo-specific logic small and isolated. Before introducing a custom API, check whether a Kubernetes resource, status condition, watch or A2A operation already expresses it.

## Boundaries

- Electron main owns kubeconfig, network connections and credentials. The sandboxed renderer receives typed application data and requests specific actions. Never expose a general HTTP client, command runner or token to the renderer.
- Use Kubernetes contexts, namespaces and CRDs directly. Keep tenant metadata, resource versions, default selection annotations and project gateway discovery in the platform adapter. Use optimistic concurrency for edits. Watch resources and relist when a watch expires.
- Use the A2A 1.0 JSON-RPC binding for chat, history and cancellation. Keep kagent metadata interpretation at the boundary. Only display provider-supplied thought summaries marked as such. Tool arguments and credentials do not belong in activity indicators.
- Desktop and the terminal are independent clients. Avoid parsing CLI output or implementing shell workflows. Use the existing trusted kubeconfig and its credential plugin, currently installed by `airo login`. Desktop sign-in, token storage and refresh are deferred to a separate design.
- Keep interoperability tests at the protocol boundary. Test writes against disposable fixtures and use read-only checks for existing workspaces.
