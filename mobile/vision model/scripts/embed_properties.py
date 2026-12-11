import os
import io
import requests
import numpy as np
from PIL import Image
from fastai.vision.all import load_learner
import torch
import firebase_admin
from firebase_admin import credentials, firestore

SERVICE_ACCOUNT = os.environ.get('PHILVIEW_SERVICE_ACCOUNT')
MODEL_PATH = os.environ.get('PHILVIEW_MODEL_PATH', os.path.join('..','models','philview_facade_embedder.pkl'))
MODEL_VERSION = os.environ.get('PHILVIEW_MODEL_VERSION', 'philview_facade_embedder@v2')
IMAGE_SIZE = 224

if not SERVICE_ACCOUNT:
    raise SystemExit('Set PHILVIEW_SERVICE_ACCOUNT env var to service account JSON path')

cred = credentials.Certificate(SERVICE_ACCOUNT)
firebase_admin.initialize_app(cred)

fs = firestore.client()

learn = load_learner(MODEL_PATH)
learn.model.eval()
backbone = learn.model[0]
if torch.cuda.is_available():
    backbone = backbone.cuda()
device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
imagenet_mean = torch.tensor([0.485, 0.456, 0.406], dtype=torch.float32).view(1, 3, 1, 1).to(device)
imagenet_std = torch.tensor([0.229, 0.224, 0.225], dtype=torch.float32).view(1, 3, 1, 1).to(device)


def preprocess_image(img):
    resized = img.resize((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    if arr.ndim == 2:
        arr = np.repeat(arr[..., None], 3, axis=-1)
    tensor = torch.from_numpy(arr).permute(2, 0, 1).unsqueeze(0).to(device)
    return (tensor - imagenet_mean) / imagenet_std


def embed_image_bytes(image_bytes):
    img = Image.open(io.BytesIO(image_bytes)).convert('RGB')
    xb = preprocess_image(img)
    with torch.no_grad():
        feats = backbone(xb)
        if isinstance(feats, (list, tuple)):
            feats = feats[-1]
        if feats.ndim == 4:
            feats = feats.mean(dim=(-2, -1))
    return feats[0].detach().cpu().numpy().astype(float)


def main():
    props = fs.collection('properties').stream()
    updated = 0
    skipped = 0
    for doc in props:
        data = doc.to_dict() or {}
        image_url = data.get('image')
        if not image_url:
            skipped += 1
            continue
        if data.get('imageEmbeddingModel') == MODEL_VERSION and data.get('imageEmbedding'):
            skipped += 1
            continue
        try:
            resp = requests.get(image_url, timeout=15)
            resp.raise_for_status()
            emb = embed_image_bytes(resp.content)
            doc.reference.update({
                'imageEmbedding': emb.tolist(),
                'imageEmbeddingModel': MODEL_VERSION,
                'imageEmbeddingUpdatedAt': firestore.SERVER_TIMESTAMP,
            })
            updated += 1
            print(f'Updated {doc.id}')
        except Exception as e:
            skipped += 1
            print(f'Skipped {doc.id}: {e}')
    print(f'Done. Updated={updated}, Skipped={skipped}')


if __name__ == '__main__':
    main()
