package app.kitcheninventory.android;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Native crash capture. When the app's own Java code crashes, one short line is saved on the phone
 * and the web page sends it at the next start (Bridge.lastCrash / clearCrash). Only the latest crash
 * is kept, and only: the root cause's class name, up to 3 code locations (File.java:line), and the
 * app version. Never the exception's message (it can hold personal data), a URL or any other content.
 */
final class Crashes {
    private static final String PREFS = "crash"; // its own file; the manifest allows no backup of any file
    private static final String LAST = "last";
    private static final String OWN = "app.kitcheninventory.android.";
    private static final int CODE_MAX = 60;
    private static final int DETAIL_MAX = 300;
    private static final int FRAMES = 3;
    private static final int CAUSES_MAX = 20;
    private static final String DETAIL_CHARS = "_.:$@/ ()<>-";

    private static boolean installed;
    private static boolean saving;

    private Crashes() {}

    /** Once per process (called by App.onCreate, which runs before any activity, receiver or provider). */
    static synchronized void install(Context context) {
        if (installed) return;
        installed = true;
        final Context app = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                save(app, error);
            } catch (Throwable ignored) {
                // Whatever happens here, Android must still see the crash.
            }
            if (previous != null) previous.uncaughtException(thread, error);
        });
    }

    /** Saves a crash, synchronously (the process is dying). Never throws, not even on an OutOfMemoryError. */
    static void save(Context context, Throwable error) {
        try {
            String[] d = describe(error);
            put(context, d[0], d[1]);
        } catch (Throwable ignored) {
            // Nothing more can be done.
        }
    }

    /** A crash without an exception, such as the WebView's renderer dying. */
    static void saveCode(Context context, String code, String detail) {
        try {
            put(context, clean(code, "Unknown", CODE_MAX, "_"), clean(detail, "", DETAIL_MAX, DETAIL_CHARS));
        } catch (Throwable ignored) {
            // Never throws.
        }
    }

    private static synchronized void put(Context context, String code, String detail) throws Exception {
        if (saving) return; // a crash while saving: no loop
        saving = true;
        try {
            JSONObject json = new JSONObject();
            json.put("code", code);
            json.put("detail", detail);
            json.put("version", version(context));
            json.put("screen", "");
            prefs(context).edit().putString(LAST, json.toString()).commit();
        } finally {
            saving = false;
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The saved crash as JSON, or "". */
    static String last(Context c) {
        try {
            return prefs(c).getString(LAST, "");
        } catch (Throwable e) {
            return "";
        }
    }

    static void clear(Context c) {
        try {
            prefs(c).edit().remove(LAST).apply();
        } catch (Throwable ignored) {
            // Nothing to do.
        }
    }

    private static long lastRenderer;

    static void saveRenderer(Context context, boolean didCrash) {
        saveCode(context, "RendererGone", didCrash ? "RendererGone crashed" : "RendererGone killed");
    }

    /**
     * The WebView's render process died (the page is gone, the app is not): saves it as a crash.
     * Returns true when the screen may be recreated, false when the previous one died less than
     * 30 seconds ago (then the screen closes instead, so it can never loop). Only the main screen
     * asks: the browser screen just closes.
     */
    static synchronized boolean rendererGone(Context context, boolean didCrash) {
        saveRenderer(context, didCrash);
        long now = android.os.SystemClock.elapsedRealtime();
        boolean again = lastRenderer == 0 || now - lastRenderer > 30000L;
        lastRenderer = now;
        return again;
    }

    private static String version(Context c) {
        try {
            String v = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
            return clean(v, "", 20, "._-");
        } catch (Throwable e) {
            return "";
        }
    }

    /** { code, detail } for an error: the root cause's class name, and that name + " at " + up to 3 locations. */
    static String[] describe(Throwable error) {
        Throwable root = error;
        List<Throwable> seen = new ArrayList<>();
        for (int i = 0; root != null && i < CAUSES_MAX; i++) {
            seen.add(root);
            Throwable next = root.getCause();
            if (next == null || contains(seen, next)) break; // the end, or a cycle
            root = next;
        }
        String code = clean(className(root), "Unknown", CODE_MAX, "_");
        StackTraceElement[] trace = root == null ? null : root.getStackTrace();
        List<String> frames = frames(trace);
        StringBuilder detail = new StringBuilder(code);
        if (!frames.isEmpty()) {
            detail.append(" at ");
            for (int i = 0; i < frames.size(); i++) detail.append(i == 0 ? "" : " < ").append(frames.get(i));
        }
        return new String[] { code, clean(detail.toString(), code, DETAIL_MAX, DETAIL_CHARS) };
    }

    private static boolean contains(List<Throwable> list, Throwable t) {
        for (Throwable x : list) if (x == t) return true;
        return false;
    }

    private static String className(Throwable t) {
        if (t == null) return "";
        Class<?> c = t.getClass();
        String name = c.getSimpleName();
        if (name == null || name.isEmpty()) { // an anonymous class
            name = c.getName();
            name = name.substring(name.lastIndexOf('.') + 1);
        }
        return name;
    }

    /** Up to 3 frames as File.java:line, this app's own first, in their original order. */
    private static List<String> frames(StackTraceElement[] trace) {
        List<String> out = new ArrayList<>();
        if (trace == null) return out;
        boolean[] pick = new boolean[trace.length];
        int n = 0;
        for (int pass = 0; pass < 2 && n < FRAMES; pass++) {
            for (int i = 0; i < trace.length && n < FRAMES; i++) {
                StackTraceElement f = trace[i];
                if (f == null || pick[i] || f.getFileName() == null) continue;
                boolean own = f.getClassName() != null && f.getClassName().startsWith(OWN);
                if (own == (pass == 0)) {
                    pick[i] = true;
                    n++;
                }
            }
        }
        for (int i = 0; i < trace.length; i++) {
            if (!pick[i]) continue;
            String file = clean(trace[i].getFileName(), "", 60, "._$-");
            if (file.isEmpty()) continue;
            int line = trace[i].getLineNumber();
            out.add(line > 0 ? file + ":" + line : file);
        }
        return out;
    }

    /** Only letters, digits and the extra characters allowed; cut at max; the fallback when nothing is left. */
    private static String clean(String s, String fallback, int max, String extra) {
        if (s == null) return fallback;
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length() && b.length() < max; i++) {
            char c = s.charAt(i);
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || extra.indexOf(c) >= 0) b.append(c);
        }
        return b.length() == 0 ? fallback : b.toString();
    }
}
