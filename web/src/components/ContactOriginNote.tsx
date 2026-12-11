import { isContactFormInquiry, isPlainEmail } from '@/lib/contactSubjects';
import { Notice } from './Notice';

/** QG-8: an inquiry from the Contact Us page may have no account behind it, so staff answer by email. */
export function ContactOriginNote({ message, email }: { message?: string; email?: string }) {
  if (!isContactFormInquiry(message)) return null;
  return (
    <Notice tone="warning" title="Sent from the Contact Us page">
      This person may not have a Philview account, so reply by email
      {email ? (
        <>
          {' '}
          at {isPlainEmail(email) ? <a className="underline" href={`mailto:${email}`}>{email}</a> : email}
        </>
      ) : null}
      .
    </Notice>
  );
}
