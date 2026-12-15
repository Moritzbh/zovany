import { Resend } from 'resend';

// Lazy initialization — avoids build-time crash when RESEND_API_KEY is not set
let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) {
      throw new Error('RESEND_API_KEY is not set. Add it to your environment variables.');
    }
    _resend = new Resend(key);
  }
  return _resend;
}

const EMAIL_FROM = process.env.EMAIL_FROM || 'Zovany <info@example.invalid>';
const BASE_URL = process.env.NEXTAUTH_URL || 'http://127.0.0.1:3194';

export async function sendEmail(options: { to: string; subject: string; html: string; fromName?: string }) {
  const { fromName, ...emailOptions } = options;
  const from = fromName
    ? `${fromName} <${EMAIL_FROM.match(/<(.+)>/)?.[1] || EMAIL_FROM}>`
    : EMAIL_FROM;
  return getResend().emails.send({ from, ...emailOptions });
}

export async function sendBatchEmails(emails: { to: string; subject: string; html: string }[]) {
  const resend = getResend();
  const batches = [];
  for (let i = 0; i < emails.length; i += 100) {
    batches.push(emails.slice(i, i + 100));
  }
  const results = [];
  for (const batch of batches) {
    const result = await resend.batch.send(batch.map(e => ({ from: EMAIL_FROM, ...e })));
    results.push(result);
  }
  return results;
}

export { BASE_URL };
