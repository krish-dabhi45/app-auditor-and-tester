// The emulator check's test app (.github/workflows/emulator.yml): `flutter create`'s app with two switches —
// --el hang_ms N: the first touch once the app is on screen puts the main thread to sleep N ms while handling it, so the
// next touches wait (a real "isn't responding": Android drops touches for a window that has not drawn yet, so a sleep at
// startup on a slow emulator never becomes one); --ez crash true: throws 1.5 s after resuming (a real "has stopped").
package com.afci.emuapp

import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    private var hung = false

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        val hang = intent.getLongExtra("hang_ms", 0L)
        if (hang > 0 && !hung) { hung = true; Thread.sleep(hang) }
        return super.dispatchTouchEvent(ev)
    }

    override fun onResume() {
        super.onResume()
        if (intent.getBooleanExtra("crash", false)) Handler(Looper.getMainLooper()).postDelayed({ throw RuntimeException("emucheck: crash on purpose") }, 1500)
    }
}
