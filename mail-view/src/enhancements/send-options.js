import { isEmail } from '../utils/verify-utils.js';

export function composeRecipientError({ receiveEmail, cc, bcc }) {
  const recipients = [...receiveEmail, ...cc, ...bcc];
  if (!recipients.length) return 'emptyRecipientMsg';
  if (recipients.length > 100 || recipients.some(email => !isEmail(email))) return 'invalidRecipientMsg';
  return null;
}

const recipientFields = ['receiveEmail', 'cc', 'bcc'];

export async function sendSeparately(form, checkRecipients, sendOne, onProgress) {
  const recipients = await checkRecipients(form);
  const pending = recipientFields.flatMap(field => recipients[field].map(address => ({ field, address })));
  if (!pending.length) throw new Error('No validated recipients');

  const emails = [];
  for (const [index, { field, address }] of pending.entries()) {
    try {
      const [email] = await sendOne({ ...form, receiveEmail: [], cc: [], bcc: [], [field]: [address] });
      if (!email?.emailId) throw new Error('Missing sent email record');
      emails.push(email);
    } catch (error) {
      const remaining = { receiveEmail: [], cc: [], bcc: [] };
      for (const recipient of pending.slice(index + 1)) {
        remaining[recipient.field].push(recipient.address);
      }
      return { emails, interruption: { address, remaining, message: error?.message } };
    }
    onProgress(Math.round((emails.length * 100) / pending.length));
    if (emails.length < pending.length) await new Promise(resolve => setTimeout(resolve, 150));
  }
  return { emails };
}
