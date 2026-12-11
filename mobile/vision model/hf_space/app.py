from fastapi import FastAPI, UploadFile, File, Header
from fastapi.responses import JSONResponse
from fastai.vision.all import load_learner
import numpy as np
from PIL import Image
import io
import torch
import os
import pathlib
import logging
import sys
import pickle
import hmac

import embed_v2

if os.name != "nt":
    pathlib.WindowsPath = pathlib.PosixPath

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
    force=True,
)
logger = logging.getLogger("philview_vision")

app = FastAPI()

MODEL_PATH = "philview_facade_embedder.pkl"
MODEL_VERSION = "philview_facade_embedder@v2"
IMAGE_SIZE = 224

learner = None
backbone = None
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
imagenet_mean = torch.tensor([0.485, 0.456, 0.406], dtype=torch.float32).view(1, 3, 1, 1).to(device)
imagenet_std = torch.tensor([0.229, 0.224, 0.225], dtype=torch.float32).view(1, 3, 1, 1).to(device)

_VALID_KEYS = {
    key for key in (
        os.environ.get("PHILVIEW_VISION_ANDROID_KEY"),
        os.environ.get("PHILVIEW_VISION_WEB_KEY"),
    )
    if key
}


def _is_authorized(request_key: str | None) -> bool:
    # Empty _VALID_KEYS (secrets not configured) fails closed, not open —
    # a misconfigured deploy must lock the endpoint, not silently expose it.
    if not request_key or not _VALID_KEYS:
        return False
    request_key_bytes = request_key.encode("utf-8", "ignore")
    return any(hmac.compare_digest(request_key_bytes, valid.encode("utf-8")) for valid in _VALID_KEYS)


def load_model():
    global learner, backbone
    if learner is None:
        logger.info("Loading learner from %s", MODEL_PATH)
        try:
            learner = torch.load(MODEL_PATH, map_location="cpu", pickle_module=pickle, weights_only=False)
        except TypeError:
            learner = torch.load(MODEL_PATH, map_location="cpu", pickle_module=pickle)
        if hasattr(learner, "dls"):
            learner.dls.cpu()
        learner.model.eval()
        backbone = learner.model[0].to(device)
        logger.info("Learner loaded on %s", device)


def preprocess_image(img: Image.Image) -> torch.Tensor:
    resized = img.resize((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    if arr.ndim == 2:
        arr = np.repeat(arr[..., None], 3, axis=-1)
    tensor = torch.from_numpy(arr).permute(2, 0, 1).unsqueeze(0).to(device)
    return (tensor - imagenet_mean) / imagenet_std


def extract_embedding(xb: torch.Tensor) -> np.ndarray:
    with torch.no_grad():
        feats = backbone(xb)
        if isinstance(feats, (list, tuple)):
            feats = feats[-1]
        if feats.ndim == 4:
            feats = feats.mean(dim=(-2, -1))
    return feats[0].detach().cpu().numpy().astype(float)


@app.get("/")
def root():
    return {"status": "ok", "service": "philview_vision", "endpoints": ["/embed", "/embed/v2"]}


@app.get("/health")
def health():
    # "model" stays the old /embed model: installed APKs read it.
    return {
        "status": "ok",
        "model": MODEL_VERSION,
        "models": {"/embed": MODEL_VERSION, "/embed/v2": embed_v2.MODEL_VERSION},
    }


@app.post("/embed")
async def embed_image(
    file: UploadFile = File(...),
    x_philview_vision_key: str | None = Header(default=None, alias="X-Philview-Vision-Key"),
):
    if not _is_authorized(x_philview_vision_key):
        return JSONResponse({"error": "Unauthorized", "stage": "auth"}, status_code=401)
    stage = "init"
    try:
        stage = "load_model"
        load_model()
        stage = "read_file"
        content = await file.read()
        if not content:
            return JSONResponse({"error": "No image file received."}, status_code=400)
        stage = "decode_image"
        img = Image.open(io.BytesIO(content)).convert("RGB")
        stage = "preprocess"
        xb = preprocess_image(img)
        stage = "extract_embedding"
        emb = extract_embedding(xb)
        return JSONResponse(
            {
                "embedding": emb.tolist(),
                "dim": int(emb.shape[0]),
                "model": MODEL_VERSION,
            }
        )
    except Exception as e:
        logger.exception("embed_image failed at stage=%s", stage)
        return JSONResponse({"error": str(e), "stage": stage}, status_code=500)


@app.post("/embed/v2")
async def embed_image_v2(
    file: UploadFile = File(...),
    x_philview_vision_key: str | None = Header(default=None, alias="X-Philview-Vision-Key"),
):
    """Photo search v2: DINOv2-small CLS, three views (full, centre 70 %, centre 50 %). See embed_v2.py."""
    if not _is_authorized(x_philview_vision_key):
        return JSONResponse({"error": "Unauthorized", "stage": "auth"}, status_code=401)
    stage = "read_file"
    try:
        content = await file.read()
        if not content:
            return JSONResponse({"error": "No image file received."}, status_code=400)
        stage = "embed"
        views = embed_v2.embed_views(content)
        return JSONResponse({"model": embed_v2.MODEL_VERSION, "dim": embed_v2.DIM, "views": views})
    except Exception as e:
        logger.exception("embed_image_v2 failed at stage=%s", stage)
        return JSONResponse({"error": str(e), "stage": stage}, status_code=500)
