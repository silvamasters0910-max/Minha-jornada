package br.com.minhajornada;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {
    private PendingIntent alarmIntent(String action) {
        Intent intent = new Intent(getContext(), AlarmReceiver.class);
        intent.setAction(action);
        return PendingIntent.getBroadcast(getContext(), 7412, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        long at = call.getLong("at", 0L);
        if (at <= System.currentTimeMillis()) {
            call.reject("O horário do alarme precisa estar no futuro.");
            return;
        }
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        if (Build.VERSION.SDK_INT >= 31 && !manager.canScheduleExactAlarms()) {
            JSObject result = new JSObject();
            result.put("permissionRequired", true);
            call.resolve(result);
            Intent settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            return;
        }
        getContext().getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE).edit().putLong("at", at).apply();
        manager.setAlarmClock(new AlarmManager.AlarmClockInfo(at, alarmIntent("SHOW_ALARM")),
            alarmIntent("FIRE_ALARM"));
        JSObject result = new JSObject();
        result.put("scheduled", true);
        result.put("at", at);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        manager.cancel(alarmIntent("FIRE_ALARM"));
        getContext().getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE).edit().remove("at").apply();
        getContext().stopService(new Intent(getContext(), AlarmService.class));
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        manager.cancel(alarmIntent("FIRE_ALARM"));
        getContext().getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE).edit().remove("at").apply();
        call.resolve();
    }
}
