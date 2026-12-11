/* eslint-disable no-console */
const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

const defaultServiceAccountPath = path.join(__dirname, "service-account.json");
let serviceAccountPath =
  process.env.GOOGLE_APPLICATION_CREDENTIALS || defaultServiceAccountPath;

if (!fs.existsSync(serviceAccountPath)) {
  const fallback = fs
    .readdirSync(__dirname)
    .find((name) => name.includes("firebase-adminsdk") && name.endsWith(".json"));
  if (fallback) {
    serviceAccountPath = path.join(__dirname, fallback);
  }
}

if (!fs.existsSync(serviceAccountPath)) {
  console.error(
    "Missing service account JSON. Set GOOGLE_APPLICATION_CREDENTIALS or place scripts/service-account.json."
  );
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));
const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
const storageBucket =
  process.env.FIREBASE_STORAGE_BUCKET || serviceAccount.storage_bucket;

if (!projectId || !storageBucket) {
  console.error("Missing FIREBASE_PROJECT_ID or FIREBASE_STORAGE_BUCKET.");
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  storageBucket,
});

const db = admin.firestore();
const bucket = admin.storage().bucket();

const skylineModel = {
  propertyNames: ["Skyline Residences"],
  filePath:
    "C:\\Users\\user\\Desktop\\Prototype3\\3d Models\\1st model\\Model_A_Centered.glb",
  storagePath: "property-models/Model_A_Centered.glb",
  modelName: "Model A Centered",
};

const AR_FIELD_KEYS = [
  "arModelUrl",
  "arModelPath",
  "arModelName",
  "glbUrl",
  "modelUrl",
];

function normalizeName(value) {
  return (value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function findPropertyMatches(properties, model) {
  if (model.propertyIds?.length) {
    const idMatches = properties.filter((property) =>
      model.propertyIds.includes(property.id)
    );
    if (idMatches.length) {
      return idMatches;
    }
  }

  const lookupNames = model.propertyNames ?? [];
  if (!lookupNames.length) {
    return [];
  }
  const normalizedLookups = lookupNames.map(normalizeName);

  return properties.filter((property) => {
    const normalizedName = normalizeName(property.name);
    return normalizedLookups.some(
      (lookup) =>
        normalizedName === lookup || normalizedName.includes(lookup)
    );
  });
}

async function uploadAndUpdate(model, properties) {
  if (!fs.existsSync(model.filePath)) {
    console.warn(`GLB file not found: ${model.filePath}`);
    return;
  }

  await bucket.upload(model.filePath, {
    destination: model.storagePath,
    metadata: { contentType: "model/gltf-binary" },
  });

  const file = bucket.file(model.storagePath);
  const [signedUrl] = await file.getSignedUrl({
    action: "read",
    expires: "03-01-2500",
  });

  const updates = {
    arModelUrl: signedUrl,
    arModelPath: model.storagePath,
    arModelName: model.modelName,
  };

  const matches = findPropertyMatches(properties, model);
  if (!matches.length) {
    console.warn(
      `No property found for "${(model.propertyNames || []).join(", ")}".`
    );
    return { matches: [], updates: null };
  }

  const batch = db.batch();
  matches.forEach((property) => {
    batch.set(property.ref, updates, { merge: true });
  });
  await batch.commit();

  console.log(`Updated "${model.modelName}" for ${matches.length} property(s).`);
  return { matches, updates };
}

function buildClearArUpdates() {
  return AR_FIELD_KEYS.reduce((acc, key) => {
    acc[key] = admin.firestore.FieldValue.delete();
    return acc;
  }, {});
}

async function clearArForOtherProperties(properties, keepIds) {
  const updates = buildClearArUpdates();
  if (!Object.keys(updates).length) {
    return;
  }
  const batch = db.batch();
  properties.forEach((property) => {
    if (!keepIds.has(property.id)) {
      batch.set(property.ref, updates, { merge: true });
    }
  });
  await batch.commit();
}

async function run() {
  const propertiesSnapshot = await db.collection("properties").get();
  const properties = propertiesSnapshot.docs.map((doc) => ({
    ref: doc.ref,
    id: doc.id,
    name: doc.get("name") || doc.id,
  }));
  const result = await uploadAndUpdate(skylineModel, properties);
  const keepIds = new Set(result?.matches?.map((property) => property.id) || []);
  await clearArForOtherProperties(properties, keepIds);
  console.log("Done.");
}

run().catch((error) => {
  console.error("Failed to seed property models:", error);
  process.exit(1);
});
