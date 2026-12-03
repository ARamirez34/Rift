export type TokenType = 'kw' | 'fn' | 'str' | 'num' | 'ident' | 'op' | 'punct' | 'comment' | 'space';
export interface Token {
  t: TokenType;
  v: string;
}

const KEYWORDS = new Set(
  `SELECT FROM WHERE AND OR NOT IN BETWEEN LIKE IS NULL AS DISTINCT ORDER BY ASC DESC LIMIT OFFSET GROUP HAVING
   JOIN LEFT RIGHT INNER OUTER FULL CROSS ON USING WITH OVER PARTITION ROWS RANGE CASE WHEN THEN ELSE END UNION ALL
   EXISTS ANY TRUE FALSE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE`.split(/\s+/),
);

const RE = /('(?:[^']|'')*'?)|(--.*$)|(\d+(?:\.\d+)?)\b|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|(<>|<=|>=|!=|\|\||[=<>+\-*/%])|(.)/g;

/** Tiny SQL tokenizer for one line: enough for highlighting, not parsing. */
export function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let m: RegExpExecArray | null;
  RE.lastIndex = 0;
  while ((m = RE.exec(line))) {
    const [all, str, comment, num, word, space, op] = m;
    if (str) out.push({ t: 'str', v: all });
    else if (comment) out.push({ t: 'comment', v: all });
    else if (num) out.push({ t: 'num', v: all });
    else if (word) {
      const next = line.slice(RE.lastIndex).trimStart();
      if (KEYWORDS.has(word.toUpperCase())) out.push({ t: 'kw', v: word });
      else if (next.startsWith('(')) out.push({ t: 'fn', v: word });
      else out.push({ t: 'ident', v: word });
    } else if (space) out.push({ t: 'space', v: all });
    else if (op) out.push({ t: 'op', v: all });
    else out.push({ t: 'punct', v: all });
  }
  return out;
}
