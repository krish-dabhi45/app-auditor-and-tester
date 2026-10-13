// The emulator check's test app (.github/workflows/emulator.yml): `flutter create`'s app with two switches —
// --el hang_ms N puts the main thread to sleep N ms (a real "isn't responding"), --ez crash true throws (a real "has stopped").
package com.afci.emuapp

import android.os.Handler
import android.os.Looper
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onResume() {
        super.onResume()
        val hang = intent.getLongExtra("hang_ms", 0L)
        if (hang > 0) Handler(Looper.getMainLooper()).postDelayed({ Thread.sleep(hang) }, 1500)
        if (intent.getBooleanExtra("crash", false)) Handler(Looper.getMainLooper()).postDelayed({ throw RuntimeException("emucheck: crash on purpose") }, 1500)
    }
}
