'use client';

import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, RotateCcw, Save } from 'lucide-react';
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
    setSavedToast('Preferences saved');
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
    setSavedToast('Baseline reset to defaults');
    setTimeout(() => setSavedToast(null), 4000);
  };

  if (!settings) {
    return (
      <div className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-6 text-[13px] text-[#5e554a]">
        Loading preferences
      </div>
    );
  }

  return (
    <div className="studio-enter mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[#1f1b16]">
          Preferences &amp; calibration
        </h1>
        <p className="text-[14px] text-[#5e554a]">
          Configure persistent deviation thresholds, camera angle mode, and alerts
        </p>
      </div>

      {savedToast && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#16a34a]/30 bg-[#fdfbf7] px-4 py-2.5 text-[13px] text-[#1f1b16]">
          <CheckCircle2 className="h-4 w-4 text-[#16a34a]" strokeWidth={1.5} />
          <span>{savedToast}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-6 shadow-[0_1px_2px_rgba(31,27,22,0.05)]"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#1f1b16]">
              Reminder persistence threshold (s)
            </label>
            <input
              type="number"
              min={2}
              max={120}
              value={settings.reminderThresholdSec}
              onChange={(e) =>
                setSettings({ ...settings, reminderThresholdSec: Number(e.target.value) })
              }
              className="font-mono-tabular h-9 w-full rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-[13px] text-[#1f1b16]"
            />
            <p className="mt-1 text-[12px] text-[#7b7266]">
              Alerts fire only when poor posture lasts this long
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#1f1b16]">
              Reminder cooldown (s)
            </label>
            <input
              type="number"
              min={5}
              max={300}
              value={settings.reminderCooldownSec}
              onChange={(e) =>
                setSettings({ ...settings, reminderCooldownSec: Number(e.target.value) })
              }
              className="font-mono-tabular h-9 w-full rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-[13px] text-[#1f1b16]"
            />
            <p className="mt-1 text-[12px] text-[#7b7266]">
              Minimum delay between consecutive reminders
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#1f1b16]">
              Camera perspective mode
            </label>
            <select
              value={settings.viewMode}
              onChange={(e) =>
                setSettings({ ...settings, viewMode: e.target.value as CameraViewMode })
              }
              className="h-9 w-full rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-[13px] text-[#1f1b16]"
            >
              <option value="auto">Auto-detect</option>
              <option value="side">Side view (forward head and slouch)</option>
              <option value="front">Front view (shoulder tilt and lean)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#1f1b16]">
              LSTM deviation sensitivity
            </label>
            <select
              value={settings.sensitivity}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sensitivity: e.target.value as SystemSettings['sensitivity'],
                })
              }
              className="h-9 w-full rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-[13px] text-[#1f1b16]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 border-t border-[rgba(31,27,22,0.09)] pt-4">
          <div className="flex items-center justify-between text-[13px]">
            <div>
              <p className="font-medium text-[#1f1b16]">Audio chime</p>
              <p className="text-[12px] text-[#7b7266]">
                Play a two-tone cue when poor posture persists
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.audioAlertsEnabled}
              onChange={(e) =>
                setSettings({ ...settings, audioAlertsEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-[#c2410c]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <div>
              <p className="font-medium text-[#1f1b16]">Browser desktop notifications</p>
              <p className="text-[12px] text-[#7b7266]">
                Receive alerts while working in other tabs
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRequestNotifications}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[rgba(31,27,22,0.12)] bg-[#efe9df] px-3 text-[12px] font-medium text-[#1f1b16] hover:bg-[#ebe4d8]"
              >
                <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Grant permission</span>
              </button>
              <input
                type="checkbox"
                checked={settings.browserNotificationsEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, browserNotificationsEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-[#c2410c]"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-[#1f1b16] px-4 text-[13px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[#332c24]"
          >
            <Save className="h-4 w-4" strokeWidth={1.5} />
            <span>Save preferences</span>
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 text-[13px] shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
        <div>
          <h2 className="font-medium text-[#1f1b16]">Calibrated baseline</h2>
          <p className="font-mono-tabular mt-1 text-[12px] text-[#5e554a]">
            Head {(calibration?.features.headInclination ?? 10).toFixed(1)}° · Torso{' '}
            {(calibration?.features.torsoInclination ?? 4).toFixed(1)}° · Shoulder{' '}
            {(calibration?.features.shoulderTilt ?? 0).toFixed(1)}° · Samples{' '}
            {calibration?.sampleCount ?? 0}
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetBaseline}
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[rgba(31,27,22,0.12)] bg-[#efe9df] px-3.5 font-medium text-[#1f1b16] hover:bg-[#ebe4d8]"
        >
          <RotateCcw className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} />
          <span>Reset baseline</span>
        </button>
      </div>
    </div>
  );
}
