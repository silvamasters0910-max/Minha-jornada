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
    @PluginMethod
    public void scheduleBoth(PluginCall call) {
        long notificationAt = call.getLong("notificationAt", 0L);
        long alarmAt = call.getLong("alarmAt", 0L);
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
    public void cancelBoth(PluginCall call) {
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
