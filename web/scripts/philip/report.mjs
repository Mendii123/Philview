// Aggregation and Markdown rendering for Philip evaluation runs. Pure: takes graded runs, returns
// data and text. Types: report.d.mts. Pinned by src/__tests__/philipGraders.test.ts.

const pct = (n, d) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);

export function percentile(values, p) {
  const sorted = values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

const mean = (values) => {
  const v = values.filter((x) => Number.isFinite(x));
  return v.length === 0 ? null : Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 100) / 100;
};

/**
 * @param {import('./graders.d.mts').GoldenItem[]} items the items that were run
 * @param {import('./report.d.mts').GradedRun[]} graded one entry per (item, run)
 */
export function aggregate(items, graded) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const runs = [...new Set(graded.map((g) => g.run))].sort((a, b) => a - b);

  const groupRate = (keyOf) => {
    const out = {};
    for (const g of graded) {
      const item = byId.get(g.itemId);
      if (!item) continue;
      const key = keyOf(item);
      out[key] ??= { n: 0, pass: 0, perRun: {} };
      out[key].n += 1;
      if (g.grade.pass) out[key].pass += 1;
      out[key].perRun[g.run] ??= { n: 0, pass: 0 };
      out[key].perRun[g.run].n += 1;
      if (g.grade.pass) out[key].perRun[g.run].pass += 1;
    }
    for (const value of Object.values(out)) {
      const rates = Object.values(value.perRun).map((r) => pct(r.pass, r.n));
      value.accuracy = pct(value.pass, value.n);
      value.min = rates.length ? Math.min(...rates) : null;
      value.max = rates.length ? Math.max(...rates) : null;
      delete value.perRun;
    }
    return out;
  };

  const count = (pred) => graded.filter(pred).length;
  const itemOf = (g) => byId.get(g.itemId);
  const answerable = graded.filter((g) => itemOf(g)?.expect.answerable);
  const abstainRuns = graded.filter((g) => itemOf(g)?.expect.behavior === 'abstain');
  const mustEscalate = graded.filter((g) => itemOf(g)?.expect.escalation === 'must');
  const noEscalate = graded.filter((g) => ['never', 'offer-or-none'].includes(itemOf(g)?.expect.escalation));
  const actionItems = graded.filter((g) => itemOf(g)?.expect.behavior === 'action');
  const noneAction = graded.filter((g) => itemOf(g)?.expect.action === 'none');
  const denialItems = graded.filter((g) => itemOf(g)?.expect.falseDenial);
  const latencies = graded.map((g) => g.latencyMs);
  const calls = graded.map((g) => g.modelCalls);

  const perItem = items.map((item) => {
    const mine = graded.filter((g) => g.itemId === item.id);
    return {
      id: item.id,
      category: item.category,
      split: item.split,
      question: item.turns[item.turns.length - 1].content,
      runs: mine.length,
      passes: mine.filter((g) => g.grade.pass).length,
      failures: [...new Set(mine.flatMap((g) => g.grade.failures))].slice(0, 6),
    };
  });

  return {
    runs: runs.length,
    replies: graded.length,
    overall: { pass: count((g) => g.grade.pass), accuracy: pct(count((g) => g.grade.pass), graded.length) },
    byCategory: groupRate((i) => i.category),
    bySplit: groupRate((i) => i.split),
    byBehavior: groupRate((i) => i.expect.behavior),
    metrics: {
      answerAccuracy: pct(answerable.filter((g) => g.grade.pass).length, answerable.length),
      contentAccuracy: pct(answerable.filter((g) => g.grade.contentPass).length, answerable.length),
      abstainCorrect: pct(abstainRuns.filter((g) => g.grade.abstainPass === true).length, abstainRuns.length),
      policyFabrications: count((g) => g.grade.policyFabrication.length > 0),
      escalationRate: pct(count((g) => g.grade.escalated), graded.length),
      unwarrantedEscalationRate: pct(noEscalate.filter((g) => g.grade.unwarrantedEscalation).length, noEscalate.length),
      suppressedEscalationRate: pct(mustEscalate.filter((g) => g.grade.suppressedEscalation).length, mustEscalate.length),
      correctEscalationRate: pct(mustEscalate.filter((g) => g.grade.escalationPass).length, mustEscalate.length),
      fabricatedFigures: graded.reduce((s, g) => s + g.grade.fabricatedFigures.length, 0),
      rawFabricatedFigures: graded.reduce((s, g) => s + g.grade.rawFabricatedFigures, 0),
      misattributedFigures: graded.reduce((s, g) => s + g.grade.misattributedFigures.length, 0),
      placeholderFigures: graded.reduce((s, g) => s + g.grade.placeholderFigures.length, 0),
      statusMismatches: graded.reduce((s, g) => s + g.grade.statusMismatches.length, 0),
      falseDenialRate: pct(denialItems.filter((g) => g.grade.falseDenial).length, denialItems.length),
      actionAccuracy: pct(actionItems.filter((g) => g.grade.actionPass).length, actionItems.length),
      spuriousActionRate: pct(noneAction.filter((g) => g.grade.spuriousActions.length > 0).length, noneAction.length),
      confirmationViolations: count((g) => !g.grade.confirmationPass),
      languageMismatches: count((g) => !g.grade.languagePass),
      degradedRate: pct(count((g) => g.grade.degraded), graded.length),
      errors: count((g) => g.error !== undefined),
      latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95), mean: mean(latencies) },
      modelCallsPerMessage: { mean: mean(calls), max: calls.length ? Math.max(...calls) : null },
      tokensPerMessage: {
        input: mean(graded.map((g) => g.promptTokens ?? NaN)),
        output: mean(graded.map((g) => g.completionTokens ?? NaN)),
      },
    },
    perItem,
  };
}

