'use client';

import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, RotateCcw, Save, Sliders } from 'lucide-react';
import { postureApi } from '@/lib/api';
import { CalibrationBaseline, CameraViewMode, SystemSettings } from '@/types/posture';

export default function SettingsPage() {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [calibration, setCalibration] = useState<CalibrationBaseline | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([postureApi.getSettings(), postureApi.getCalibration()])
      .then(([cfg, cal]) => {
        setSettings(cfg);
        setCalibration(cal);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const updated = await postureApi.updateSettings(settings);
    setSettings(updated);
    setSavedToast('Preferences saved to Express backend.');
    setTimeout(() => setSavedToast(null), 4000);
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const permission = await Notification.requestPermission();
    if (permission === 'granted' && settings) {
      setSettings({ ...settings, browserNotificationsEnabled: true });
    }
  };

  const handleResetBaseline = async () => {
    const reset = await postureApi.resetCalibration();
    setCalibration(reset);
    setSavedToast('Personalized baseline reset to ergonomic defaults.');
    setTimeout(() => setSavedToast(null), 4000);
  };

  if (!settings) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-xs text-slate-400">
        Loading system settings...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-100">
          Monitoring Preferences &amp; Baseline Calibration
        </h1>
        <p className="text-xs text-slate-400">
          Configure persistent deviation reminder thresholds, camera angle mode, and alerts.
        </p>
      </div>

      {savedToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{savedToast}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Sliders className="h-4 w-4 text-sky-400" />
          Temporal Analysis &amp; Reminder Thresholds
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Reminder Persistence Threshold (seconds)
            </label>
            <input
              type="number"
              min={2}
              max={120}
              value={settings.reminderThresholdSec}
              onChange={(e) =>
                setSettings({ ...settings, reminderThresholdSec: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Only issues reminders when poor posture persists continuously for this duration.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Reminder Cooldown (seconds)
            </label>
            <input
              type="number"
              min={5}
              max={300}
              value={settings.reminderCooldownSec}
              onChange={(e) =>
                setSettings({ ...settings, reminderCooldownSec: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Minimum gap between consecutive reminders.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Camera Perspective Mode</label>
            <select
              value={settings.viewMode}
              onChange={(e) =>
                setSettings({ ...settings, viewMode: e.target.value as CameraViewMode })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              <option value="auto">Auto-Detect (Recommended)</option>
              <option value="side">Side View (Best for Forward Head &amp; Slouch)</option>
              <option value="front">Front View (Best for Shoulder Tilt &amp; Lean)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">LSTM Deviation Sensitivity</label>
            <select
              value={settings.sensitivity}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sensitivity: e.target.value as SystemSettings['sensitivity'],
                })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              <option value="low">Low (More tolerant of movement)</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Strict posture adherence)</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between text-xs">
            <div>
              <p className="font-medium text-slate-200">Audio Reminder Chime</p>
              <p className="text-[11px] text-slate-500">
                Play a gentle two-tone chime when poor posture persists.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.audioAlertsEnabled}
              onChange={(e) =>
                setSettings({ ...settings, audioAlertsEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-medium text-slate-200">Browser Desktop Notifications</p>
              <p className="text-[11px] text-slate-500">
                Send OS notifications even when working in another browser tab.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRequestNotifications}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                <Bell className="h-3 w-3" /> Grant Permission
              </button>
              <input
                type="checkbox"
                checked={settings.browserNotificationsEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, browserNotificationsEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 text-xs">
        <div>
          <h2 className="font-semibold text-slate-100">Calibrated Personalized Baseline</h2>
          <p className="mt-1 text-slate-400">
            Head: {calibration?.features.headInclination ?? 10}° &bull; Torso:{' '}
            {calibration?.features.torsoInclination ?? 4}° &bull; Shoulder Tilt:{' '}
            {calibration?.features.shoulderTilt ?? 0}° &bull; Samples:{' '}
            {calibration?.sampleCount ?? 0}
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetBaseline}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-medium text-slate-300 hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Baseline
        </button>
      </div>
    </div>
  );
}
