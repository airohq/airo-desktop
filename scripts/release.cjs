const { execFileSync } = require("node:child_process");
const { inc, gt, rcompare, valid } = require("semver");
const { appendFileSync } = require("node:fs");
const stable = /^v\d+\.\d+\.\d+$/;
const dev = /^v\d+\.\d+\.\d+-dev\.\d{14}$/;

function plan(releases, requested, date) {
  const previous = releases
    .filter((r) => !r.isDraft && !r.isPrerelease && stable.test(r.tagName))
    .map((r) => r.tagName)
    .sort(rcompare)[0];
  const base = previous
    ? inc(previous, "minor")
    : require("../package.json").version;
  const stamp = date.toISOString().replace(/\D/g, "").slice(0, 14);
  const version = requested || `${base}-dev.${stamp}`;
  if (
    !valid(version) ||
    (requested && !stable.test("v" + requested)) ||
    (previous && !gt(version, previous)) ||
    releases.some((r) => r.tagName === "v" + version)
  )
    throw Error("Choose a new, higher X.Y.Z release version");
  return { version, previous: previous || "" };
}
function expired(releases) {
  return releases
    .filter((r) => !r.isDraft && r.isPrerelease && dev.test(r.tagName))
    .map((r) => r.tagName)
    .sort(rcompare)
    .slice(10);
}
module.exports = { plan, expired };
if (require.main === module) {
  const gh = (...args) =>
    execFileSync("gh", ["release", ...args], { encoding: "utf8" });
  const releases = JSON.parse(
    gh("list", "--limit", "100", "--json", "tagName,isDraft,isPrerelease"),
  );
  if (process.argv[2] === "cleanup") {
    for (const tag of expired(releases))
      gh("delete", tag, "--cleanup-tag", "--yes");
  } else {
    const { version, previous } = plan(
      releases,
      process.env.STABLE_VERSION,
      new Date(process.env.BUILD_TIME),
    );
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `version=${version}\nprevious=${previous}\n`,
    );
  }
}
