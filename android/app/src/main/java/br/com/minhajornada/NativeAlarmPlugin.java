package br.com.minhajornada;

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
    @PluginMethod
    public void schedule(PluginCall call) {
        long at = call.getLong("at", 0L);
        if (at <= System.currentTimeMillis()) {
            call.reject("O horário do alarme precisa estar no futuro.");
            return;
        }

        // Salva primeiro: se o Android exigir autorização, MainActivity
        // restaura o agendamento automaticamente ao voltar das configurações.
        getContext().getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE)
            .edit().putLong("at", at).apply();

        if (!AlarmScheduler.canSchedule(getContext())) {
            JSObject result = new JSObject();
            result.put("permissionRequired", true);
            call.resolve(result);
            Intent settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            return;
        }

        try {
            boolean scheduled = AlarmScheduler.schedule(getContext(), at);
            JSObject result = new JSObject();
            result.put("scheduled", scheduled);
            result.put("at", at);
            call.resolve(result);
        } catch (SecurityException error) {
            call.reject("O Android não autorizou o alarme exato.", error);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        AlarmScheduler.cancel(getContext());
        getContext().getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE)
            .edit().remove("at").apply();
        getContext().stopService(new Intent(getContext(), AlarmService.class));
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        AlarmScheduler.cancel(getContext());
        getContext().getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE)
            .edit().remove("at").apply();
        call.resolve();
    }
}
