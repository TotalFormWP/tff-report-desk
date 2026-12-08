// Turns the report HTML into a Letter-size PDF with Cloudflare Browser Rendering
// (headless Chrome — the same approach the post-evaluation-report skill uses with Playwright).
// The free plan includes 10 minutes of browser time per day; one report takes a few seconds.

import puppeteer from '@cloudflare/puppeteer';
import { FriendlyError } from './ai.js';

export async function renderPdf(env, html) {
  let browser;
  try {
    browser = await puppeteer.launch(env.BROWSER);
  } catch (e) {
    throw new FriendlyError('The PDF maker is busy or at its daily free limit. Your report is saved — try Send again in a few minutes.', 503);
  }
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForFunction('window.__layoutDone === true', { timeout: 20000 });
    await page.emulateMediaType('print');
    return await page.pdf({
      format: 'letter',
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
  } finally {
    await browser.close();
  }
}
