package com.stockcontrol.rfid;

import android.os.Bundle;
import android.view.KeyEvent;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Exact pistol-grip trigger keycode confirmed from `UHFReaderDemo_LC` (`ReadFragment6c.java`).
    private static final int TRIGGER_KEYCODE = 619;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RfidReaderPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == TRIGGER_KEYCODE && event.getRepeatCount() == 0) {
            RfidReaderPlugin.dispatchTrigger("down");
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (keyCode == TRIGGER_KEYCODE) {
            RfidReaderPlugin.dispatchTrigger("up");
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }
}
