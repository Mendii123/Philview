# Vision Model (Philview Mobile)

This folder holds the training workspace for the **AI image search** feature.
Goal: given a query property image, return similar properties by comparing image embeddings.

## Recommended Model
- **ConvNeXt-Tiny** (FastAI + timm). Strong features, efficient on RTX 4060.

## Environment (Miniconda)
1) Install Miniconda (Windows x64):
   https://docs.conda.io/en/latest/miniconda.html

2) Create env:
```powershell
cd "C:\Users\user\Desktop\Prototype3\Philview-Mobile(scaffold)\vision model"
conda env create -f environment.yml
conda activate philview-vision
```

3) Launch Jupyter:
```powershell
jupyter lab
```

## Data Layout
```
vision model/
  data/
    raw/
      source/
        kaggle_house_socal/   # original Kaggle files
    labels/
      auto_labels.csv
    processed/
      labeled/
        classic/
        contemporary/
        industrial/
        mediterranean/
        minimalist/
        modern/
    cache/
```

## Data Sources
We use a Kaggle housing dataset as the raw source and keep it under:
`data/raw/source/kaggle_house_socal/`

Labeled images live under:
`data/processed/labeled/`

The auto-labeling CSV is stored at:
`data/labels/auto_labels.csv`

## Notebook
Open: `notebooks/01_train_facade_embedder.ipynb`

This notebook:
- Uses **local labeled images** from `data/processed/labeled`
- Trains a ConvNeXt model
- Exports embeddings

## Outputs
- `models/philview_facade_embedder.pkl`
- `outputs/embeddings.parquet`
- `outputs/index.faiss`

## Hugging Face Space (Inference)
Space folder: `vision model/hf_space`

1. Create a new HF Space (Python).
2. Upload the contents of `hf_space/`.
3. Replace `philview_vision_api_url` in `app/src/main/res/values/strings.xml`
   with your Space URL, e.g. `https://your-space.hf.space`.

## Firestore Embedding Sync
Script: `vision model/scripts/embed_properties.py`

Usage (PowerShell):
```powershell
$env:PHILVIEW_SERVICE_ACCOUNT="C:\path\to\serviceAccount.json"
$env:PHILVIEW_MODEL_PATH="C:\Users\user\Desktop\Prototype3\Philview-Mobile(scaffold)\vision model\models\philview_facade_embedder.pkl"
python "vision model\scripts\embed_properties.py"
```

