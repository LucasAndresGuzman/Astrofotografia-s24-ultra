# Variables de entorno para compilar con el SDK/NDK de Android.
# Uso: source tools/android-env.sh
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_NDK_HOME="$ANDROID_HOME/ndk/27.3.13750724"
export ANDROID_NDK_ROOT="$ANDROID_NDK_HOME"
export ANDROID_API=29                       # minSdk de la app (Android 10)
export ANDROID_TOOLCHAIN="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_TOOLCHAIN/bin:$PATH"
