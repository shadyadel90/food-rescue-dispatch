plugins {
    id("com.android.application") version "8.13.0" apply false
    kotlin("android") version "2.2.21" apply false
    kotlin("jvm") version "2.2.21" apply false
    kotlin("plugin.compose") version "2.2.21" apply false
    kotlin("plugin.serialization") version "2.2.21" apply false
}

/** The words, the questions for each food and the sample come from the TypeScript of this repository, so nothing is written twice. Needs `npm ci` first. */
tasks.register<Exec>("nodeAssets") {
    val repo = rootDir.parentFile
    workingDir = repo
    commandLine("node", "android/node/build.ts")
    inputs.files(fileTree(repo) { include("android/node/*.ts", "ios/words.ts", "packages/*/src/**", "apps/*/src/**") })
    outputs.dirs("core/build/node", "app/build/node")
}
