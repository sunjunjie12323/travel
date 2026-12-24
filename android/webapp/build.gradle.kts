plugins {
    id("com.android.application")
    kotlin("android")
}

val defaultBackend = (findProperty("guikesongBackend") as String?) ?: "http://127.0.0.1:4173"

android {
    namespace = "com.guikesong.web"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.guikesong.web"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "2.0.0"
        buildConfigField("String", "DEFAULT_BACKEND", "\"$defaultBackend\"")
        buildConfigField("int", "LOCAL_PORT", "14173")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    sourceSets {
        getByName("main") {
            // 单一事实源：直接把仓库 web/ 当作 assets，不复制
            assets.srcDirs("../../web")
        }
    }

    androidResources {
        // 只排除确定不属于运行时的文件；assets 里的 ** 通配按 aapt 规则（逗号分隔，! 开头排除）
        ignoreAssetsPattern = "!*.py:!__pycache__:!*.pyc:!*.md:!*.log:!.gitignore:!demo.html:!ui-showcase.html:!sw.js:!<dir>_*"
        noCompress += listOf("glb", "webp", "png", "jpg", "mp3", "mp4", "woff2", "json")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.0")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}
