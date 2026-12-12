const {
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require('expo/config-plugins');

/**
 * Expo Config Plugin for NxOff Android native integration:
 * - Sets expo.useLegacyPackaging=true so AGP sets jniLibs.useLegacyPackaging=true
 *   and ggml_backend_load_all_from_path(nativeLibDir) can dlopen dynamic CPU backend .so files.
 * - Restricts APK ABIs and reactNativeArchitectures to arm64-v8a for Phase 1.
 * - Aligns app minSdkVersion=26 with nxoff-native-llama.
 * - Pins CMake 4.1.2 and short buildStagingDirectory for native subprojects on Windows.
 */
module.exports = function withNxOffAndroid(config) {
  config = withGradleProperties(config, (mod) => {
    const props = mod.modResults;
    const setProp = (key, value) => {
      const existing = props.find((p) => p.type === 'property' && p.key === key);
      if (existing) {
        existing.value = value;
      } else {
        props.push({ type: 'property', key, value });
      }
    };
    setProp('reactNativeArchitectures', 'arm64-v8a');
    setProp('android.minSdkVersion', '26');
    setProp('expo.useLegacyPackaging', 'true');
    return mod;
  });

  config = withProjectBuildGradle(config, (mod) => {
    const snippet = `
subprojects { sub ->
  sub.plugins.withId('com.android.library') {
    sub.android.externalNativeBuild.cmake.version = "4.1.2"
    if (sub.name != 'nxoff-native-llama') {
      sub.android.externalNativeBuild.cmake.buildStagingDirectory = new File(rootProject.buildDir, "c/\${sub.name}")
    }
  }
}

apply plugin: "expo-root-project"`;
    if (!mod.modResults.contents.includes('cmake.version = "4.1.2"')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        'apply plugin: "expo-root-project"',
        snippet
      );
    }
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('abiFilters "arm64-v8a"')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        'defaultConfig {',
        'defaultConfig {\n        ndk {\n            abiFilters "arm64-v8a"\n        }'
      );
    }
    return mod;
  });

  return config;
};
