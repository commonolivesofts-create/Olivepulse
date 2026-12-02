/** "Good morning" / "Good afternoon" / "Good evening" for an hour of the day (0–23). */
export function greetingFor(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
