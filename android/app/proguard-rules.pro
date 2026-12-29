# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Keep UHF RFID SDK (reader.jar + JNI libSerialPort.so) and QR/Barcode SDK
-keep class com.gg.reader.** { *; }
-keep class com.gxwl.device.** { *; }
-keep class android.bld.** { *; }
-dontwarn com.gg.reader.**
-dontwarn com.gxwl.device.**
-dontwarn android.bld.**

# Keep Capacitor RFID plugin
-keep class com.stockcontrol.rfid.RfidReaderPlugin { *; }
