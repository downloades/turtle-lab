import { getOrCreateDeviceId } from '../services/api';

export interface ClientDeviceEnvironment {
  device_id: string;
  os_name: string;
  browser_name: string;
  device_type: string;
  screen_resolution: string;
  window_size: string;
  device_pixel_ratio: number;
  is_split_window: boolean;
  cpu_cores: number;
  memory_gb: number | null;
  gpu_renderer: string;
  max_touch_points: number;
  is_touch: boolean;
  battery_charging: boolean | null;
  battery_level: number | null;
  is_desktop_power: boolean;
  network_type: string | null;
  language: string;
  timezone: string;
}

async function getDetailedOS(): Promise<string> {
  const ua = navigator.userAgent;
  const navAny = navigator as any;

  // 1. High-precision Windows 11 vs 10 detection using User-Agent Client Hints
  // (In modern Chromium browsers, Windows 11 platformVersion is >= 13.0.0, while Windows 10 is 1.0.0 ~ 10.0.0)
  if (navAny.userAgentData?.getHighEntropyValues) {
    try {
      const hints = await navAny.userAgentData.getHighEntropyValues(['platform', 'platformVersion']);
      const platform = hints.platform || '';
      if (/Windows/i.test(platform)) {
        if (hints.platformVersion) {
          const major = parseInt(hints.platformVersion.split('.')[0], 10);
          if (major >= 13) {
            return 'Windows 11';
          } else if (major > 0) {
            return 'Windows 10';
          }
        }
      }
    } catch (_) {}
  }

  // 2. Windows Fallbacks via User-Agent
  if (/Windows NT 10.0/i.test(ua)) {
    // If Client Hints wasn't available (e.g. Firefox)
    return 'Windows 10/11';
  }
  if (/Windows NT 6.3/i.test(ua)) return 'Windows 8.1';
  if (/Windows NT 6.2/i.test(ua)) return 'Windows 8';
  if (/Windows NT 6.1/i.test(ua)) return 'Windows 7';
  if (/Windows NT 6.0/i.test(ua)) return 'Windows Vista';
  if (/Windows NT 5.1|Windows NT 5.2/i.test(ua)) return 'Windows XP';
  if (/Windows 98|Win98/i.test(ua)) return 'Windows 98';
  if (/Windows 95|Win95/i.test(ua)) return 'Windows 95';
  if (/Windows/i.test(ua)) return 'Windows';

  // 3. Linux distributions & Unix
  if (/Ubuntu/i.test(ua)) return 'Ubuntu Linux';
  if (/Debian/i.test(ua)) return 'Debian Linux';
  if (/Fedora/i.test(ua)) return 'Fedora Linux';
  if (/Red Hat|CentOS/i.test(ua)) return 'RedHat / CentOS';
  if (/Linux/i.test(ua)) return 'Linux';

  // 4. Apple ecosystem
  if (/Mac OS X 10[._](\d+)/i.test(ua) || /Macintosh|MacIntel/i.test(ua)) return 'macOS';
  if (/iPhone/i.test(ua)) return 'iOS (iPhone)';
  if (/iPad/i.test(ua)) return 'iPadOS';

  // 5. Mobile & Other OS
  if (/Android (\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Android (\d+(\.\d+)?)/i);
    return `Android ${match ? match[1] : ''}`.trim();
  }
  if (/CrOS/i.test(ua)) return 'Chrome OS';

  const platform = navAny.userAgentData?.platform || navigator.platform || '';
  return platform || '기타 OS';
}

function getDetailedBrowser(): string {
  const ua = navigator.userAgent;

  // 1. Naver Whale
  if (/Whale\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Whale\/(\d+(\.\d+)?)/i);
    return `Naver Whale (v${match ? match[1] : ''})`;
  }
  // 2. Microsoft Edge
  if (/Edg\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Edg\/(\d+(\.\d+)?)/i);
    return `Microsoft Edge (v${match ? match[1] : ''})`;
  }
  // 3. Samsung Internet
  if (/SamsungBrowser\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/SamsungBrowser\/(\d+(\.\d+)?)/i);
    return `Samsung Internet (v${match ? match[1] : ''})`;
  }
  // 4. Opera
  if (/OPR\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/OPR\/(\d+(\.\d+)?)/i);
    return `Opera (v${match ? match[1] : ''})`;
  }
  // 5. Vivaldi
  if (/Vivaldi\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Vivaldi\/(\d+(\.\d+)?)/i);
    return `Vivaldi (v${match ? match[1] : ''})`;
  }
  // 6. Brave
  if ((navigator as any).brave && typeof (navigator as any).brave.isBrave === 'function') {
    return 'Brave Browser';
  }
  // 7. Chrome
  if (/Chrome\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Chrome\/(\d+(\.\d+)?)/i);
    return `Google Chrome (v${match ? match[1] : ''})`;
  }
  // 8. Firefox
  if (/Firefox\/(\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Firefox\/(\d+(\.\d+)?)/i);
    return `Mozilla Firefox (v${match ? match[1] : ''})`;
  }
  // 9. Safari
  if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) {
    const match = ua.match(/Version\/(\d+(\.\d+)?)/i);
    return `Apple Safari (v${match ? match[1] : ''})`;
  }
  return '기타 브라우저';
}

