package br.com.minhajornada;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        String event = intent.getStringExtra("event");
        if ("NOTIFICATION".equals(event)) {
            JourneyNotification.showReminder(context);
        } else if ("ALARM".equals(event)) {
            ContextCompat.startForegroundService(context,
                new Intent(context, AlarmService.class));
        }
    }
}
