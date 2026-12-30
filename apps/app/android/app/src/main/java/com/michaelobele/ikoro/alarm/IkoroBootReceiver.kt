package com.michaelobele.ikoro.alarm

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * WHY THIS FILE EXISTS
 *
 * AlarmManager's alarms are held by the running system, not by us, and both a
 * reboot and an app update clear them. Without this receiver every reminder in
 * the app disappears the next time the phone restarts -- which users read as
 * "the app forgot my task", not "the OS dropped my alarm".
 *
 * It is a BroadcastReceiver for the same reason as the alarm receiver: the
 * system delivers these events as broadcasts, and the work is small.
 */
class IkoroBootReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        val action = intent.action
        val isSystemChange =
            action == Intent.ACTION_TIMEZONE_CHANGED || action == Intent.ACTION_TIME_CHANGED
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED ||
            isSystemChange
        ) {
            try {
                if (IkoroAlarms.canScheduleExact(context)) {
                    IkoroAlarms.rescheduleAll(context)
                }
                if (isSystemChange) {
                    // AlarmStore has no dueDate/dueTime: ask JS to re-derive alarmAt.
                    IkoroAlarmPlugin.notifyTimeChanged()
                }
            } catch (error: Exception) {
                // Never let this escape: a crash inside a boot receiver is
                // reported against the alarm app at a moment the user cannot
                // connect to anything they did.
                Log.e(TAG, "could not re-arm alarms after $action", error)
            }
        }
    }

    private companion object {
        const val TAG = "IkoroBootReceiver"
    }
}
