const repo = process.env.AIRO_RELEASE_REPO;
const manualMac = process.env.AIRO_MANUAL_MAC === "true";
if (
  manualMac &&
  (!repo || !require("./package.json").version.includes("-dev."))
)
  throw Error("Manual macOS updates are only available for Dev releases");
module.exports = {
  appId: "com.airohq.desktop",
  directories: { output: "release" },
  files: ["dist/*.js", "dist/ui/**/*"],
  artifactName: "Airo-${version}-${arch}.${ext}",
  extraMetadata: { updateRepo: repo, manualMac },
  publish:
    repo && !manualMac
      ? {
          provider: "github",
          owner: repo.split("/")[0],
          repo: repo.split("/")[1],
          channel: "latest",
        }
      : null,
  mac: {
    icon: "brand/airo.icns",
    target: manualMac ? ["dmg"] : ["dmg", "zip"],
    ...(manualMac
      ? { identity: "-", hardenedRuntime: false, notarize: false }
      : repo
        ? { forceCodeSigning: true, notarize: true }
        : { identity: null }),
  },
  win: { target: "nsis", forceCodeSigning: !!repo },
  linux: { target: "AppImage", category: "Development" },
};
