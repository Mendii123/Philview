/**
 * What the customer reads when a Philip usage limit stops a turn. Both routes answer 429 with this as
 * the `reply`; the web widget and every Android version show a 429's reply text as Philip's message,
 * so the wording reaches installed phones with a web deploy.
 */
import { DAILY_MESSAGES_GUEST, DAILY_MESSAGES_SIGNED_IN } from './config';

export type UsageLimitScope = 'minute' | 'daily';

export function usageLimitReply(scope: UsageLimitScope, signedIn: boolean): string {
  if (scope === 'minute') {
    return "You're sending messages a bit too quickly. Please wait a moment and try again.";
  }
  if (signedIn) {
    return (
      `You've used today's ${DAILY_MESSAGES_SIGNED_IN} messages with Philip. ` +
      'The limit keeps Philip available for every customer, and it resets at midnight (Philippine time). ' +
      "Until then you can still browse properties, book a viewing from a property's page, or contact our office."
    );
  }
  return (
    `You've used today's ${DAILY_MESSAGES_GUEST} messages with Philip for visitors who are not signed in. ` +
    'The limit keeps Philip available for every customer, and it resets at midnight (Philippine time). ' +
    `Signing in gives you ${DAILY_MESSAGES_SIGNED_IN} messages a day, and you can still browse properties or contact our team.`
  );
}
