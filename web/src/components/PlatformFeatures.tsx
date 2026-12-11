'use client';

import * as React from 'react';
import {
  Box,
  CalendarCheck,
  Camera,
  FileText,
  Map,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { FeaturePlate, hasFeaturePlate } from './FeaturePlates';
import { ShowcaseVideo } from './home/ShowcaseVideo';
import { SHOWCASE_MEDIA, featureFootage, type ShowcaseKey } from './home/showcaseMedia';

const FOOTAGE_CAPTIONS: Record<ShowcaseKey, string> = {
  hero: 'A house placed in a real room (phone)',
  place: 'Placing a house in a real room (phone)',
  furnish: 'Furnishing a floor (furniture editor)',
  review: 'A Director reviewing the layout (web)',
};
import { STATUS_LEGEND } from '@/lib/statusColors';
import {
  CUSTOMER_FEATURES,
  PLATFORM_FEATURES,
  type PlatformFeature,
} from '@/lib/platformFeatures';
import {
  ANDROID_APP_DOWNLOAD_IS_PRIVATE,
  ANDROID_APP_DOWNLOAD_URL,
  ANDROID_APP_QR_SRC,
} from '@/lib/appDownload';

/**
 * What Philview does, for visitors who have not signed in.
 *
 * The public site previously showed projects, history and partners and **never said what the
 * product actually is** — a visitor could read the whole thing without learning that there is AR, an
 * assistant, a live site plan or an account portal.
 *
 * Drawn in the survey direction: a numbered schedule rather than a grid of glossy cards, hairline
 * rules instead of shadows, the index in mono, and the gold annotation rule as the section marker.
 * The platform badge is a **word**, not a colour or an icon alone.
 */

const ICONS: Record<string, LucideIcon> = {
  Box,
  MessageSquare,
  Map,
  Camera,
  Receipt,
  CalendarCheck,
  FileText,
  ShieldCheck,
};

const PLATFORM_LABEL: Record<PlatformFeature['platform'], string> = {
  both: 'Web + Android',
  android: 'Android app',
  web: 'Staff, on web',
};

/** Which text each page wants from the same feature record. See FeaturePlateCard. */
type FeatureVariant = 'summary' | 'detail';

/**
 * The estate plan itself, presented as what it is: a sheet of paper.
 *
 * **This is the one place the section spends its boldness.** Everything else here is ink on the
 * page; this is the artefact PMDI actually owns and the single thing no generic listings site can
 * show. `public/lot-plan.png` is already committed (it is what `LotThumbnail` crops per parcel), so
 * the marketing page and the live map are looking at the same drawing rather than at an
 * illustration of one.
 *
 * **The white ground is deliberate and is not the dark-mode defect.** A drawing sheet is white
 * paper in any light; the frame, the title block and the caption around it are all themed, so the
 * sheet reads as an object sitting on the page rather than as an unthemed panel. This is the same
 * exception the QR code below takes -- a thing whose whiteness is functional, not stylistic.
 */
const LiveLotPlan = dynamic(() => import('./LotMapView').then((m) => m.LotMapView), { ssr: false });

function SitePlanSheet() {
  // QG-2: the plan carries live parcels, loaded only as it nears the screen: it sits low on the
  // homepage, and `lots/` should not be read for a visitor who never scrolls there.
  const [live, setLive] = React.useState(false);
  const sheetRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const node = sheetRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setLive(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <figure className="mt-12 border">
      <div ref={sheetRef} className="bg-white p-3">
        {live ? (
          <LiveLotPlan />
        ) : (
          <ImageWithFallback
            src="/lot-plan.png"
            alt="Philstar Marketing & Development Inc.'s subdivision plan for Malolos Heights Estate, showing the block and lot layout of the whole estate."
            className="h-auto w-full"
            loading="lazy"
          />
        )}
      </div>
      {/* The title block: the drawing-set motif, carrying real facts and no invented ones. */}
      <figcaption className="grid gap-x-8 gap-y-4 border-t p-5 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <p className="text-sm uppercase tracking-[0.3em] text-annotation-ink">The drawing itself</p>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Malolos Heights Estate, from PMDI&rsquo;s own subdivision plan. Philview registers this
            sheet onto the map at its true position, then draws every parcel on top of it from live
            records, as it does here. The printed sheet carries no availability at all &mdash; a drawing is only ever
            right on the day it was printed &mdash; so these three colours are the map&rsquo;s key,
            and what they mark changes the day a parcel sells.
          </p>
        </div>
        <ul className="flex flex-wrap gap-4 sm:justify-end">
          {STATUS_LEGEND.map((entry) => (
            <li key={entry.status} className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 border"
                style={{ backgroundColor: entry.hue }}
                aria-hidden="true"
              />
              <span className="figure text-xs text-muted-foreground">{entry.status}</span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

/**
 * One capability, as a plate and a caption.
 *
 * `variant` is the whole difference between the landing section and `/features`, and it exists
 * because those two pages want opposite things from the same data. The landing page is a visitor
 * deciding whether to keep reading, so it gets `summary` -- one sentence. `/features` is a visitor
 * who already chose to read, so it gets `detail` plus the scope note.
 *
 * **Before this prop existed both pages rendered `detail`, and `summary` had zero consumers** --
 * eight long paragraphs stacked on the landing page, which is what made it read as an essay. The
 * field was always meant for this; nothing had ever used it.
 */
function FeaturePlateCard({
  feature,
  index,
  variant,
}: {
  feature: PlatformFeature;
  index: number;
  variant: FeatureVariant;
}) {
  const Icon = ICONS[feature.icon] ?? Box;
  const detailed = variant === 'detail';
  const footage = featureFootage(feature.id, variant);
  return (
    <li className="flex flex-col border-b border-l-0 p-6 sm:border-l sm:[&:nth-child(odd)]:border-l-0">
      <div className="flex items-start justify-between gap-4">
        {/* Sheet number, not a step number: this is an index into a set, never a sequence. */}
        <span className="figure text-xs text-muted-foreground" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="border px-1.5 py-0.5 text-[11px] uppercase tracking-wider text-muted-foreground">
          {PLATFORM_LABEL[feature.platform]}
        </span>
      </div>

      <div className="mt-5 flex min-h-[76px] items-center">
        {footage.length > 0 ? (
          // Real footage where it exists, on /features only (featureFootage in showcaseMedia.ts).
          <div className="grid w-full grid-cols-3 gap-2">
            {footage.map((key) => {
              const media = SHOWCASE_MEDIA[key];
              return (
                <figure key={key} className="min-w-0">
                  <ShowcaseVideo
                    mp4={media.mp4}
                    webm={media.webm}
                    poster={media.poster}
                    alt={media.alt}
                    className="aspect-[3/4] border"
                  />
                  <figcaption className="mt-1 text-[11px] leading-tight text-muted-foreground">
                    {FOOTAGE_CAPTIONS[key]}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        ) : hasFeaturePlate(feature.id) ? (
          <FeaturePlate featureId={feature.id} />
        ) : (
          // A feature with no drawing yet still renders cleanly -- see FeaturePlates.tsx.
          <Icon className="h-8 w-8 text-foreground" strokeWidth={1.25} aria-hidden="true" />
        )}
      </div>

      <h3 className="mt-6 font-display text-lg font-semibold text-foreground">{feature.title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        {detailed ? feature.detail : feature.summary}
      </p>
      {detailed && feature.scopeNote ? (
        // Stated on its own line rather than buried: the limits are the credible part.
        <p className="mt-3 border-l-2 border-annotation pl-3 text-xs text-muted-foreground">
          {feature.scopeNote}
        </p>
      ) : null}
    </li>
  );
}

export function PlatformFeaturesSection({
  heading = 'What Philview does',
  intro = 'One estate, covered end to end — from the first look at a parcel to the payment schedule on the house built on it.',
  className = '',
  variant = 'summary',
  showSheet = true,
  excludeIds = [],
}: {
  heading?: string;
  intro?: string;
  className?: string;
  /** `summary` for the landing page, `detail` for /features. See FeaturePlateCard. */
  variant?: FeatureVariant;
  /** The estate sheet is the landing page's centrepiece; /features leads with its own header. */
  showSheet?: boolean;
  /** Cards a dedicated section on the same page already covers (the landing page's AR showcase). */
  excludeIds?: string[];
}) {
  // The landing page advertises to a prospective BUYER, so it shows the customer-facing subset --
  // the maker-checker approval queue is not a reason for a visitor to sign up. /features asks for
  // the full list, because that is the page where "what does this system do in total" is the
  // question. See `audience` in platformFeatures.ts.
  const features = (variant === 'detail' ? PLATFORM_FEATURES : CUSTOMER_FEATURES).filter(
    (feature) => !excludeIds.includes(feature.id),
  );
  return (
    <section className={`py-24 bg-card ${className}`.trim()}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <p className="text-sm uppercase tracking-[0.3em] text-annotation-ink">Capabilities</p>
        <h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">
          {heading}
        </h2>
        <div className="mt-4 h-[3px] w-10 bg-annotation" aria-hidden="true" />
        <p className="mt-6 max-w-2xl text-muted-foreground">{intro}</p>

        {showSheet ? <SitePlanSheet /> : null}

        <ul className="mt-12 grid border-t sm:grid-cols-2">
          {features.map((feature, i) => (
            <FeaturePlateCard key={feature.id} feature={feature} index={i} variant={variant} />
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The three claims under the hero. Deliberately free of figures, which rot. */

/**
 * The Android download, as a QR beside the link.
 *
 * **The QR is a committed SVG** (`scripts/build-apk-qr.js`), not drawn in the browser — the URL is
 * constant, so shipping a QR library to every visitor would be paying at runtime for something
 * decided at build time.
 *
 * **When the download is not public, the card says so.** Offering a link that 404s is worse than
 * offering none, and a visitor who scans a dead code blames the product, not the repository setting.
 */
export function AppDownloadCard() {
  return (
    <section className="border-t bg-surface-marketing py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start gap-8 border bg-card p-8 md:flex-row md:items-center">
          <div className="shrink-0 border bg-white p-3">
            <ImageWithFallback
              src={ANDROID_APP_QR_SRC}
              alt={`QR code linking to ${ANDROID_APP_DOWNLOAD_URL}`}
              className="h-32 w-32"
              loading="lazy"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm uppercase tracking-[0.3em] text-annotation-ink">Android app</p>
            <h2 className="mt-3 font-display text-2xl font-semibold text-foreground md:text-3xl">
              The AR viewer lives on the phone
            </h2>
            <p className="mt-4 text-sm text-muted-foreground">
              Furniture placement needs a camera, so it is Android only. The app also carries the
              site plan, image search, Philip, your appointments and your balance. Scan the code, or
              open the link on the device you want it on.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href={ANDROID_APP_DOWNLOAD_URL}
                className="inline-flex items-center gap-2 border bg-primary px-4 py-2 text-sm text-primary-foreground"
                rel="noreferrer noopener"
                target="_blank"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                Get the Android app
              </a>
            </div>
            {ANDROID_APP_DOWNLOAD_IS_PRIVATE ? (
              <p className="mt-4 border-l-2 border-annotation pl-3 text-xs text-muted-foreground">
                The download is not public yet — the app repository is private, so this link and the
                code above will not resolve for everyone. Ask PMDI for the build in the meantime.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