function getDetailedDeviceType(isTouch: boolean): string {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) && !/iPad|Tablet/i.test(ua)) {
    return '스마트폰';
  }
  if (/iPad|Tablet|PlayBook/i.test(ua) || (isTouch && window.screen.width >= 768 && window.screen.width <= 1366)) {
    return '태블릿';
  }
  return '데스크톱 PC';
}

function getDetailedNetwork(deviceType: string): string {
  const navAny = navigator as any;
  const conn = navAny.connection || navAny.mozConnection || navAny.webkitConnection;
  if (!conn) {
    return deviceType === '데스크톱 PC' ? '유선 LAN / 고속망' : '일반 네트워크';
  }

  // 1. Explicit connection type if exposed (Mobile Android Chrome etc.)
  if (conn.type) {
    if (conn.type === 'ethernet') return '유선 LAN (이더넷)';
    if (conn.type === 'wifi') return '무선 Wi-Fi';
    if (conn.type === 'cellular') {
      const eff = conn.effectiveType ? ` (${conn.effectiveType.toUpperCase()})` : '';
      return `모바일 데이터${eff}`;
    }
  }

  // 2. Desktop PC: Web browsers intentionally hide hardware NIC (Ethernet vs Wi-Fi)
  // for fingerprinting protection, returning effectiveType='4g' as the top bandwidth class.
  const downlink = conn.downlink ? ` ~${conn.downlink}Mbps` : '';
  if (deviceType === '데스크톱 PC') {
    if (conn.effectiveType === '4g') {
      return `유선 LAN / 초고속망${downlink}`;
    }
    return `유선/초고속망 (${conn.effectiveType || '광대역'}${downlink})`;
  }

  // 3. Mobile / Tablet
  if (conn.effectiveType === '4g') {
    return `초고속망 (Wi-Fi/LTE)${downlink}`;
  }
  return `${conn.effectiveType || '일반망'}${downlink}`;
}

export async function collectDeviceEnvironment(): Promise<ClientDeviceEnvironment> {
  const device_id = getOrCreateDeviceId();
  const screen_resolution = `${window.screen.width} × ${window.screen.height}`;
  const window_size = `${window.innerWidth} × ${window.innerHeight}`;
  const device_pixel_ratio = window.devicePixelRatio || 1;
  
  // If window width is significantly smaller than screen width (<= 65%), suspect split screen / windowed
  const is_split_window = window.screen.width > 800 && (window.innerWidth / window.screen.width) <= 0.65;
  const cpu_cores = navigator.hardwareConcurrency || 4;
  const memory_gb = (navigator as any).deviceMemory || null;
  const max_touch_points = navigator.maxTouchPoints || 0;
  const is_touch = max_touch_points > 0;
  const language = navigator.language || 'ko-KR';
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';

  const os_name = await getDetailedOS();
  const browser_name = getDetailedBrowser();
  let device_type = getDetailedDeviceType(is_touch);
  const network_type = getDetailedNetwork(device_type);

  // GPU extraction
  let gpu_renderer = '기본 그래픽 가속';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = (gl as any).getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const unmasked = (gl as any).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        if (unmasked) gpu_renderer = unmasked;
      }
    }
  } catch (_) {}

  // Battery info (Chrome/Edge/Whale/Samsung Internet supported via Battery Status API)
  let battery_charging: boolean | null = null;
  let battery_level: number | null = null;
  let is_desktop_power = false;

  try {
    if (typeof navigator !== 'undefined' && 'getBattery' in navigator) {
      const b: any = await (navigator as any).getBattery();
      if (b) {
        // Desktop PCs without physical battery hardware return dummy values in Chromium:
        // level = 1.0 (100%), charging = true, chargingTime = 0, dischargingTime = Infinity
        const isDummyDesktopBattery =
          b.charging === true &&
          b.level === 1.0 &&
          (b.chargingTime === 0 || b.dischargingTime === Infinity);

        if (isDummyDesktopBattery && device_type === '데스크톱 PC' && !is_touch) {
          is_desktop_power = true;
          battery_charging = null;
          battery_level = null;
        } else {
          // Physical battery in use (Laptop, Tablet, Mobile)
          battery_charging = b.charging;
          battery_level = Math.round(b.level * 100);
          is_desktop_power = false;

          // If initially labeled '데스크톱 PC' but has an active physical battery, classify as '노트북'
          if (device_type === '데스크톱 PC') {
            device_type = '노트북';
          }
        }
      }
    } else if (device_type === '데스크톱 PC') {
      is_desktop_power = true;
    }
  } catch (_) {
    if (device_type === '데스크톱 PC') {
      is_desktop_power = true;
    }
  }

  return {
    device_id,
    os_name,
    browser_name,
    device_type,
    screen_resolution,
    window_size,
    device_pixel_ratio,
    is_split_window,
    cpu_cores,
    memory_gb,
    gpu_renderer,
    max_touch_points,
    is_touch,
    battery_charging,
    battery_level,
    is_desktop_power,
    network_type,
    language,
    timezone,
  };
}
