import type { EmployeeWorkday } from '../../../services/employee/employee.types';

function formatDuration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (hours) parts.unshift(hours);
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

export function workdayDurations(day: EmployeeWorkday | null, now: number) {
  const until = day?.clockOutAt ? Date.parse(day.clockOutAt) : now;
  const elapsed = (start?: string, end?: string, scheduledEnd?: string) => {
    if (!start) return 0;
    const stop = end || scheduledEnd;
    return Math.max(0, (stop ? Math.min(until, Date.parse(stop)) : until) - Date.parse(start));
  };
  const gross = elapsed(day?.clockInAt);
  const rest = elapsed(day?.breakStartedAt, day?.breakEndedAt, day?.breakScheduledEndAt);
  const lunch = elapsed(day?.lunchStartedAt, day?.lunchEndedAt, day?.lunchScheduledEndAt);
  return {
    gross: formatDuration(gross),
    rest: formatDuration(rest),
    lunch: formatDuration(lunch),
    worked: formatDuration(gross - rest - lunch),
  };
}
