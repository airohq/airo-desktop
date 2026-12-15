const repo = process.env.AIRO_RELEASE_REPO;
module.exports = {
  appId: "com.airohq.desktop",
  directories: { output: "release" },
  files: ["dist/*.js", "dist/ui/**/*"],
  artifactName: "Airo-${version}-${arch}.${ext}",
  extraMetadata: { updateRepo: repo },
  publish: repo
    ? {
        provider: "github",
        owner: repo.split("/")[0],
        repo: repo.split("/")[1],
        channel: "latest",
      }
    : null,
  mac: {
    icon: "brand/airo.icns",
    target: ["dmg", "zip"],
    ...(repo ? { forceCodeSigning: true, notarize: true } : { identity: null }),
  },
  win: { target: "nsis", forceCodeSigning: !!repo },
  linux: { target: "AppImage", category: "Development" },
};
