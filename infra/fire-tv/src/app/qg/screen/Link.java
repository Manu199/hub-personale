package app.qg.screen;

import android.content.Context;
import android.net.Uri;

/** The private link of the QG screen: kept only on this device, never inside the app's file. */
final class Link {
    private static final String STORE = "screen";
    private static final String KEY = "link";

    private Link() {}

    /** Only `https://…/schermo#secret`: nothing else is ever opened. */
    static boolean isValid(String link) {
        if (link == null) return false;
        Uri uri = Uri.parse(link);
        String secret = uri.getFragment();
        return "https".equals(uri.getScheme())
                && uri.getHost() != null
                && "/schermo".equals(uri.getPath())
                && secret != null
                && !secret.isEmpty();
    }

    static String read(Context context) {
        return context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(KEY, null);
    }

    static void save(Context context, String link) {
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY, link)
                .commit();
    }
}
