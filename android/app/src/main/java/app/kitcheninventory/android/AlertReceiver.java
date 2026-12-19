package app.kitcheninventory.android;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The alarm of an expiry alert, and the phone restarting or the app being updated (alarms are lost then). */
public final class AlertReceiver extends BroadcastReceiver {
    static final String SHOW = "app.kitcheninventory.android.SHOW_ALERT";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (SHOW.equals(intent.getAction())) Alerts.showDue(context);
        else Alerts.scheduleNext(context);
    }
}
