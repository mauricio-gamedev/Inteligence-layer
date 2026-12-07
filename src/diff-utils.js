export function extractScannableLines(diffText) {
  const lines = String(diffText ?? "").split(/\r?\n/);
  const hasUnifiedHunks = lines.some((line) => line.startsWith("@@ "));
  if (!hasUnifiedHunks) {
    return {
      mode: "plain-text",
      lines: lines.map((content, index) => ({ lineNumber: index + 1, content })),
    };
  }

  const scannable = [];
  let newLineNumber = 1;
  for (const line of lines) {
    const hunk = line.match(/^@@ .* \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      newLineNumber = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("\\")) continue;
    if (line.startsWith("+")) {
      scannable.push({ lineNumber: newLineNumber, content: line.slice(1) });
      newLineNumber += 1;
    } else if (line.startsWith(" ")) {
      newLineNumber += 1;
    }
  }

  return { mode: "unified-diff-added-lines", lines: scannable };
}
