import { name } from "./kube";

// Public sources only. Resolve a mutable selector before writing the Agent.
export async function resolveSkill(input: string, abort: AbortSignal) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(30000)]);
  const [, alias, source] = /^(?:([\w.-]+)=)?(.+)$/.exec(input.trim()) || [];
  if (!source) throw Error("Enter a skill source");
  if (source.startsWith("oci://")) {
    const [image, path] = source.slice(6).split("//");
    const match =
      /^([\w.-]+)\/([\w./-]+?)(?:@((?:sha256:)[a-f0-9]{64})|:([\w.-]+))?$/.exec(
        image,
      );
    if (!match) throw Error("Invalid OCI image");
    const [, host, repo, pinned, tag] = match;
    let digest = pinned;
    if (!digest) {
      const result = await fetch(
        "https://" + host + "/v2/" + repo + "/manifests/" + (tag || "latest"),
        {
          method: "HEAD",
          signal,
          redirect: "error",
          headers: {
            Accept:
              "application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json",
          },
        },
      );
      digest = result.headers.get("docker-content-digest") || "";
      if (!result.ok || !/^sha256:[a-f0-9]{64}$/.test(digest))
        throw Error("Supply an OCI digest for this registry.");
    }
    return {
      entry: {
        name: name(alias || (path || repo).split("/").pop()!),
        source: { oci: host + "/" + repo + "@" + digest, path },
      },
      version: pinned || tag,
    };
  }
  const git = source
    .replace(/^git@([^:]+):/, "https://$1/")
    .replace(/^gitlab:/, "https://gitlab.com/")
    .replace(/^github:/, "");
  const explicit = git.startsWith("https://");
  const url = new URL(explicit ? git : "https://github.com/" + git);
  if (url.username || url.password || url.search)
    throw Error("Use a public Git repository");
  const github = url.hostname === "github.com";
  let [location, selector] = (url.pathname.slice(1) + url.hash).split("@");
  let [repo, ref] = location.split("#");
  let folder: string | undefined, find: string | undefined;
  if (github) {
    const [owner, project, ...parts] = repo.split("/");
    if (!owner || !project) throw Error("Use owner/repo@skill");
    repo = owner + "/" + project.replace(/\.git$/, "");
    if (parts[0] === "tree") {
      parts.shift();
      ref = parts.shift()!;
    }
    folder = parts.filter(Boolean).join("/") || undefined;
    if (selector && !explicit && !folder) find = selector;
    else ref = selector || ref;
  } else {
    [repo, folder] = repo.split("//");
    ref = selector || ref;
  }
  if (folder?.split("/").includes("..")) throw Error("Invalid skill path");
  const remote = url.origin + "/" + repo;
  const api = "https://api.github.com/repos/" + repo;
  async function read(path: string) {
    const r = await fetch(api + path, { signal, redirect: "error" });
    if (!r.ok)
      throw Error("Cannot resolve public skill source (" + r.status + ")");
    return r.json();
  }
  let commit = ref;
  if (!/^[a-f\d]{40}$/i.test(commit || "")) {
    if (github)
      commit = (await read("/commits/" + encodeURIComponent(ref || "HEAD")))
        .sha;
    else {
      const r = await fetch(remote + "/info/refs?service=git-upload-pack", {
        signal,
        redirect: "error",
      });
      const refs = new Map(
        Array.from(
          (await r.text()).matchAll(/([a-f0-9]{40}) ([^\0\n ]+)/g),
          (m) => [m[2], m[1]],
        ),
      );
      commit =
        refs.get(ref ? "refs/heads/" + ref : "HEAD") ||
        refs.get("refs/tags/" + ref + "^{}") ||
        refs.get("refs/tags/" + ref) ||
        "";
    }
  }
  if (!/^[a-f\d]{40}$/i.test(commit))
    throw Error("Could not resolve skill commit");
  if (github && !folder) {
    const tree = await read("/git/trees/" + commit + "?recursive=1");
    const paths: string[] = tree.tree
      .map((f: { path: string }) => f.path)
      .filter((p: string) => /(^|\/)SKILL\.md$/.test(p));
    const matches = find
      ? paths.filter((p) => p.split("/").at(-2) === find)
      : paths;
    if (matches.length !== 1)
      throw Error("Choose a skill directory with owner/repo/path");
    folder = matches[0].split("/").slice(0, -1).join("/") || undefined;
  }
  const skill = name(
    alias ||
      find ||
      (folder || repo)
        .split("/")
        .pop()!
        .replace(/\.git$/, "")
        .toLowerCase(),
  );
  return {
    entry: {
      name: skill,
      source: { git: { url: remote, commit }, path: folder },
    },
    version: ref,
  };
}
