export function parseToDate(dateVal?: string | Date | null): Date | null {
  if (!dateVal) return null;
  let d: Date;
  if (typeof dateVal === 'string') {
    let s = dateVal.trim();
    // If it's an ISO date string without timezone info (e.g. "2026-10-05T01:23:45"), append 'Z' so it is parsed as UTC
    if (s.includes('T') && !s.endsWith('Z') && !s.includes('+') && !/[0-9]-[0-9]{2}:[0-9]{2}$/.test(s)) {
      s += 'Z';
    }
    d = new Date(s);
  } else {
    d = dateVal;
  }
  if (isNaN(d.getTime())) return null;
  return d;
}

export function formatTimeKST(dateVal?: string | Date | null): string {
  const d = parseToDate(dateVal);
  if (!d) return '-';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${min}:${ss}`;
}

export function formatDateTimeKST(dateVal?: string | Date | null): string {
  const d = parseToDate(dateVal);
  if (!d) return '-';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

export function splitDateTimeKST(dateVal?: string | Date | null): { date: string; time: string } | null {
  const d = parseToDate(dateVal);
  if (!d) return null;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    time: `${hh}:${min}:${ss}`,
  };
}

export function getTodayDateKST(d = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * 초(seconds)를 '시간 분 초' 직관적인 한글 표기법으로 변환합니다.
 * 60분 이상일 때 60분을 넘기지 않고 반드시 '1시간 X분 Y초' 형태로 변환합니다.
 * 예: 40 -> "40초"
 *     68 -> "1분 8초"
 *     3600 -> "1시간"
 *     4120 -> "1시간 8분 40초"
 *     7253 -> "2시간 53초"
 */
export function formatKoreanDuration(sec: number): string {
  const sTotal = Math.max(0, Math.floor(sec || 0));
  if (sTotal < 1) return '0초';

  const h = Math.floor(sTotal / 3600);
  const m = Math.floor((sTotal % 3600) / 60);
  const s = sTotal % 60;

  if (h > 0) {
    if (m > 0 && s > 0) return `${h}시간 ${m}분 ${s}초`;
    if (m > 0) return `${h}시간 ${m}분`;
    if (s > 0) return `${h}시간 ${s}초`;
    return `${h}시간`;
  }
  if (m > 0) {
    if (s > 0) return `${m}분 ${s}초`;
    return `${m}분`;
  }
  return `${s}초`;
}
