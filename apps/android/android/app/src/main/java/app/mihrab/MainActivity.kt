package app.mihrab

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(MihrabPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
