package io.github.subhanmammadli.murakebe

import android.content.Intent
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(MurakebePlugin::class.java)
        super.onCreate(savedInstanceState)
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    /**
     * Apps without a verified domain cannot claim every YouTube link, so the
     * share sheet is the dependable path. "Share → murakebe" lands here.
     */
    private fun handleIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
        val url = Regex("https?://\\S+").find(text)?.value ?: return
        MurakebePlugin.recordShare(url.trim().trimEnd('.', ',', ';', ')', ']', '"', '\''))
    }
}
