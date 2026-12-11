import { collection, getDocs, onSnapshot, query, type FirestoreError, type QueryDocumentSnapshot, type Unsubscribe } from "firebase/firestore";
import type { Property } from "@/components/data/mockData";
import { db } from "./firebaseClient";
import { propertyGalleryImages, resolvePropertyImage } from './propertyImages';

export type PropertyRecord = Property;

const normalizeStorageUrl = (value: string): string => {
  const raw = value.trim();
  if (!raw) return "";
  if (raw.startsWith("gs://")) {
    const withoutPrefix = raw.replace("gs://", "");
    const slashIndex = withoutPrefix.indexOf("/");
    if (slashIndex <= 0) return "";
    const bucket = withoutPrefix.slice(0, slashIndex);
    const objectPath = withoutPrefix.slice(slashIndex + 1);
    return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(objectPath)}?alt=media`;
  }
  return raw;
};

export { normalizeStorageUrl };

export const mapPropertyTypeToCategory = (type?: string): string => {
  const normalized = (type ?? "").toLowerCase();
  if (normalized.includes("industrial")) return "Industrial";
  if (normalized.includes("commercial")) return "Commercial";
  if (normalized.includes("venue") || normalized.includes("event")) return "Venues & Events";
  return "Residential";
};

export const filterPropertiesByCategory = (
  properties: PropertyRecord[],
  category: string | null,
): PropertyRecord[] => {
  if (!category) return properties;
  return properties.filter((property) => mapPropertyTypeToCategory(property.type) === category);
};

const asMillis = (value: unknown): number => {
  if (!value) return 0;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object") {
    const maybeTimestamp = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTimestamp.toDate === "function") {
      return maybeTimestamp.toDate().getTime();
    }
    if (typeof maybeTimestamp.seconds === "number") {
      return maybeTimestamp.seconds * 1000;
    }
  }
  return 0;
};

const asScaleNumber = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

/*
 * BROWSER-ONLY read-through cache for the property list.
 *
 * Seven client call sites each re-read the whole `properties` collection on mount -- Landing,
 * Properties, a property's detail page, Featured Projects and three dashboards. A reader going
 * Landing -> Properties -> a property -> back therefore paid four full collection reads for the
 * same handful of documents inside one session, and each one is a network round trip the page waits
 * on before it can show anything real. Measured on a production build, `/properties` took ~1.4 s to
 * reach "Showing N of N properties", nearly all of it this fetch.
 *
 * Three deliberate limits:
 *
 * 1. **Browser only.** `typeof window === "undefined"` short-circuits, so `/api/image-search` --
 *    the one server-side caller -- behaves exactly as before. Module state on the server is shared
 *    across every request the instance handles, which is a different lifetime with different
 *    consequences, and this cache was not designed for it.
 * 2. **A short TTL, not a session.** Properties change only through the SOD approval flow, so they
 *    are near-static within a visit, but a staff member who has just had a listing approved must not
 *    be told for minutes that it does not exist.
 * 3. **In-flight requests are shared.** Two components mounting in the same tick get one network
 *    request, not two. That is the common case on a dashboard, where several panels each ask for the
 *    property list at once.
 *
 * Call `invalidatePropertiesCache()` after any client-side write to `properties/` rather than
 * waiting the TTL out.
 */
const PROPERTIES_CACHE_TTL_MS = 60_000;
let propertiesCache: { at: number; value: PropertyRecord[] } | null = null;
let propertiesInFlight: { generation: number; promise: Promise<PropertyRecord[]> } | null = null;

/*
 * `propertiesGeneration` is what makes invalidation correct in the presence of a request that is
 * already in flight, and it is not decoration -- without it this cache does the opposite of its job.
 *
 * The obvious implementation (null the cache, null the in-flight promise) has two faults, both found
 * by re-reading it rather than by a failing test, which is why both now have one:
 *
 *  1. **A read that started BEFORE a write can land AFTER it.** The accountant's dashboard calls
 *     `fetchProperties()` on mount; while that is in flight the accountant edits a property, the
 *     `updateDoc` commits, and `invalidatePropertiesCache()` runs. The older request then resolves
 *     and writes its pre-edit list into the cache with a fresh timestamp -- so the invalidator's
 *     effect is undone by the very request it was meant to discard, and the stale list is served for
 *     a further 60 s. That is precisely the failure the invalidator exists to prevent.
 *  2. **A finishing request clobbers a newer one.** After invalidation a second request starts and
 *     becomes the in-flight one; the first request's `finally` then clears that slot, so a third
 *     caller opens a third network read. Harmless, but it defeats the request sharing.
 *
 * Tagging each request with the generation it was issued under fixes both: a resolving request
 * writes the cache, and clears the in-flight slot, only if no invalidation has happened since it
 * started. A superseded request still resolves normally for whoever is awaiting it -- they get data
 * that was correct when they asked -- it simply does not get to speak for everyone afterwards.
 */
let propertiesGeneration = 0;

/** Drops the cached property list so the next `fetchProperties()` goes to Firestore. */
export function invalidatePropertiesCache(): void {
  propertiesGeneration += 1;
  propertiesCache = null;
  propertiesInFlight = null;
}

export async function fetchProperties(): Promise<PropertyRecord[]> {
  if (typeof window === "undefined") return fetchPropertiesUncached();

  if (propertiesCache && Date.now() - propertiesCache.at < PROPERTIES_CACHE_TTL_MS) {
    return propertiesCache.value;
  }
  if (propertiesInFlight) return propertiesInFlight.promise;

  const generation = propertiesGeneration;
  const promise = fetchPropertiesUncached()
    .then((value) => {
      if (generation === propertiesGeneration) {
        propertiesCache = { at: Date.now(), value };
      }
      return value;
    })
    .finally(() => {
      if (propertiesInFlight?.generation === generation) propertiesInFlight = null;
    });
  propertiesInFlight = { generation, promise };
  return promise;
}

async function fetchPropertiesUncached(): Promise<PropertyRecord[]> {
  const snapshot = await getDocs(query(collection(db, "properties")));
  return mapPropertyDocs(snapshot.docs);
}

/**
 * Live listings for a staff dashboard (team QA 2026-10-27, QC-7): the same mapping and order as
 * `fetchProperties()`, so a listener and a fetch cannot disagree about what a listing is.
 */
export function subscribeProperties(
  onData: (properties: PropertyRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(query(collection(db, "properties")), (snap) => onData(mapPropertyDocs(snap.docs)), onError);
}

function mapPropertyDocs(docs: QueryDocumentSnapshot[]): PropertyRecord[] {
  const mapped = docs.map((doc) => {
    const data = doc.data({ serverTimestamps: 'estimate' }) as Partial<PropertyRecord>;
    const rawArModels = (data as { arModels?: unknown }).arModels;
    const arModels =
      rawArModels && typeof rawArModels === "object" && !Array.isArray(rawArModels)
        ? Object.entries(rawArModels as Record<string, unknown>).reduce<PropertyRecord["arModels"]>((acc, [key, value]) => {
            if (typeof value === "string") {
              const normalized = normalizeStorageUrl(value);
              if (!normalized) return acc;
              acc ??= {};
              acc[key] = { url: normalized };
              return acc;
            }
            if (!value || typeof value !== "object" || Array.isArray(value)) {
              return acc;
            }

            const entry = value as {
              url?: unknown;
              downloadUrl?: unknown;
              link?: unknown;
              label?: unknown;
              scaleProfile?: unknown;
              targetMeters?: unknown;
              minMeters?: unknown;
              maxMeters?: unknown;
            };
            const urlCandidateRaw =
              typeof entry.url === "string"
                ? entry.url
                : typeof entry.downloadUrl === "string"
                  ? entry.downloadUrl
                  : typeof entry.link === "string"
                    ? entry.link
                    : "";
            const urlCandidate = normalizeStorageUrl(urlCandidateRaw);

            if (!urlCandidate) {
              return acc;
            }

            const rawScaleProfile =
              entry.scaleProfile && typeof entry.scaleProfile === "object" && !Array.isArray(entry.scaleProfile)
                ? (entry.scaleProfile as Record<string, unknown>)
                : undefined;
            const targetMeters =
              asScaleNumber(rawScaleProfile?.targetMeters) ?? asScaleNumber(entry.targetMeters);
            const minMeters =
              asScaleNumber(rawScaleProfile?.minMeters) ?? asScaleNumber(entry.minMeters);
            const maxMeters =
              asScaleNumber(rawScaleProfile?.maxMeters) ?? asScaleNumber(entry.maxMeters);

            acc ??= {};
            acc[key] = {
              url: urlCandidate,
              label: typeof entry.label === "string" ? entry.label : undefined,
              ...(targetMeters && minMeters && maxMeters
                ? {
                    scaleProfile: {
                      targetMeters,
                      minMeters,
                      maxMeters,
                    },
                  }
                : {}),
            };
            return acc;
          }, undefined)
        : undefined;
    const wholeUrl =
      arModels &&
      typeof (arModels as { whole?: unknown }).whole === "object" &&
      (arModels as { whole?: { url?: unknown } }).whole &&
      typeof (arModels as { whole?: { url?: unknown } }).whole?.url === "string"
        ? String((arModels as { whole: { url: string } }).whole.url)
        : "";

    const storiesRaw = (data as { stories?: unknown }).stories;
    const storiesNum =
      typeof storiesRaw === "number"
        ? storiesRaw
        : typeof storiesRaw === "string"
          ? Number(storiesRaw)
          : 1;
    const stories = Number.isFinite(storiesNum) ? Math.max(1, Math.floor(storiesNum)) : 1;
    const imageCandidate =
      typeof data.image === "string"
        ? data.image
        : typeof (data as { imageUrl?: string }).imageUrl === "string"
          ? (data as { imageUrl?: string }).imageUrl ?? ""
          : typeof (data as { thumbnail?: string }).thumbnail === "string"
            ? (data as { thumbnail?: string }).thumbnail ?? ""
            : "";
    const imageType = data.type ?? '';
    const galleryImages = propertyGalleryImages(imageType, Array.isArray(data.images)
      ? data.images.map(value => normalizeStorageUrl(typeof value === 'string' ? value : '')) : []);
    const normalizedImage = resolvePropertyImage(imageType, normalizeStorageUrl(imageCandidate), galleryImages);
    const createdAtMillis = asMillis((data as { createdAt?: unknown }).createdAt);
    const updatedAtMillis = asMillis((data as { updatedAt?: unknown }).updatedAt);
    const sortKey = Math.max(createdAtMillis, updatedAtMillis);

    return {
      id: doc.id,
      name: data.name ?? "Untitled",
      location: data.location ?? "",
      coordinates: data.coordinates ?? { lat: 0, lng: 0 },
      price: Number(data.price ?? 0),
      priceBasis: data.priceBasis === 'lot-area-estimate' || data.priceBasis === 'parcel-rate' ? data.priceBasis : undefined,
      type: data.type ?? "",
      status: data.status ?? "Available",
      description: data.description ?? "",
      image: normalizedImage,
      features: Array.isArray(data.features) ? data.features : [],
      stories,
      arModels: arModels as PropertyRecord["arModels"],
      mapAddress:
        typeof (data as { mapAddress?: unknown }).mapAddress === "string"
          ? String((data as { mapAddress?: string }).mapAddress)
          : undefined,
      googleMapsUrl:
        typeof (data as { googleMapsUrl?: unknown }).googleMapsUrl === "string"
          ? String((data as { googleMapsUrl?: string }).googleMapsUrl)
          : undefined,
      mapInput:
        typeof (data as { mapInput?: unknown }).mapInput === "string"
          ? String((data as { mapInput?: string }).mapInput)
          : undefined,
      images: galleryImages.length ? galleryImages : undefined,
      floorArea: typeof (data as { floorArea?: unknown }).floorArea === "number" ? (data as { floorArea: number }).floorArea : undefined,
      lotArea: typeof (data as { lotArea?: unknown }).lotArea === "number" ? (data as { lotArea: number }).lotArea : undefined,
      bedrooms: typeof (data as { bedrooms?: unknown }).bedrooms === "number" ? (data as { bedrooms: number }).bedrooms : undefined,
      bathrooms: typeof (data as { bathrooms?: unknown }).bathrooms === "number" ? (data as { bathrooms: number }).bathrooms : undefined,
      parkingSlots: typeof (data as { parkingSlots?: unknown }).parkingSlots === "number" ? (data as { parkingSlots: number }).parkingSlots : undefined,
      completionYear: typeof (data as { completionYear?: unknown }).completionYear === "string" ? String((data as { completionYear: string }).completionYear) : undefined,
      developer: typeof (data as { developer?: unknown }).developer === "string" ? String((data as { developer: string }).developer) : undefined,
      videoUrl: typeof (data as { videoUrl?: unknown }).videoUrl === "string" ? String((data as { videoUrl: string }).videoUrl) : undefined,
      nearbyPlaces: (() => {
        const raw = (data as { nearbyPlaces?: unknown }).nearbyPlaces;
        if (!Array.isArray(raw)) return undefined;
        const places = (raw as unknown[]).filter(
          (v): v is { name: string; type: string; distance: string } =>
            !!v && typeof v === "object" && typeof (v as Record<string, unknown>).name === "string"
        );
        return places.length > 0 ? places : undefined;
      })(),
      paymentScheme: typeof (data as { paymentScheme?: unknown }).paymentScheme === "string" ? String((data as { paymentScheme: string }).paymentScheme) : undefined,
      tags: (() => {
        const raw = (data as { tags?: unknown }).tags;
        if (!Array.isArray(raw)) return undefined;
        const tags = (raw as unknown[]).filter((v): v is string => typeof v === "string");
        return tags.length > 0 ? tags : undefined;
      })(),
      modelUrl: normalizeStorageUrl(
        wholeUrl ||
          (typeof data.modelUrl === "string"
            ? data.modelUrl
            : typeof (data as { glbUrl?: string }).glbUrl === "string"
              ? (data as { glbUrl?: string }).glbUrl ?? ""
              : typeof (data as { glb?: string }).glb === "string"
                ? (data as { glb?: string }).glb ?? ""
                : typeof (data as { model?: string }).model === "string"
                  ? (data as { model?: string }).model ?? ""
                  : "")
      ),
      // The reduced public model, written by scripts/build-model-previews.js. Mapped here rather
      // than read ad hoc in the component, so every surface asking for a property gets it and the
      // anonymous-visitor rule in src/lib/modelPreview.ts has something to select.
      previewModelUrl: normalizeStorageUrl(
        typeof (data as { previewModelUrl?: string }).previewModelUrl === "string"
          ? (data as { previewModelUrl?: string }).previewModelUrl ?? ""
          : ""
      ),
      // Exposed for the homepage's "newest" ranking (src/lib/featuredProperties.ts). `asMillis`
      // answers 0 for a missing or unparseable value, which is not a date.
      createdAtMs: createdAtMillis > 0 ? createdAtMillis : undefined,
      sortKey,
    };
  });
  mapped.sort((a, b) => b.sortKey - a.sortKey);
  return mapped.map((entry) => {
    const { sortKey, ...property } = entry;
    void sortKey;
    return property;
  });
}
