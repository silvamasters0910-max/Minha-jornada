package br.com.minhajornada;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeAlarmPlugin.class);
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this,
                new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7414);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Ao voltar da tela "Alarmes e lembretes", restaura o alarme
        // que ficou salvo antes de o Android solicitar a autorização.
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        long at = getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE)
            .getLong("at", 0L);
        if (at > System.currentTimeMillis() && AlarmScheduler.canSchedule(this)) {
            try {
                AlarmScheduler.schedule(this, at);
            } catch (SecurityException ignored) { }
        }
    }
}
