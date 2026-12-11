FROM python:3.10-slim

WORKDIR /app

COPY requirements.txt /app/
RUN pip install --no-cache-dir -r requirements.txt

# /embed/v2's DINOv2-small weights are baked into the image, so a cold start does not fetch them.
ENV HF_HOME=/app/hf_cache
RUN python -c "from transformers import Dinov2Model; Dinov2Model.from_pretrained('facebook/dinov2-small')" \
    && chmod -R a+rX /app/hf_cache

COPY app.py embed_v2.py /app/
COPY philview_facade_embedder.pkl /app/

EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
