package com.stockcontrol.rfid;

import android.bld.ScanManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.gg.reader.api.dal.GClient;
import com.gg.reader.api.dal.HandlerTagEpcLog;
import com.gg.reader.api.dal.HandlerTagEpcOver;
import com.gg.reader.api.protocol.gx.EnumG;
import com.gg.reader.api.protocol.gx.LogBaseEpcInfo;
import com.gg.reader.api.protocol.gx.LogBaseEpcOver;
import com.gg.reader.api.protocol.gx.MsgAppGetBaseVersion;
import com.gg.reader.api.protocol.gx.MsgAppGetReaderInfo;
import com.gg.reader.api.protocol.gx.MsgBaseGetFreqRange;
import com.gg.reader.api.protocol.gx.MsgBaseGetPower;
import com.gg.reader.api.protocol.gx.MsgBaseInventoryEpc;
import com.gg.reader.api.protocol.gx.MsgBaseSetFreqRange;
import com.gg.reader.api.protocol.gx.MsgBaseSetPower;
import com.gg.reader.api.protocol.gx.MsgBaseStop;
import com.gg.reader.api.protocol.gx.ParamEpcFilter;
import com.gg.reader.api.utils.FrequencyUtils;

import java.io.FileWriter;
import java.util.Hashtable;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Capacitor plugin bridging the web app (`src/lib/reader.js`) to the CX1000 UHF module
 * via the vendor `reader.jar` SDK (`com.gg.reader.api.dal.GClient`).
 *
 * Hardware details verified from the supplier's `UHFReaderDemo_LC` source:
 * - GPIO power file: `/proc/gpiocontrol/set_uhf` ("1" = on + 300ms wait, "0" = off)
 * - Serial port: `/dev/ttyS3:460800` (fallback `/dev/ttyS3:115200`)
 * - Frequency band index 4: `865.700 - 868.100 MHz` (ETSI / India)
 * - Pistol trigger keycode: `619`
 */
@CapacitorPlugin(name = "RfidReader")
public class RfidReaderPlugin extends Plugin {

    private static final String TAG = "RfidReaderPlugin";
    private static final String UHF_POWER_GPIO = "/proc/gpiocontrol/set_uhf";
    private static final String SERIAL_PORT = "/dev/ttyS3";
    private static final int[] BAUD_RATES = {460800, 115200};
    /** `FrequencyUtils.indexGetFre(4)` -> `865.700 - 868.100 MHz` (ETSI / India). */
    private static final int DEFAULT_INDIA_FREQ_INDEX = 4;
    private static final String BARCODE_ACTION = "scan.rcv.message";

    private static RfidReaderPlugin instance;

    private final GClient client = new GClient();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Object lock = new Object();
    private ToneGenerator toneGenerator;
    private long lastBeepMs = 0L;
    private ScanManager scanManager;
    private boolean scanReceiverRegistered = false;
    private PluginCall pendingBarcodeCall;

    private final BroadcastReceiver barcodeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            byte[] raw = intent.getByteArrayExtra("barocode");
            int len = intent.getIntExtra("length", 0);
            if (raw == null || len <= 0) return;
            String code = new String(raw, 0, Math.min(len, raw.length)).trim();
            if (code.isEmpty()) return;

            JSObject ev = new JSObject();
            ev.put("code", code);
            notifyListeners("barcodeRead", ev);

