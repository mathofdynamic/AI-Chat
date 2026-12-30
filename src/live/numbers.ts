/** Writes numbers in Persian text as words, because the voice reads letters only. */
const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const SCALE = ['', ' هزار', ' میلیون', ' میلیارد', ' تریلیون'];
export function inWords(n: number): string {
  if (n === 0) return 'صفر';
  const parts: string[] = [];
  for (let i = 0, rest = n; rest > 0; i++, rest = Math.floor(rest / 1000)) {
    const g = rest % 1000;
    if (!g) continue;
    const w = [HUNDREDS[Math.floor(g / 100)]!, ...(g % 100 < 20 ? [ONES[g % 100]!] : [TENS[Math.floor((g % 100) / 10)]!, ONES[g % 10]!])].filter(Boolean).join(' و ');
    parts.unshift(i === 1 && g === 1 ? 'هزار' : `${w}${SCALE[i] ?? ''}`);
  }
  return parts.join(' و ');
}
const PER = ['', 'دهم', 'صدم', 'هزارم'];
export function sayNumbers(text: string): string {
  if (!/[\u0600-\u06ff]/.test(text)) return text;
  const plain = text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/(\d)[,٬](?=\d{3}(?!\d))/g, '$1').replace(/٫(?=\d)/g, '.');
  return plain
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${inWords(+h)}${+m ? ` و ${inWords(+m)} دقیقه` : ''}`)
    .replace(/(\d+)(?:\.(\d{1,3}))?(\s*[%٪])?/g, (all, a: string, b: string | undefined, p: string | undefined) => {
      if (a.length > 13) return all.replace(/\d/g, (d) => ` ${inWords(+d)}`);
      // A leading zero means a code or a phone number, which is read digit by digit.
      const whole = a.length > 1 && a[0] === '0' ? [...a].map((d) => inWords(+d)).join(' ') : inWords(+a);
      return `${whole}${b && +b ? ` و ${inWords(+b)} ${PER[b.length]}` : ''}${p ? ' درصد' : ''}`;
    });
}
