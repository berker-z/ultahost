// Alert emails through Gmail SMTP. The login comes from the unit's EnvironmentFile
// (~/ultahost/secrets/mail.env); without it, mailEnabled is false and alerts stay "email due".
import nodemailer from 'nodemailer';
import { render } from './templates.js';

// Strip spaces and quotes: app passwords are shown as "abcd efgh ijkl mnop".
const clean = (/** @type {string|undefined} */ v) => (v ?? '').replace(/[\s'"]/g, '');
const from = clean(process.env.GMAIL_ADDRESS);
const pass = clean(process.env.GMAIL_APP_PASSWORD);

export const mailEnabled = Boolean(from && pass);

/** First recipients when recipients.json doesn't exist yet: ALERT_TO (comma list), else the sender. */
export const defaultRecipients = (clean(process.env.ALERT_TO) || from).split(',').filter(Boolean);

const transport = mailEnabled
  ? nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: from, pass } })
  : null;

/**
 * Email one incident transition to every recipient, one separate message each, so nobody sees
 * the other addresses. One failing recipient doesn't stop the others.
 * @param {import('./incidents.js').Incident} incident as it is after the transition
 * @param {import('./templates.js').Snapshot} snapshot the current snapshot, for the values
 * @param {import('./templates.js').Opts} opts
 * @param {string[]} recipients
 * @returns {Promise<{ sent: string[], failed: { to: string, error: string }[] }>}
 *   errors have the password masked
 */
export async function notify(incident, snapshot, opts, recipients) {
  const { subject, html, text } = render(incident, snapshot, opts);
  const results = await Promise.allSettled(recipients.map(async (to) => {
    if (!transport) throw new Error('mail is not configured');
    return transport.sendMail({ from, to, subject, html, text });
  }));
  /** @type {string[]} */
  const sent = [];
  /** @type {{ to: string, error: string }[]} */
  const failed = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') sent.push(recipients[i]);
    else failed.push({ to: recipients[i], error: mask(r.reason) });
  });
  return { sent, failed };
}

/** An error's message with the password replaced by ***. @param {unknown} err */
function mask(err) {
  const message = String(err instanceof Error ? err.message : err);
  return pass ? message.replaceAll(pass, '***') : message;
}
