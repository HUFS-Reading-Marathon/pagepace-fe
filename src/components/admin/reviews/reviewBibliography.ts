/** SOLARS exports a JSON catalog record or, on older exports, an ordinary citation. */
export function reviewBibliography(value: string | null): string {
  const text = value?.trim();
  if (!text) return '';
  if (!text.startsWith('{') && !text.startsWith('[')) return text;
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object') return '';
    const fields: [string, string][] = [
      ['PERSONAL_NAME', '저자'],
      ['PUBLISHER', '출판사'],
      ['PAGE', '분량'],
      ['ISBN', 'ISBN'],
    ];
    return fields
      .flatMap(([key, label]) => {
        const entry = data[key];
        if (typeof entry !== 'string' && typeof entry !== 'number') return [];
        const item = String(entry).trim();
        if (!item) return [];
        return [
          label + ' ' + (key === 'PAGE' ? item.replace(/(\d)\s*p(?:p)?\.?$/i, '$1쪽') : item),
        ];
      })
      .join(' · ');
  } catch {
    return '';
  }
}
