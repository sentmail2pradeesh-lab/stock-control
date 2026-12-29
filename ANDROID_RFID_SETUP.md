# Android UHF RFID Integration Guide

The CX1000 vendor SDK (`reader.jar` + `libSerialPort.so`) from `UHR2-HANDLE-READER-SDK/UHFReaderDemo_LC.zip` is **now wired** into this repo's Capacitor Android project.

## What is already configured

| Component | Path | Details |
| --- | --- | --- |
| UHF SDK JAR | `android/app/libs/reader.jar` | `com.gg.reader.api.dal.GClient` (auto-loaded by Gradle `fileTree`) |
| Native serial libs | `android/app/src/main/jniLibs/{arm64-v8a,armeabi-v7a}/libSerialPort.so` | Required by `GClient.openAndroidSerial(...)` |
| Capacitor plugin | `android/app/src/main/java/com/stockcontrol/rfid/RfidReaderPlugin.java` | GPIO power (`/proc/gpiocontrol/set_uhf`), serial `/dev/ttyS3` (`460800` / `115200`), power `5–33 dBm`, EPC Gen2 inventory, EPC filter for Tag Search, `getRssidBm()` + raw `0–255` RSSI |
| Hardware trigger | `android/app/src/main/java/com/stockcontrol/rfid/MainActivity.java` | Keycode **`619`** (confirmed from `UHFReaderDemo_LC/ReadFragment6c.java`) |
| ProGuard rules | `android/app/proguard-rules.pro` | Keeps `com.gg.reader.**`, `com.gxwl.device.**`, and `RfidReaderPlugin` |
| JS reader adapter | `src/lib/reader.js` | Handles native + simulator fallback, signed dBm or raw `0–255` RSSI |

---

## Remaining steps to run on your CX1000

### 1. Install Android Studio on this PC
1. Download and install **Android Studio** from https://developer.android.com/studio and complete the SDK setup wizard.
2. On the CX1000:
   - **Settings → About device → tap Build number 7 times**
   - **Settings → System → Developer options → enable USB debugging**
3. Connect the CX1000 via USB and tap **Allow** on the prompt.

### 2. Build & install the APK
```powershell
npm run cap:sync
npm run cap:open
```
Wait for Gradle sync to finish in Android Studio, select the connected CX1000 device, and click **Run ▶**.

### 3. Test with your real garment tags
- [ ] **Count → Start reading** (no `(simulated)` label should appear — means hardware connected).
- [ ] Pull and hold the **blue pistol trigger** (keycode `619`) to scan, release to stop.
- [ ] Verify both tags (`E2801191A5030062159A2B57` and `E2801191A5030062159A2B67`) appear as **2 unique reads**.
- [ ] **Power selector** (`Normal 26 dBm` / `High 30 dBm`) updates read range cleanly.
- [ ] **Receive → Scan carton** reads unique EPCs.
- [ ] **Count review → Tag search** rises as you move closer to a tag.
- [ ] Switching away from the app releases `/dev/ttyS3` so `UHFReaderDemo_260509` still works.

> Note: You can keep or later remove `UHR2-HANDLE-READER-SDK/` from git — the app only needs the copied runtime files in `android/app/libs/` and `android/app/src/main/jniLibs/`.
