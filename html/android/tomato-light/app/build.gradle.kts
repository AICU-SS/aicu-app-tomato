plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.aicu.tomato.light"
    compileSdk = 35
    buildToolsVersion = "35.0.0"

    defaultConfig {
        applicationId = "com.aicu.tomato.light"
        minSdk = 31
        targetSdk = 35
        versionCode = 5
        versionName = "0.2.0"
    }

    /**
     * 两个版本并存安装用 flavor 分开，而不是复制一份工程：
     *   hw  = 连接硬件的正式版（applicationId com.aicu.tomato.light）
     *   mvp = 纯本机演示版（applicationId com.aicu.tomato.mvp），功能和当前一致，不含任何连硬件代码
     * 同一份源码，包名不同 → 两套 data 目录、两条通知渠道、两个桌面图标，可同时装在一台机器上。
     */
    flavorDimensions += "edition"
    productFlavors {
        create("hw") {
            dimension = "edition"
            applicationId = "com.aicu.tomato.light"
            resValue("string", "app_label", "番茄灯")
            resValue("string", "launcher_label", "番茄灯")
        }
        create("mvp") {
            dimension = "edition"
            applicationId = "com.aicu.tomato.mvp"
            resValue("string", "app_label", "番茄灯 MVP")
            // 桌面图标只放得下 4 个字，这里刻意缩短，好和正式版一眼分清
            resValue("string", "launcher_label", "番茄MVP")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // 一期自签侧载：release 也先用 debug key 签，免得用户还要另做一份 keystore
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    lint {
        abortOnError = false
    }
}

// 无第三方依赖：不引 androidx、不引 Compose
dependencies {
}
