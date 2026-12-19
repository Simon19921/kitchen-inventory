package app.kitcheninventory.android;

import android.content.Intent;
import android.net.Uri;

/** The web app's address and the screens the Android app opens in it. */
final class Links {
    /** The live web app: updates to it reach this app without reinstalling. */
    static final String APP = "https://kitchen-inventory.simon-charbonneau.workers.dev/";
    static final String APP_HOST = Uri.parse(APP).getHost();

    /** Extras from BrowserActivity's "Use this recipe": the page and its text. */
    static final String EXTRA_PAGE = "app.kitcheninventory.android.PAGE";
    static final String EXTRA_TEXT = "app.kitcheninventory.android.TEXT";

    /** The server reads a recipe's text from 40 characters. */
    static final int MIN_TEXT = 40;

    private Links() {}

    static boolean isApp(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && APP_HOST.equals(uri.getHost());
    }

    static boolean isWeb(Uri uri) {
        String s = uri == null ? null : uri.getScheme();
        return "https".equals(s) || "http".equals(s);
    }

    /**
     * The screen to open for an intent: a recipe from the in-app browser or shared from another
     * app goes to "Add a recipe" (/recipes/link); anything else opens the home screen. The text
     * goes after #text= : it is never sent to the server in the address, which has a length limit.
     */
    static String screenFor(Intent intent) {
        if (intent == null) return APP;
        String page = intent.getStringExtra(EXTRA_PAGE);
        if (page != null) {
            String text = intent.getStringExtra(EXTRA_TEXT);
            // Too short to be a recipe: the AI reads the page itself (Google fetches it).
            return recipeScreen("url=" + Uri.encode(page), text != null && text.trim().length() >= MIN_TEXT ? text : null);
        }
        if (Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())) {
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (text == null || text.toString().trim().isEmpty()) return APP;
            String query = subject == null || subject.trim().isEmpty() ? "" : "title=" + Uri.encode(subject.trim());
            return recipeScreen(query, text.toString());
        }
        Uri data = intent.getData();
        if (isApp(data)) return data.toString();
        return APP;
    }

    private static String recipeScreen(String query, String text) {
        StringBuilder url = new StringBuilder(APP).append("recipes/link");
        if (!query.isEmpty()) url.append('?').append(query);
        // A shared link alone is fine too: the web app finds the link in the text.
        if (text != null && !text.trim().isEmpty()) url.append("#text=").append(Uri.encode(text.trim()));
        return url.toString();
    }
}
