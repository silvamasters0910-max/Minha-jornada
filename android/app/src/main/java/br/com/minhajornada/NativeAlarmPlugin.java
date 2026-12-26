package br.com.minhajornada;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {
    // Compatibilidade com a versão web já publicada: ela envia "at" como
    // horário do alarme (10 min antes da saída). O aviso fica 5 min antes
    // desse alarme, portanto 15 min antes da saída prevista.
    @PluginMethod
    public void getStatus(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("exactAlarmPermission", AlarmScheduler.canSchedule(context));
        result.put("notificationsEnabled",
            androidx.core.app.NotificationManagerCompat.from(context).areNotificationsEnabled());
        android.content.SharedPreferences prefs =
            context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE);
        result.put("notificationAt", prefs.getLong(AlarmScheduler.KEY_NOTIFICATION, 0L));
        result.put("alarmAt", prefs.getLong(AlarmScheduler.KEY_ALARM, 0L));
        call.resolve(result);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        long alarmAt = call.getLong("at", 0L);
        long notificationAt = alarmAt - (5L * 60L * 1000L);
        if (notificationAt <= System.currentTimeMillis()) notificationAt = 0L;
        scheduleEvents(call, notificationAt, alarmAt);
    }

    private void scheduleEvents(PluginCall call, long notificationAt, long alarmAt) {
        if (alarmAt <= System.currentTimeMillis() ||
            (notificationAt > 0L && alarmAt <= notificationAt)) {
            call.reject("Horários inválidos ou já ultrapassados.");
            return;
        }
        Context context = getContext();
        context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE)
            .edit().putLong(AlarmScheduler.KEY_NOTIFICATION, notificationAt)
            .putLong(AlarmScheduler.KEY_ALARM, alarmAt).apply();
        if (!AlarmScheduler.canSchedule(context)) {
            JSObject result = new JSObject();
            result.put("permissionRequired", true);
            call.resolve(result);
            Intent settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + context.getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(settings);
            return;
        }
        try {
            boolean scheduled = AlarmScheduler.scheduleBoth(context, notificationAt, alarmAt);
            JSObject result = new JSObject();
            result.put("scheduled", scheduled);
            result.put("notificationAt", notificationAt);
            result.put("alarmAt", alarmAt);
            call.resolve(result);
        } catch (SecurityException error) {
            call.reject("O Android não autorizou os alarmes exatos.", error);
        }
    }
    @PluginMethod
    public void scheduleBoth(PluginCall call) {
        scheduleEvents(call, call.getLong("notificationAt", 0L),
            call.getLong("alarmAt", 0L));
    }

    @PluginMethod
    public void cancelBoth(PluginCall call) {
        Context context = getContext();
        AlarmScheduler.cancelBoth(context);
        context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE)
            .edit().remove(AlarmScheduler.KEY_NOTIFICATION)
            .remove(AlarmScheduler.KEY_ALARM).apply();
        call.resolve();
    }

    // Alias para o método cancel() chamado pela versão web atual.
    @PluginMethod
    public void cancel(PluginCall call) {
        Context context = getContext();
        AlarmScheduler.cancelBoth(context);
        context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE)
            .edit().remove(AlarmScheduler.KEY_NOTIFICATION)
            .remove(AlarmScheduler.KEY_ALARM).apply();
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), AlarmService.class));
        call.resolve();
    }
}
