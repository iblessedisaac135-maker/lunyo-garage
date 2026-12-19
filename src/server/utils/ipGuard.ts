/**
 * Checks whether a hostname or IP literal resolves to localhost or a private/internal network.
 * Written without `node:net` so it runs identically on Node.js and Cloudflare Workers.
 */
export function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower || lower === 'localhost' || lower.endsWith('.local')) {
    return true;
  }

  // IPv4 literal check
  const ipv4Parts = lower.split('.');
  if (ipv4Parts.length === 4 && ipv4Parts.every((part) => /^\d{1,3}$/.test(part))) {
    const nums = ipv4Parts.map(Number);
    if (nums.every((n) => n >= 0 && n <= 255)) {
      if (nums[0] === 10 || nums[0] === 127 || nums[0] === 0) return true;
      if (nums[0] === 169 && nums[1] === 254) return true;
      if (nums[0] === 172 && nums[1] >= 16 && nums[1] <= 31) return true;
      if (nums[0] === 192 && nums[1] === 168) return true;
      return false;
    }
  }

  // IPv6 literal check (including IPv4-mapped IPv6 addresses)
  if (lower.includes(':')) {
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrLocalHostname(lower.slice('::ffff:'.length));
    }
  }

  return false;
}
