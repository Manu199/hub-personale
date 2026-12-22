package app.qg.screen;

import android.app.Activity;
import android.os.Bundle;
import android.view.WindowManager;

/** Shows the page as a normal app; Back closes it. */
public class ScreenActivity extends Activity {
    private ScreenView screen;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        screen = new ScreenView(this);
        setContentView(screen);
    }

    @Override
    protected void onDestroy() {
        screen.close();
        super.onDestroy();
    }
}
