import { isEmail } from '../utils/verify-utils.js';

export function composeRecipientError({ receiveEmail, cc, bcc }) {
  const recipients = [...receiveEmail, ...cc, ...bcc];
  if (!recipients.length) return 'emptyRecipientMsg';
  if (recipients.length > 100 || recipients.some(email => !isEmail(email))) return 'invalidRecipientMsg';
  return null;
}
