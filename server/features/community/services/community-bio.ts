const limit = 150;
  const normalize = (value: unknown) => String(value || '').replace(/\r\n?/g, '\n').normalize('NFC').trim();
  const length = (value: string) => Array.from(normalize(value)).length;
  function links(value: string) {
    const result = [];
    for (const match of value.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+/gi)) {
      const text = match[0].replace(/[.,!?;:]+$/, '');
      try {
        const url = new URL(/^www\./i.test(text) ? 'https://' + text : text);
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password)
          result.push({start:match.index, text, href:url.href});
      } catch (_) { /* Invalid addresses remain plain text. */ }
    }
    return result;
  }
  function error(value: unknown) {
    if (typeof value !== 'string') return 'Bio must be text.';
    const text = normalize(value);
    if (length(text) > limit) return 'Keep your bio to 150 characters or fewer.';
    if (text.split('\n').length > 3) return 'Use no more than 3 lines in your bio.';
    if (/<\/?[a-z][^>]*>/i.test(text)) return 'Use plain text and web links, without HTML.';
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) return 'Remove hidden control characters from your bio.';
    if (/\b(?:javascript|vbscript|data|file):/i.test(text)) return 'Use http:// or https:// web links in your bio.';
    if (links(text).length > 5) return 'Use no more than 5 links in your bio.';
    return '';
  }
export default { normalize, error };
