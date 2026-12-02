/**
 * A short, human description of a browser from its user agent, for the device list:
 * "Chrome su Windows", "Safari su iPhone", "App installata su Android"…
 * Deliberately simple: it only needs to tell the owner's own devices apart.
 */
export function describeUserAgent(userAgent: string): string {
  if (userAgent.trim() === '') return 'Dispositivo sconosciuto';
  return `${detectBrowser(userAgent)} su ${detectPlatform(userAgent)}`;
}

function detectBrowser(ua: string): string {
  if (/Edg(e|A|iOS)?\//.test(ua)) return 'Edge';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'Firefox';
  if (ua.includes('SamsungBrowser/')) return 'Samsung Internet';
  if (/Chrome\/|CriOS\//.test(ua)) return 'Chrome';
  if (ua.includes('Safari/')) return 'Safari';
  if (/curl\//i.test(ua)) return 'curl';
  return 'Browser';
}

function detectPlatform(ua: string): string {
  if (ua.includes('iPhone')) return 'iPhone';
  if (ua.includes('iPad')) return 'iPad';
  if (ua.includes('Android')) return 'Android';
  if (ua.includes('Windows')) return 'Windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'Mac';
  if (ua.includes('CrOS')) return 'ChromeOS';
  if (ua.includes('Linux')) return 'Linux';
  return 'sistema sconosciuto';
}
