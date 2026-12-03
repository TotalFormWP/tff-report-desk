// Writes sample report HTML (with the built-in text) so they can be turned into PDFs and checked.
// Usage: node tests/render-samples.mjs <outdir>
import fs from 'node:fs';
import { assembleReportData, buildReportHTML } from '../public/js/report.js';
import { fallbackReport } from '../public/js/fallback.js';
import { teen, senior, profile } from './samples.mjs';

const out = process.argv[2] || '.';
fs.mkdirSync(out, { recursive: true });

function build(name, input) {
  const data0 = assembleReportData(input);
  const report = fallbackReport(data0);
  const data = assembleReportData({ ...input, report });
  fs.writeFileSync(`${out}/${name}.html`, buildReportHTML(data));
  fs.writeFileSync(`${out}/${name}.json`, JSON.stringify({ report, tests: data.tests.map(t => ({ name: t.name, result: t.result, rating: t.rating && t.rating.label, wording: t.rating && t.rating.wording, change: t.change })) }, null, 2));
}

build('teen-baseline', { evaluation: teen.baseline, client: teen.client, results: teen.baselineResults(), profile });
build('teen-retest', {
  evaluation: teen.retest, client: teen.client, results: teen.retestResults(), profile,
  baseline: { evaluation: teen.baseline, results: teen.baselineResults() },
});
build('senior-baseline', { evaluation: senior.baseline, client: senior.client, results: senior.baselineResults(), profile });
console.log('written to', out);
