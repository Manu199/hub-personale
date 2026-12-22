package app.qg.screen;

import android.service.dreams.DreamService;

/** The screensaver. Not interactive: any button of the remote closes it. */
public class ScreenDream extends DreamService {
    private ScreenView screen;

    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false);
        setFullscreen(true);
        screen = new ScreenView(this);
        setContentView(screen);
    }

    @Override
    public void onDetachedFromWindow() {
        if (screen != null) screen.close();
        screen = null;
        super.onDetachedFromWindow();
    }
}
