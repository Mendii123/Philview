'use client';
import React, { useRef, useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Alert, AlertDescription, AlertTitle } from './ui/alert';
import { TitleBlock } from '@/components/TitleBlock';
import { auth } from '@/lib/firebaseClient';
import { typePersonName } from '@/lib/personName';
import type { User } from '@/types/user';
import { getRecaptchaToken, isRecaptchaConfigured } from '@/lib/recaptcha';
import { RecaptchaDisclosure } from '@/components/RecaptchaDisclosure';
import { TURNSTILE_SITE_KEY, TurnstileWidget, type TurnstileHandle } from '@/components/TurnstileWidget';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { CONTACT_SUBJECTS } from '@/lib/contactSubjects';
import { COMPANY_OFFICES, COMPANY_EMAIL } from '@/lib/companyInfo';

interface ContactPageProps {
  onNavigate: (page: string) => void;
  /** The signed-in user, when there is one: their name and email prefill the form. */
  currentUser?: User | null;
}


type FormFeedback = { type: 'success' | 'error'; message: string } | null;

export function ContactPage({ onNavigate, currentUser }: ContactPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  // Q87 N6: a signed-in visitor's name and email are filled in for them. Auth resolves after this
  // public page first renders, so it is an effect, and it never overwrites what they have typed.
  useEffect(() => {
    if (!currentUser) return;
    setName((current) => current || currentUser.name);
    setEmail((current) => current || currentUser.email);
  }, [currentUser]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const turnstile = useRef<TurnstileHandle>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [feedback, setFeedback] = useState<FormFeedback>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName || !trimmedEmail || !subject || !trimmedMessage) {
      setFeedback({ type: 'error', message: 'Please fill in all fields, including a subject.' });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const recaptchaToken = TURNSTILE_SITE_KEY ? undefined : await getRecaptchaToken('contact');
      // Q35c: sent only when someone is signed in, and the form stays fully usable for anonymous
      // visitors — the route treats a missing or bad token exactly like an anonymous submission.
      // This is what links the inquiry to its sender so they can see it afterwards; the address
      // typed into the field is unverified input and can never establish ownership on its own.
      let idToken: string | undefined;
      try {
        idToken = await auth.currentUser?.getIdToken();
      } catch {
        idToken = undefined;
      }
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          subject,
          message: trimmedMessage,
          recaptchaToken,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.error) {
        setFeedback({ type: 'error', message: data.error ?? 'Something went wrong. Please try again.' });
        return;
      }
      setFeedback({
        type: 'success',
        message: "Thanks! We've received your message and our team will get back to you soon.",
      });
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      console.error('[contact] submit failed', err);
      setFeedback({ type: 'error', message: 'Something went wrong. Please try again.' });
    } finally {
      turnstile.current?.reset();
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
      <section className="bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 md:py-24">
          <TitleBlock eyebrow="Get in Touch" heading="Contact Us" />
          <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] mt-12">
            <Card className="border-border">
              <CardContent className="p-6 space-y-4">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-sm text-muted-foreground" htmlFor="contact-name">Name</label>
                      <Input
                        id="contact-name"
                        placeholder="Juan Dela Cruz"
                        value={name}
                        onChange={(e) => setName(typePersonName(e.target.value))}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm text-muted-foreground" htmlFor="contact-email">Email Address</label>
                      <Input
                        id="contact-email"
                        placeholder="juan.delacruz@example.com"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm text-muted-foreground" htmlFor="contact-subject">Subject</label>
                    <Select value={subject} onValueChange={setSubject}>
                      <SelectTrigger id="contact-subject" className="w-full">
                        <SelectValue placeholder="Select a subject" />
                      </SelectTrigger>
                      <SelectContent>
                        {CONTACT_SUBJECTS.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm text-muted-foreground" htmlFor="contact-message">Message</label>
                    <Textarea
                      id="contact-message"
                      rows={6}
                      className="min-h-40"
                      placeholder="I would like to ask about available units and schedules."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </div>

                  {feedback ? (
                    <Alert variant={feedback.type === 'error' ? 'destructive' : 'default'}>
                      {feedback.type === 'success' ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <AlertCircle className="h-4 w-4" />
                      )}
                      <AlertTitle>{feedback.type === 'success' ? 'Message sent' : 'Could not send message'}</AlertTitle>
                      <AlertDescription>{feedback.message}</AlertDescription>
                    </Alert>
                  ) : null}

                  <TurnstileWidget ref={turnstile} action="contact" onToken={setTurnstileToken} />
                  <Button type="submit" className="bg-primary hover:bg-primary/90" disabled={isSubmitting}>
                    {isSubmitting ? 'Sending...' : 'Send'}
                  </Button>

                  {isRecaptchaConfigured() && !TURNSTILE_SITE_KEY ? <RecaptchaDisclosure /> : null}
                </form>
              </CardContent>
            </Card>
            <div className="space-y-4">
              <Card className="border-border">
                <CardContent className="divide-y divide-border p-0">
                  {COMPANY_OFFICES.map((office) => (
                    <div key={office.label} className="p-6 space-y-3 text-sm text-muted-foreground">
                      <p className="text-base font-semibold text-foreground">{office.label}</p>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(office.addressLines.join(', '))}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block transition-colors hover:text-primary-ink hover:underline"
                      >
                        {office.addressLines.map((line) => (
                          <p key={line}>{line}</p>
                        ))}
                      </a>
                      {/* Web Testing Backlog §1.5 -- clickable rather than plain text, so
                          tapping dials on a phone instead of requiring the number to be
                          copied by hand. */}
                      {office.cellphone || office.landline ? (
                        <p className="space-x-1">
                          {office.cellphone && (
                            <>
                              Cellphone:{' '}
                              <a href={`tel:${office.cellphone.tel}`} className="transition-colors hover:text-primary-ink hover:underline">
                                {office.cellphone.display}
                              </a>
                            </>
                          )}
                          {office.cellphone && office.landline ? ' | ' : null}
                          {office.landline && (
                            <>
                              Landline:{' '}
                              <a href={`tel:${office.landline.tel}`} className="transition-colors hover:text-primary-ink hover:underline">
                                {office.landline.display}
                              </a>
                            </>
                          )}
                        </p>
                      ) : office.hotline ? (
                        <p>{office.hotline}</p>
                      ) : null}
                    </div>
                  ))}
                  <div className="p-6 space-y-3 text-sm text-muted-foreground">
                    <p className="text-base font-semibold text-foreground">Email</p>
                    <a
                      href={`mailto:${COMPANY_EMAIL}`}
                      className="block transition-colors hover:text-primary-ink hover:underline"
                    >
                      {COMPANY_EMAIL}
                    </a>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
