// No libraries: the platform WebView only. The release is signed with the key in the GitHub
// secrets (see .github/workflows/android.yml); without it, with this computer's debug key (a
// test build: the next one won't install over it).
plugins {
    id("com.android.application") version "8.7.3"
}

val build = (System.getenv("VERSION_CODE") ?: "1").toInt()
val keystore = System.getenv("ANDROID_KEYSTORE")

android {
    namespace = "app.kitcheninventory.android"
    compileSdk = 35

    defaultConfig {
        // The app's permanent ID on phones and with Google (owner's choice, 2026-12-21: based on the
        // GitHub account, so no other developer has it). Changing it means uninstalling the app.
        // The code's namespace stays: it only names the Java package inside the app.
        applicationId = "io.github.simon19921.kitcheninventory"
        minSdk = 26
        targetSdk = 35
        versionCode = build
        versionName = "1.$build"
    }

    signingConfigs {
        create("release") {
            if (keystore != null) {
                storeFile = file(keystore)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = "kitchen"
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
