package app.kitcheninventory.android;

import android.app.Application;

/** Runs first in every start of the app (activity, alarm receiver, photo provider): installs the crash capture. */
public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        Crashes.install(this);
    }
}