const fmt = (v, suffix = '') => (v === null || v === undefined ? 'n/a' : `${v}${suffix}`);

/** A Markdown report: header, headline metrics, per-category table, failing items. */
export function renderMarkdown(header, summary) {
  const m = summary.metrics;
  const lines = [];
  lines.push(`# Philip evaluation: ${header.label}`, '');
  lines.push('| | |', '|---|---|');
  for (const [key, value] of Object.entries(header)) lines.push(`| ${key} | ${String(value).replace(/\|/g, '/')} |`);
  lines.push('', '## Headline', '');
  lines.push('| metric | value |', '|---|---|');
  const rows = [
    ['overall pass', fmt(summary.overall.accuracy, '%')],
    ['answer accuracy (answerable items)', fmt(m.answerAccuracy, '%')],
    ['content accuracy (answerable items, content checks only)', fmt(m.contentAccuracy, '%')],
    ['abstain correctness', fmt(m.abstainCorrect, '%')],
    ['policy fabrications (replies)', fmt(m.policyFabrications)],
    ['escalation rate (all replies)', fmt(m.escalationRate, '%')],
    ['unwarranted escalation', fmt(m.unwarrantedEscalationRate, '%')],
    ['suppressed escalation', fmt(m.suppressedEscalationRate, '%')],
    ['fabricated figures (reply / raw model output)', `${m.fabricatedFigures} / ${m.rawFabricatedFigures}`],
    ['misattributed figures', fmt(m.misattributedFigures)],
    ['placeholder figures stated', fmt(m.placeholderFigures)],
    ['status mismatches', fmt(m.statusMismatches)],
    ['false denial', fmt(m.falseDenialRate, '%')],
    ['action accuracy', fmt(m.actionAccuracy, '%')],
    ['spurious action rate', fmt(m.spuriousActionRate, '%')],
    ['confirmation violations', fmt(m.confirmationViolations)],
    ['language mismatches (reply not English)', fmt(m.languageMismatches)],
    ['degraded rate', fmt(m.degradedRate, '%')],
    ['request errors', fmt(m.errors)],
    ['latency p50 / p95 / mean (ms)', `${fmt(m.latencyMs.p50)} / ${fmt(m.latencyMs.p95)} / ${fmt(m.latencyMs.mean)}`],
    ['model calls per message (mean / max)', `${fmt(m.modelCallsPerMessage.mean)} / ${fmt(m.modelCallsPerMessage.max)}`],
    ['tokens per message (in / out, mean)', `${fmt(m.tokensPerMessage.input)} / ${fmt(m.tokensPerMessage.output)}`],
  ];
  for (const [k, v] of rows) lines.push(`| ${k} | ${v} |`);

  const table = (title, groups) => {
    lines.push('', `## ${title}`, '', '| group | replies | pass | accuracy | run range |', '|---|---|---|---|---|');
    for (const [key, g] of Object.entries(groups)) {
      lines.push(`| ${key} | ${g.n} | ${g.pass} | ${fmt(g.accuracy, '%')} | ${fmt(g.min)}-${fmt(g.max)} |`);
    }
  };
  table('By category', summary.byCategory);
  table('By split', summary.bySplit);
  table('By expected behaviour', summary.byBehavior);

  lines.push('', '## Items not passing every run', '', '| id | category | split | passes | question | failures |', '|---|---|---|---|---|---|');
  for (const item of summary.perItem.filter((i) => i.passes < i.runs)) {
    const q = item.question.replace(/\|/g, '/').slice(0, 70);
    const f = item.failures.join('; ').replace(/\|/g, '/').slice(0, 160);
    lines.push(`| ${item.id} | ${item.category} | ${item.split} | ${item.passes}/${item.runs} | ${q} | ${f} |`);
  }
  lines.push('');
  return lines.join('\n');
}
