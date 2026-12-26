package br.com.minhajornada;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE);
        long at = prefs.getLong("at", 0L);
        if (at > System.currentTimeMillis()) {
            try {
                AlarmScheduler.schedule(context, at);
            } catch (SecurityException ignored) {
                // A Activity tenta restaurar quando a permissão for concedida.
            }
        }
    }
}
