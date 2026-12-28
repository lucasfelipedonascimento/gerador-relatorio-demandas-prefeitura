plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "br.ruaemdia.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.ruaemdia.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1-prototipo"
        // arm64: celulares atuais. No emulador, compile com -Pabi=x86_64
        ndk { abiFilters += (findProperty("abi") as String? ?: "arm64-v8a") }
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // os modelos e os endereços são os mesmos do PWA: nada é duplicado no repositório
    sourceSets["main"].assets.srcDirs("../../public/modelos", "../../public/dados")
    androidResources { noCompress += listOf("onnx", "bin") }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-service:2.8.7")
    implementation("androidx.camera:camera-camera2:1.4.2")
    implementation("androidx.camera:camera-lifecycle:1.4.2")
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.31.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
