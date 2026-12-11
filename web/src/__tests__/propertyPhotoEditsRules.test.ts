import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { propertyPhotoEdits, removePropertyPhoto } from '@/lib/propertyPhotoEdits';
import { LOT_PLACEHOLDER_IMAGE } from '@/lib/propertyImages';

const projectId = 'demo-philview-rules-test';
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('property gallery persistence with real client rules', () => {
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');
  const apps: import('firebase/app').FirebaseApp[] = [];
  const databases: import('firebase/firestore').Firestore[] = [];
  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps()[0] ?? adminApp.initializeApp({ projectId });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const client = await import('firebase/app'); fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const role of ['accountant', 'client']) {
      const uid = `photo-edit-${role}`;
      await admin.doc(`users/${uid}`).set({ role, archived: false });
      const app = client.initializeApp({ projectId, apiKey: 'emulator' }, uid); apps.push(app);
      const db = fs.getFirestore(app); fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } }); databases.push(db);
    }
  });
  afterAll(async () => {
    await Promise.all(databases.map(db => fs.terminate(db)));
    const { deleteApp } = await import('firebase/app'); await Promise.all(apps.map(app => deleteApp(app)));
  });
  it('accountant can clear the final gallery photo and its cover while preserving other listing fields', async () => {
    const photo = 'https://example.invalid/lot.jpg', before = { type: 'Lot Only', image: photo, images: [photo] };
    await admin.doc('properties/photo-edit-empty').set({ ...before, name: 'Unchanged lot', lotArea: 100, price: 3_400_000 });
    const patch = propertyPhotoEdits({ type: before.type, ...removePropertyPhoto(before, photo) });
    await fs.updateDoc(fs.doc(databases[0], 'properties/photo-edit-empty'), patch);
    expect((await admin.doc('properties/photo-edit-empty').get()).data()).toEqual({
      ...before, name: 'Unchanged lot', lotArea: 100, price: 3_400_000, image: LOT_PLACEHOLDER_IMAGE, images: [],
    });
  });
  it('customer credentials cannot edit a property gallery', async () => {
    await admin.doc('properties/photo-edit-denied').set({ type: 'House and Lot', image: 'original', images: ['original'] });
    await expect(fs.updateDoc(fs.doc(databases[1], 'properties/photo-edit-denied'), { images: [], image: '' })).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await admin.doc('properties/photo-edit-denied').get()).data()?.images).toEqual(['original']);
  });
});
