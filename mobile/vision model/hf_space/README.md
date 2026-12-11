---
sdk: docker
app_port: 7860
---

# Philview Vision Embedder (HF Space)

This Space hosts the Philview image embedding model for the mobile AI image search.

## Endpoint
`POST /embed` with `multipart/form-data` file field `file`. Requires an
`X-Philview-Vision-Key` header matching one of the Space's configured secrets
(see Secrets below) — requests with a missing or invalid key receive `401 Unauthorized`.

Response:
```
{
  "embedding": [ ... ],
  "dim": 768,
  "model": "philview_facade_embedder@v2"
}
```

## `POST /embed/v2` (photo search v2, 2026-11-10)
Same multipart field (`file`) and the same `X-Philview-Vision-Key` check as `/embed`. `facebook/dinov2-small`
CLS token, L2-normalised, after EXIF-transpose, transparency onto white and pad-to-square at 224 px
(`embed_v2.py`, the exact preprocessing the offline eval measured). CPU only.

Response:
```
{
  "model": "dinov2-small-cls@v1",
  "dim": 384,
  "views": [[...full frame], [...centre 70%], [...centre 50%]]
}
```
The web route `/api/image-search` scores a listing as the best cosine of any view against any of the
listing's reference vectors (`propertyEmbeddings/{propertyId}`, seeded from `views[0]` of every listing
image by the web repo's `npm run seed:embeddings:v2`).

`/embed` and its model are unchanged: installed APKs match on-device against the old 768-d
`properties.imageEmbedding`. `/health` reports both models (`model` stays the `/embed` one).

**Run it locally** (Python 3.10, needed for the old `.pkl`; the `.pkl` must sit in the working directory):
```
pip install -r requirements.txt
PHILVIEW_VISION_WEB_KEY=<any> uvicorn app:app --port 7860
```
Then `node scripts/seed-embeddings-v2.js --space-url http://127.0.0.1:7860` in the web repo computes the
reference vectors with this exact code, without the deployed Space. `../check_space_v2.py` is the
self-check to run before a push.

## Secrets
This Space requires two secrets to be configured (Space settings → Variables and secrets):
- `PHILVIEW_VISION_ANDROID_KEY` — shared secret used by the Android app.
- `PHILVIEW_VISION_WEB_KEY` — shared secret used by the web app (`HF_SPACE_WEB_KEY` in its env) and its `seed:embeddings` operator script.

A request is authorized if its `X-Philview-Vision-Key` header matches either value.

## Notes
- `/embed` model loaded from `philview_facade_embedder.pkl`; `/embed/v2` weights are baked into the image at build time
- Uses FastAI transforms via `learner.dls.test_dl`
