# MCP Firebase Server - Cloud Run Deployment

This deployment is for the MCP Firebase server used by the mobile agent.

## 1) Prerequisites
- Google Cloud SDK (`gcloud`) installed and authenticated.
- Project set to `philview-f38b8` (or your target project).
- A Firebase Admin service account JSON **stored outside the repo**.

## 2) Enable required APIs
```
gcloud config set project philview-f38b8
gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com
```

## 3) Store the service account JSON in Secret Manager
```
gcloud secrets create philview-mcp-sa --data-file="C:\path\to\service-account.json"
```

If the secret already exists:
```
gcloud secrets versions add philview-mcp-sa --data-file="C:\path\to\service-account.json"
```

## 4) Build & deploy to Cloud Run
From the `Philview-Web(scaffold)` root:
```
gcloud builds submit --config scripts/mcp/cloudbuild.yaml .
gcloud run deploy philview-mcp \
  --image gcr.io/philview-f38b8/philview-mcp \
  --region asia-southeast1 \
  --platform managed \
  --allow-unauthenticated \
  --port 3335 \
  --set-secrets=FIREBASE_SERVICE_ACCOUNT_JSON=philview-mcp-sa:latest \
  --set-env-vars MCP_HOST=0.0.0.0,MCP_FIREBASE_PORT=3335
```
Notes on the flags above (both fixed 2026-07-14 after the original versions failed on a real redeploy):
- `gcloud builds submit --tag ... -f scripts/mcp/Dockerfile .` does not work with current gcloud versions (`-f` isn't a recognized flag outside a `--config` file) — use `scripts/mcp/cloudbuild.yaml` via `--config` instead, which already points at the correct non-root Dockerfile path.
- `--port 3335` is required. The server always listens on `MCP_FIREBASE_PORT` (see `firebase-mcp-server.js`), but Cloud Run's default expected container port is 8080 — without `--port 3335`, the revision fails its health check and never goes live, even though the image itself is fine.

Cloud Run will output a URL like:
```
https://philview-mcp-<hash>-as.a.run.app
```
Your MCP URL will be:
```
https://philview-mcp-<hash>-as.a.run.app/mcp
```

## 5) Configure the web app (App Hosting)
Set these environment variables for the hosted Next.js app:
- `MCP_FIREBASE_URL=https://philview-mcp-<hash>-as.a.run.app/mcp`
- `HUGGINGFACE_API_KEY=<your hf key>`
- optional: `HF_CHAT_MODEL=<model id>`

After setting env vars, redeploy App Hosting.

## Notes
- Do NOT keep the service account JSON inside any repo.
- If you accidentally committed it, delete + rotate the key in Firebase.
