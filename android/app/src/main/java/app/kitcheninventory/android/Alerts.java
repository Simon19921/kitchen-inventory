package app.kitcheninventory.android;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Expiry alerts. A WebView can't receive web push, so the web app plans the morning alerts (and
 * the evening reminder, when it is on) of the next two weeks (apps/web/src/lib/androidAlerts.ts) and the app shows each one at its time
 * with AlarmManager, even when the app is closed. The plan is kept in the app's private storage
 * (food names and dates only) and renewed each time the app is open.
 */
final class Alerts {
    private static final String CHANNEL = "expiry";
    private static final String PREFS = "alerts";
    private static final String PLAN = "plan";
    static final String ASKED = "asked";
    /** An alert more than 6 hours late (the phone was off) is not shown. */
    private static final long LATE_MS = 6 * 60 * 60 * 1000L;
    private static final int MORNING = 1;
    static final int TEST = 2;
    /** The evening "anything eaten from the inventory?" reminder: its own place, so it never replaces an unread morning alert. */
    private static final int EVENING = 3;

    private Alerts() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /**
     * A new plan from the web app: a JSON array of { at, title, body, url }. It only holds what is
     * to come, and an alarm may ring some minutes late: an alert that is due but not shown yet
     * (showDue takes the shown ones out) stays in the plan. An empty plan clears everything: signed
     * out, or alerts switched off. Called from the page's thread, showDue from the main one: one at
     * a time, or an alert just shown would come back.
     */
    static synchronized void save(Context c, String json) {
        long now = System.currentTimeMillis();
        JSONArray next;
        try {
            next = new JSONArray(json);
        } catch (JSONException e) {
            return;
        }
        JSONArray before = next.length() > 0 ? plan(c) : new JSONArray();
        for (int i = 0; i < before.length(); i++) {
            JSONObject a = before.optJSONObject(i);
            if (a == null) continue;
            long at = a.optLong("at");
            if (at <= now && at > now - LATE_MS) next.put(a);
        }
        prefs(c).edit().putString(PLAN, next.toString()).apply();
        // Those already on screen name the food too.
        NotificationManager shown = c.getSystemService(NotificationManager.class);
        if (next.length() == 0 && shown != null) {
            shown.cancel(MORNING);
            shown.cancel(TEST);
            shown.cancel(EVENING);
        }
        scheduleNext(c);
    }

    private static JSONArray plan(Context c) {
        try {
            return new JSONArray(prefs(c).getString(PLAN, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static PendingIntent alarm(Context c) {
        Intent show = new Intent(c, AlertReceiver.class).setAction(AlertReceiver.SHOW);
        return PendingIntent.getBroadcast(c, 0, show, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Sets the alarm for the next alert of the plan (none left: no alarm). */
    static void scheduleNext(Context c) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        alarms.cancel(alarm(c));
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        JSONArray plan = plan(c);
        for (int i = 0; i < plan.length(); i++) {
            JSONObject a = plan.optJSONObject(i);
            if (a == null) continue;
            long at = a.optLong("at");
            if (at > now - LATE_MS && at < next) next = at;
        }
        if (next == Long.MAX_VALUE) return;
        // Not exact to the minute: Android may group it with other alarms to save battery.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, Math.max(next, now + 1000), alarm(c));
    }

    /** The alarm rang: shows the alert that is due (the latest one if several are), then the next alarm. */
    static synchronized void showDue(Context c) {
        long now = System.currentTimeMillis();
        JSONArray plan = plan(c);
        JSONArray rest = new JSONArray();
        JSONObject due = null;
        for (int i = 0; i < plan.length(); i++) {
            JSONObject a = plan.optJSONObject(i);
            if (a == null) continue;
            long at = a.optLong("at");
            if (at > now + 60_000) rest.put(a);
            else if (at > now - LATE_MS && (due == null || at > due.optLong("at"))) due = a;
        }
        prefs(c).edit().putString(PLAN, rest.toString()).apply();
        if (due != null) {
            String url = due.optString("url");
            show(c, due.optString("title"), due.optString("body"), url, url.startsWith("/eaten") ? EVENING : MORNING);
        }
        scheduleNext(c);
    }

    /** Shows one notification; tapping it opens that screen of the app. */
    static void show(Context c, String title, String body, String url, int id) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, c.getString(R.string.alerts_channel), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(c.getString(R.string.alerts_channel_hint));
        manager.createNotificationChannel(channel);

        // Only a screen of the app: a path such as /alert?items=… (anything else opens the inventory).
        String path = url != null && url.startsWith("/") && !url.startsWith("//") ? url.substring(1) : "inventory";
        Intent open = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse(Links.APP + path));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent tap = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_alert)
                .setColor(c.getColor(R.color.accent))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        manager.notify(id, n);
    }
}
