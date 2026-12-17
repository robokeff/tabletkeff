plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val runNumber = (System.getenv("TK_VERSION_CODE") ?: System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "il.co.robokeff.tabletkeff"
    compileSdk = 34

    defaultConfig {
        applicationId = "il.co.robokeff.tabletkeff"
        minSdk = 30          // Android 11
        targetSdk = 34
        versionCode = runNumber
        versionName = System.getenv("TK_VERSION_NAME") ?: "0.1.$runNumber"
        buildConfigField("String", "SUPABASE_URL", "\"https://ewsmzimfccmnxpfjyoor.supabase.co\"")
        buildConfigField("String", "SUPABASE_KEY", "\"sb_publishable_KrFYK1NL3ZSzmRNrY9waNw_8xBSC67G\"")
    }

    signingConfigs {
        create("release") {
            val ks = System.getenv("KEYSTORE_PATH")
            if (ks != null) {
                storeFile = file(ks)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (System.getenv("KEYSTORE_PATH") != null)
                signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // no external libraries on purpose: smaller APK, fewer things to break
}
