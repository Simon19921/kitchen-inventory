package app.kitcheninventory.android;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Toast;

/** What both screens share: room for the status bar and the keyboard, and opening other apps. */
final class Screens {
    private Screens() {}

    /**
     * Android 15 draws apps under the status and navigation bars: keep the content clear of them
     * and of the keyboard (Android 11 and newer; older phones do it themselves with adjustResize).
     */
    static void fitBars(Activity activity, View root) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        activity.getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    /** A link that isn't a web page (mail, phone, maps): the phone's app for it, if there is one. */
    static void openOutside(Activity activity, Uri uri) {
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, uri);
            view.addCategory(Intent.CATEGORY_BROWSABLE);
            activity.startActivity(view);
        } catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(activity, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }
}
