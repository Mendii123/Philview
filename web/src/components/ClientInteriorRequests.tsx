'use client';

import { useEffect, useRef, useState } from 'react';
import { Smartphone, Sofa } from 'lucide-react';
import { Card, CardContent } from './ui/card';
import { PageHeader } from './PageHeader';
import { EmptyState } from './EmptyState';
import { DomainStatus } from './DomainStatus';
import { Notice } from './Notice';
import { InteriorLayoutPreview } from './InteriorLayoutPreview';
import { subscribeToOwnInteriorRequests, type InteriorRequestRecord } from '@/lib/interiorRequests';
import { takeNotificationFocus } from '@/lib/notificationFocus';
import { ANDROID_APP_DOWNLOAD_URL } from '@/lib/appDownload';

/**
 * The customer's own interior requests (Bench, 2026-10-03: "approved interior request should be able
 * to be viewed"). One card per property -- the request already covers every floor -- with the
 * per-floor summary, the Director's note, and the same 3D preview the Director reviews from
 * (`InteriorLayoutPreview`, floor chips included). Designs are made in the Android app; this page
 * only shows them. Loaded through next/dynamic from ClientDashboard because the preview pulls in
 * the GLB merge.
 */
export function ClientInteriorRequests({ userId }: { userId: string }) {
  const [requests, setRequests] = useState<InteriorRequestRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusedId] = useState(() => takeNotificationFocus('interior_request'));
  const focusedRef = useRef<HTMLDivElement | null>(null);

  useEffect(
    () =>
      subscribeToOwnInteriorRequests(
        userId,
        (records) => {
          setRequests(records);
          setError(null);
        },
        (err) => {
          console.error('Failed to load interior requests', err);
          setError("Couldn't load your interior requests. Please refresh the page.");
          setRequests((prev) => prev ?? []);
        }
      ),
    [userId]
  );

  useEffect(() => {
    if (requests && focusedRef.current) focusedRef.current.scrollIntoView({ block: 'start' });
  }, [requests]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Customer portal"
        title="My Interior Requests"
        description="Designs you submitted from the Philview app, one per property with every floor inside, and Philstar's review of each."
      />
      {error ? (
        <Notice tone="warning" className="mb-4" title="Not loaded">
          {error}
        </Notice>
      ) : null}
      {requests === null ? (
        <p className="text-sm text-muted-foreground">Loading your interior requests…</p>
      ) : requests.length === 0 ? (
        <EmptyState
          icon={Sofa}
          title="No interior designs yet."
          hint="Furnish a property in the Philview app and submit it for review; it appears here."
          action={
            <a
              href={ANDROID_APP_DOWNLOAD_URL}
              className="inline-flex items-center gap-2 border bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
              rel="noreferrer noopener"
              target="_blank"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Get the Android app
            </a>
          }
        />
      ) : (
        <div className="space-y-4">
          {requests.map((req) => (
            <Card
              key={req.id}
              ref={req.id === focusedId ? focusedRef : undefined}
              className={req.id === focusedId ? 'ring-2 ring-[var(--annotation)]' : undefined}
            >
              <CardContent className="space-y-3 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{req.propertyName}</h2>
                  <DomainStatus domain="interior" status={req.status} />
                </div>
                {req.floorLines.length > 0 ? (
                  <ul className="space-y-0.5 text-sm text-muted-foreground">
                    {req.floorLines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
                {req.staffNote ? (
                  <p className="text-sm">
                    <span className="font-medium">Note from {req.respondedByName || 'Philstar'}:</span> {req.staffNote}
                  </p>
                ) : null}
                {req.propertyId ? (
                  <InteriorLayoutPreview userId={userId} propertyId={req.propertyId} />
                ) : (
                  <p className="text-sm text-muted-foreground">This design cannot be shown in 3D.</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
