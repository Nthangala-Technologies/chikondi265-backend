const { withAppBuildGradle } = require("expo/config-plugins");

const abiSplitsBlock = `  splits {
    abi {
      enable true
      reset()
      include "armeabi-v7a", "arm64-v8a"
      universalApk false
    }
  }`;

function withAndroidAbiSplits(config) {
  return withAppBuildGradle(config, (config) => {
    const contents = config.modResults.contents;
    const androidBlock = contents.match(/\bandroid\s*\{/);

    if (!androidBlock) {
      throw new Error("Could not find the Android block in app/build.gradle");
    }

    if (contents.includes('include "armeabi-v7a", "arm64-v8a"')) {
      return config;
    }

    if (/\bsplits\s*\{\s*abi\s*\{/.test(contents)) {
      throw new Error(
        "An Android ABI split block already exists with different settings",
      );
    }

    const insertionPoint = androidBlock.index + androidBlock[0].length;
    config.modResults.contents =
      contents.slice(0, insertionPoint) +
      `\n${abiSplitsBlock}\n` +
      contents.slice(insertionPoint);

    return config;
  });
}

module.exports = withAndroidAbiSplits;
