// Emails the finished PDF through Resend (free plan: 3,000 emails a month, 100 a day).

import { esc, firstName } from '../public/js/report.js';
import { FriendlyError } from './ai.js';

function toBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(bin);
}

export async function sendReportEmail(env, { to, trainerName, clientName, typeLabel, date, pdf, fileName }) {
  const subject = `Post Evaluation Report — ${clientName} (${date})`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#22262b">
    <p>Hi ${esc(firstName(trainerName) || 'there')},</p>
    <p>${esc(clientName)}'s Post Evaluation Report (${esc(typeLabel)}, ${esc(date)}) is attached and ready to send to the client or parent.</p>
    <p style="color:#6b7178;font-size:13px">Sent automatically by TFF Report Desk.</p></div>`;

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [...new Set(to.filter(Boolean))],
      subject,
      html,
      attachments: [{ filename: fileName, content: toBase64(new Uint8Array(pdf)) }],
    }),
  });
  if (!r.ok) {
    const detail = await r.text();
    if (r.status === 429) throw new FriendlyError("Today's email limit was reached. Your report is saved — press Send again tomorrow, or Download the PDF now.", 429);
    throw new FriendlyError(`The email didn't go through (${r.status}). Your report is saved — try Send again, or Download the PDF.`, 502, detail);
  }
}