            PluginCall call = pendingBarcodeCall;
            if (call != null) {
                pendingBarcodeCall = null;
                try { if (scanManager != null) scanManager.stopDecode(); } catch (Exception ignored) {}
                JSObject ret = new JSObject();
                ret.put("code", code);
                call.resolve(ret);
            }
        }
    };

    private volatile boolean connected = false;
    private volatile boolean scanning = false;
    private volatile int currentPowerDbm = 26;
    private volatile String lastError = null;
    private volatile String baseVersion = "";
    private volatile String serialNo = "";
    private volatile String regionLabel = "";

    @Override
    public void load() {
        super.load();
        instance = this;
        try {
            toneGenerator = new ToneGenerator(AudioManager.STREAM_MUSIC, 80);
        } catch (Exception e) {
            Log.w(TAG, "ToneGenerator unavailable", e);
        }
        registerCallbacks();
        initBarcodeScanner();
        executor.execute(this::ensureConnectedLocked);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        registerBarcodeReceiver();
        executor.execute(this::ensureConnectedLocked);
    }

    @Override
    protected void handleOnPause() {
        unregisterBarcodeReceiver();
        if (pendingBarcodeCall != null) {
            pendingBarcodeCall.resolve(new JSObject().put("code", (String) null));
            pendingBarcodeCall = null;
        }
        try { if (scanManager != null) scanManager.stopDecode(); } catch (Exception ignored) {}
        executor.execute(this::disconnectLocked);
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        unregisterBarcodeReceiver();
        try { if (scanManager != null) scanManager.stopDecode(); } catch (Exception ignored) {}
        if (toneGenerator != null) {
            try { toneGenerator.release(); } catch (Exception ignored) {}
            toneGenerator = null;
        }
        executor.execute(() -> {
            disconnectLocked();
            executor.shutdown();
        });
        super.handleOnDestroy();
    }

    private void initBarcodeScanner() {
        try {
            scanManager = ScanManager.getDefaultInstance(getContext());
            registerBarcodeReceiver();
        } catch (Exception e) {
            Log.w(TAG, "Barcode ScanManager unavailable", e);
            scanManager = null;
        }
    }

    private void registerBarcodeReceiver() {
        if (scanReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter(BARCODE_ACTION);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getContext().registerReceiver(barcodeReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                getContext().registerReceiver(barcodeReceiver, filter);
            }
            scanReceiverRegistered = true;
        } catch (Exception e) {
            Log.w(TAG, "Failed to register barcode receiver", e);
        }
    }

    private void unregisterBarcodeReceiver() {
        if (!scanReceiverRegistered) return;
        try {
            getContext().unregisterReceiver(barcodeReceiver);
        } catch (Exception ignored) {}
        scanReceiverRegistered = false;
    }

    private void registerCallbacks() {
        client.onTagEpcLog = new HandlerTagEpcLog() {
            @Override
            public void log(String readerName, LogBaseEpcInfo info) {
                if (info == null || info.getResult() != 0) return;
                String epc = info.getEpc();
                if (epc == null || epc.isEmpty()) return;

                int rssiDbm = info.getRssidBm();
                int rssiRaw = info.getRssi();

                JSObject data = new JSObject();
                data.put("epc", epc);
                // Prefer negative dBm when the module provides it; otherwise send raw 0-255 scale.
                if (rssiDbm < 0) {
                    data.put("rssi", rssiDbm);
                }
                data.put("rssiRaw", rssiRaw);
                data.put("count", 1);
                notifyListeners("tagRead", data);
            }
        };

        client.onTagEpcOver = new HandlerTagEpcOver() {
            @Override
            public void log(String readerName, LogBaseEpcOver info) {
                scanning = false;
            }
        };
    }

    private boolean writeUhfPower(String state) {
        try (FileWriter fw = new FileWriter(UHF_POWER_GPIO)) {
            fw.write(state);
            fw.flush();
            if ("1".equals(state)) {
                Thread.sleep(300);
            }
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Failed to write UHF GPIO power=" + state, e);
            lastError = "GPIO power error: " + e.getMessage();
            return false;
        }
    }

    private boolean ensureConnectedLocked() {
        synchronized (lock) {
            if (connected) return true;
            lastError = null;
            writeUhfPower("1");

            for (int baud : BAUD_RATES) {
                String target = SERIAL_PORT + ":" + baud;
                try {
                    if (client.openAndroidSerial(target, 0)) {
                        MsgBaseStop stop = new MsgBaseStop();
                        client.sendSynMsg(stop, 1500);
                        if (stop.getRtCode() == 0) {
                            connected = true;
                            ensureIndiaFrequencyLocked();
                            readModuleInfoLocked();
                            Log.i(TAG, "Connected to UHF reader on " + target + " (" + regionLabel + ")");
                            return true;
                        }
                        client.close();
                    }
                } catch (Exception e) {
                    Log.e(TAG, "Failed opening " + target, e);
                    lastError = e.getMessage();
                    try { client.close(); } catch (Exception ignored) {}
                }
            }
            if (lastError == null) {
                lastError = "Could not open UHF serial port " + SERIAL_PORT;
            }
            connected = false;
            return false;
        }
    }

    private void ensureIndiaFrequencyLocked() {
        try {
            MsgBaseGetFreqRange get = new MsgBaseGetFreqRange();
            client.sendSynMsg(get, 1000);
            if (get.getRtCode() == 0 && get.getFreqRangeIndex() != DEFAULT_INDIA_FREQ_INDEX) {
                MsgBaseSetFreqRange set = new MsgBaseSetFreqRange();
                set.setFreqRangeIndex(DEFAULT_INDIA_FREQ_INDEX);
                client.sendSynMsg(set, 1500);
                Log.i(TAG, "Switched frequency band from index " + get.getFreqRangeIndex()
                    + " to " + DEFAULT_INDIA_FREQ_INDEX + " (rtCode=" + set.getRtCode() + ")");
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not set India frequency band", e);
        }
    }

    private void readModuleInfoLocked() {
        try {
            MsgAppGetBaseVersion ver = new MsgAppGetBaseVersion();
            client.sendSynMsg(ver, 1000);
            if (ver.getRtCode() == 0 && ver.getBaseVersions() != null) {
                baseVersion = ver.getBaseVersions();
            }

            MsgAppGetReaderInfo info = new MsgAppGetReaderInfo();
            client.sendSynMsg(info, 1000);
            if (info.getRtCode() == 0 && info.getReaderSerialNumber() != null) {
                serialNo = info.getReaderSerialNumber();
            }

            MsgBaseGetPower pwr = new MsgBaseGetPower();
            client.sendSynMsg(pwr, 1000);
            if (pwr.getRtCode() == 0 && pwr.getDicPower() != null && pwr.getDicPower().containsKey(1)) {
                currentPowerDbm = pwr.getDicPower().get(1);
            }

            MsgBaseGetFreqRange freq = new MsgBaseGetFreqRange();
            client.sendSynMsg(freq, 1000);
            if (freq.getRtCode() == 0) {
                List<String> pts = FrequencyUtils.indexGetFre(freq.getFreqRangeIndex());
                if (pts != null && !pts.isEmpty()) {
                    regionLabel = pts.get(0) + " - " + pts.get(pts.size() - 1) + " MHz";
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not query module metadata", e);
        }
    }

    private void disconnectLocked() {
        synchronized (lock) {
            if (scanning) {
                try { client.sendSynMsg(new MsgBaseStop(), 1000); } catch (Exception ignored) {}
                scanning = false;
            }
            if (connected) {
                try { client.close(); } catch (Exception ignored) {}
                connected = false;
            }
            writeUhfPower("0");
        }
    }

    @PluginMethod
    public void scanBarcode(PluginCall call) {
        if (scanManager == null) {
            initBarcodeScanner();
        }
        if (scanManager == null) {
            call.reject("Barcode scanner unavailable on this device.");
            return;
        }
        try {
            registerBarcodeReceiver();
            if (pendingBarcodeCall != null) {
                pendingBarcodeCall.resolve(new JSObject().put("code", (String) null));
            }
            pendingBarcodeCall = call;
            if (!scanManager.isScannerOpen()) {
                scanManager.openScanner();
            }
            // Broadcast mode (0) delivers decoded bytes via "scan.rcv.message".
            scanManager.setOPMode(0);
            scanManager.startDecode();
        } catch (Exception e) {
            pendingBarcodeCall = null;
            call.reject("Barcode scan failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopBarcode(PluginCall call) {
        if (pendingBarcodeCall != null) {
            pendingBarcodeCall.resolve(new JSObject().put("code", (String) null));
            pendingBarcodeCall = null;
        }
        try {
            if (scanManager != null) scanManager.stopDecode();
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url", null);
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing URL");
            return;
        }
        try {
            Uri uri = Uri.parse(url);
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            intent.setPackage("com.android.chrome");
            try {
                getContext().startActivity(intent);
            } catch (Exception noChrome) {
                intent.setPackage(null);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open link: " + e.getMessage());
        }
    }

    @PluginMethod
    public void beep(PluginCall call) {
        long now = System.currentTimeMillis();
        if (toneGenerator != null && now - lastBeepMs >= 70) {
            lastBeepMs = now;
            try {
                toneGenerator.startTone(ToneGenerator.TONE_PROP_BEEP, 45);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    @PluginMethod
    public void setRegion(PluginCall call) {
        int index = call.getInt("index", DEFAULT_INDIA_FREQ_INDEX);
        executor.execute(() -> {
            synchronized (lock) {
                if (!ensureConnectedLocked()) {
                    call.reject(lastError != null ? lastError : "UHF reader not connected");
                    return;
                }
                if (scanning) {
                    client.sendSynMsg(new MsgBaseStop(), 1000);
                    scanning = false;
                }
                MsgBaseSetFreqRange set = new MsgBaseSetFreqRange();
                set.setFreqRangeIndex(index);
                client.sendSynMsg(set, 1500);
                if (set.getRtCode() == 0) {
                    readModuleInfoLocked();
                    JSObject ret = new JSObject();
                    ret.put("index", index);
                    ret.put("region", regionLabel);
                    call.resolve(ret);
                } else {
                    call.reject("setRegion failed: " + set.getRtMsg());
                }
            }
        });
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        executor.execute(() -> {
            boolean ok = ensureConnectedLocked();
            JSObject ret = new JSObject();
            ret.put("sdkWired", true);
            ret.put("ready", ok);
            ret.put("model", baseVersion.isEmpty() ? "CX1000" : "CX1000 (Base " + baseVersion + ")");
            if (!serialNo.isEmpty()) ret.put("serialNo", serialNo);
            ret.put("region", regionLabel.isEmpty() ? "865.700 - 868.100 MHz" : regionLabel);
            ret.put("powerDbm", currentPowerDbm);
            ret.put("message", ok
                ? "Hardware reader connected."
                : (lastError != null ? lastError : "Unable to connect to UHF module."));
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void setPower(PluginCall call) {
        int requested = call.getInt("dbm", 26);
        int clamped = Math.max(5, Math.min(33, requested));
        executor.execute(() -> {
            synchronized (lock) {
                if (!ensureConnectedLocked()) {
                    call.reject(lastError != null ? lastError : "UHF reader not connected");
                    return;
                }
                if (scanning) {
                    client.sendSynMsg(new MsgBaseStop(), 1000);
                    scanning = false;
                }
                MsgBaseSetPower msg = new MsgBaseSetPower();
                Hashtable<Integer, Integer> table = new Hashtable<>();
                table.put(1, clamped);
                msg.setDicPower(table);
                client.sendSynMsg(msg, 1500);
                if (msg.getRtCode() == 0) {
                    currentPowerDbm = clamped;
                    JSObject ret = new JSObject();
                    ret.put("dbm", clamped);
                    call.resolve(ret);
                } else {
                    call.reject("setPower failed: " + msg.getRtMsg());
                }
            }
        });
    }

    @PluginMethod
    public void startInventory(PluginCall call) {
        int requestedDbm = call.getInt("powerDbm", currentPowerDbm);
        String filterEpc = call.getString("filterEpc", null);
        int clamped = Math.max(5, Math.min(33, requestedDbm));

        executor.execute(() -> {
            synchronized (lock) {
                if (!ensureConnectedLocked()) {
                    call.reject(lastError != null ? lastError : "UHF reader not connected");
                    return;
                }
                client.sendUnsynMsg(new MsgBaseStop());

                if (clamped != currentPowerDbm) {
                    MsgBaseSetPower pwr = new MsgBaseSetPower();
                    Hashtable<Integer, Integer> table = new Hashtable<>();
                    table.put(1, clamped);
                    pwr.setDicPower(table);
                    client.sendSynMsg(pwr, 1500);
                    if (pwr.getRtCode() == 0) {
                        currentPowerDbm = clamped;
                    }
                }

                MsgBaseInventoryEpc msg = new MsgBaseInventoryEpc();
                msg.setAntennaEnable(EnumG.AntennaNo_1);
                msg.setInventoryMode(EnumG.InventoryMode_Inventory);

                if (filterEpc != null && !filterEpc.trim().isEmpty()) {
                    String hex = filterEpc.replaceAll("[\\s-]", "").toUpperCase();
                    ParamEpcFilter filter = new ParamEpcFilter();
                    filter.setArea(EnumG.ParamFilterArea_EPC);
                    filter.setBitStart(32);
                    filter.setBitLength(hex.length() * 4);
                    filter.setHexData(hex);
                    msg.setFilter(filter);
                }

                client.sendSynMsg(msg, 1500);
                if (msg.getRtCode() == 0) {
                    scanning = true;
                    JSObject ret = new JSObject();
                    ret.put("started", true);
                    ret.put("powerDbm", currentPowerDbm);
                    ret.put("filterEpc", filterEpc);
                    call.resolve(ret);
                } else {
                    scanning = false;
                    call.reject("startInventory failed: " + msg.getRtMsg());
                }
            }
        });
    }

    @PluginMethod
    public void stopInventory(PluginCall call) {
        executor.execute(() -> {
            synchronized (lock) {
                scanning = false;
                if (!connected) {
                    JSObject ret = new JSObject();
                    ret.put("stopped", true);
                    call.resolve(ret);
                    return;
                }
                MsgBaseStop stop = new MsgBaseStop();
                client.sendSynMsg(stop, 1500);
                JSObject ret = new JSObject();
                ret.put("stopped", stop.getRtCode() == 0);
                call.resolve(ret);
            }
        });
    }

    /** Called by MainActivity when the physical pistol trigger is pressed/released. */
    public static void dispatchTrigger(String state) {
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("state", state);
            instance.notifyListeners("trigger", data);
        }
    }
}
