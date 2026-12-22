package app.qg.screen;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** `am broadcast … --es link <address>` from install.sh; answers 1 when the link was saved. */
public class LinkReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String link = intent.getStringExtra("link");
        boolean valid = Link.isValid(link);
        if (valid) Link.save(context, link);
        if (isOrderedBroadcast()) setResultCode(valid ? 1 : Activity.RESULT_CANCELED);
    }
}
