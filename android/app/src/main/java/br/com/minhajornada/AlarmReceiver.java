package br.com.minhajornada;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if ("FIRE_ALARM".equals(intent.getAction())) {
            Intent service = new Intent(context, AlarmService.class);
            ContextCompat.startForegroundService(context, service);
        }
    }
}
