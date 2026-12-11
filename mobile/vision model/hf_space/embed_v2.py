"""Photo search v2 embedder (Bench, 2026-11-09: "Rebuild + measure").

facebook/dinov2-small CLS token, L2-normalised, after EXIF-transpose, transparency onto white and
pad-to-square at 224 px (ImageNet-mean grey). This is exactly the preprocessing the offline eval
measured (`vision model/eval/evaluate.py`: open_fixed, pad_square, center_crop), so its numbers carry
over: held-out top-1 0.99 on the synthetic set with the 3 query views.

No fastai here on purpose: the old /embed model in app.py is untouched, and this module can be
imported on its own (tests, local seeding).
"""
import io

import numpy as np
import torch
from PIL import Image, ImageOps

MODEL_ID = "facebook/dinov2-small"
MODEL_VERSION = "dinov2-small-cls@v1"
DIM = 384
SIZE = 224
PAD_FILL = (124, 116, 104)  # ImageNet mean, normalises to ~0
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)
# Query views: full frame, centre 70 %, centre 50 % (the house usually sits mid-frame inside a screen or a sheet).
VIEW_FRACTIONS = (1.0, 0.7, 0.5)

_model = None


def load_model():
    global _model
    if _model is None:
        from transformers import Dinov2Model

        _model = Dinov2Model.from_pretrained(MODEL_ID).eval()
    return _model


def open_image(content: bytes) -> Image.Image:
    """EXIF orientation applied (phones store portrait shots sideways), transparency composited on white."""
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(content)))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.split()[3])
        return bg
    return im.convert("RGB")


def centre_crop(im: Image.Image, frac: float) -> Image.Image:
    if frac >= 1.0:
        return im
    w, h = im.size
    cw, ch = int(w * frac), int(h * frac)
    left, top = (w - cw) // 2, (h - ch) // 2
    return im.crop((left, top, left + cw, top + ch))


def to_tensor(im: Image.Image) -> torch.Tensor:
    padded = ImageOps.pad(im, (SIZE, SIZE), Image.Resampling.BICUBIC, color=PAD_FILL)
    a = torch.from_numpy(np.asarray(padded, dtype=np.float32) / 255.0).permute(2, 0, 1)
    return (a - MEAN) / STD


@torch.no_grad()
def embed_views(content: bytes) -> list[list[float]]:
    """One L2-normalised 384-d vector per view, in VIEW_FRACTIONS order (index 0 is the full frame)."""
    im = open_image(content)
    x = torch.stack([to_tensor(centre_crop(im, f)) for f in VIEW_FRACTIONS])
    cls = load_model()(pixel_values=x).last_hidden_state[:, 0]  # already layer-normed (= pooler_output)
    cls = torch.nn.functional.normalize(cls, dim=1)
    return cls.cpu().numpy().astype(float).tolist()
