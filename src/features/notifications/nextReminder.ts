/** Find the next Monday target in an IANA zone. Delivery may be delayed by quiet hours or the scheduler. */
export function nextMondayTarget(now: number, zone: string, hour: number): number | null {
  if (!Number.isFinite(now) || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    // IANA offsets can include 30 or 45 minutes. Scheduler checks are on quarter hours.
    const step = 15 * 60 * 1000;
    for (let time = Math.ceil(now / step) * step; time <= now + 8 * 86400 * 1000; time += step) {
      const parts = Object.fromEntries(formatter.formatToParts(time).map(part => [part.type, part.value]));
      if (parts.weekday === 'Mon' && Number(parts.hour) === hour && parts.minute === '00') return time;
    }
  } catch {
    // Invalid or unsupported zones should never be silently treated as UTC.
  }
  return null;
}

export function formatDeviceTime(time: number): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(time);
}
