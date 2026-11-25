import java.util.Properties

// Applied to :app. Never prints private properties or generates a signing key.
val aspSigningProperties = Properties()
val aspSigningFile = rootProject.file("key.properties")
var aspSigningReadable = true
if (aspSigningFile.isFile) {
    try {
        aspSigningFile.inputStream().use { aspSigningProperties.load(it) }
    } catch (_: Exception) {
        aspSigningReadable = false
    }
}
val aspRequiredSigningFields = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
val aspSigningFieldsComplete = aspRequiredSigningFields.all {
    !aspSigningProperties.getProperty(it).isNullOrBlank()
}
val aspSigningStore = aspSigningProperties.getProperty("storeFile")?.let { file(it) }
val aspReleaseSigningReady = aspSigningReadable && aspSigningFile.isFile &&
    aspSigningFieldsComplete && aspSigningStore?.isFile == true
extra["aspReleaseSigningProperties"] = aspSigningProperties
extra["aspReleaseSigningReady"] = aspReleaseSigningReady

// Inspect the resolved graph: aggregate `bundle`/`assemble` must not evade this.
// The guard runs before task execution, including when tasks are up to date.
val aspSigningProject = project
gradle.taskGraph.whenReady {
    val requestsRelease = allTasks.any {
        it.project == aspSigningProject && it.name.contains("release", ignoreCase = true)
    }
    if (requestsRelease && !aspReleaseSigningReady) {
        throw GradleException(
            "ASP_RELEASE_SIGNING_REQUIRED: complete approved private signing configuration and existing keystore required; no debug or unsigned fallback."
        )
    }
}
