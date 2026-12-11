// Scans text for balanced top-level {...} spans, correctly skipping braces inside
// string literals. More resilient than a single greedy regex when the model's output
// has stray prose around the JSON, or truncates mid-object (in which case the
// unclosed object simply yields no candidate instead of corrupting the match).
export function extractJsonObjects(text: string, limit = 5): string[] {
  const candidates: string[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }

    if (ch === "}") {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          candidates.push(text.slice(start, i + 1));
          start = -1;
          if (candidates.length >= limit) break;
        }
      }
    }
  }

  return candidates;
}
