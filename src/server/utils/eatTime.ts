const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface EatTimestamp {
  iso: string;
  display: string;
}

/**
 * Computes exact East Africa Time (EAT, UTC+3, Africa/Kampala) timestamp
 * independent of the host server's operating system timezone.
 */
export function getNowEat(date: Date = new Date()): EatTimestamp {
  const utcPlus3Ms = date.getTime() + 3 * 60 * 60 * 1000;
  const eatDate = new Date(utcPlus3Ms);

  const year = eatDate.getUTCFullYear();
  const monthIdx = eatDate.getUTCMonth();
  const month = String(monthIdx + 1).padStart(2, '0');
  const day = String(eatDate.getUTCDate()).padStart(2, '0');
  const hours = String(eatDate.getUTCHours()).padStart(2, '0');
  const minutes = String(eatDate.getUTCMinutes()).padStart(2, '0');
  const seconds = String(eatDate.getUTCSeconds()).padStart(2, '0');

  return {
    iso: `${year}-${month}-${day}T${hours}:${minutes}:${seconds}+03:00`,
    display: `${day} ${MONTH_SHORT[monthIdx]} ${year}, ${hours}:${minutes}:${seconds} EAT (UTC+3)`,
  };
}
