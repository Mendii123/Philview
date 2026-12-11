---
title: Philview Philip
sdk: gradio
sdk_version: 6.30.0
python_version: "3.12"
app_file: app.py
pinned: false
---

Philip's model (`openai/gpt-oss-120b`) for Philview, on ZeroGPU. Private: called only by the Philview
web server (`src/lib/philip/zeroGpu.ts`) with the Space owner's token. Source of truth is
`spaces/philip/` in the Philview web repo; upload from there, never edit here.
