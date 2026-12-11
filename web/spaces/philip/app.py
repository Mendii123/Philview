"""
Philip's model on ZeroGPU (private Space). One API endpoint, `chat`, called server-side only by
src/lib/philip/zeroGpu.ts. Takes and returns JSON strings so the HTTP client stays trivial.

  in : {"messages": [{"role", "content"}...], "max_tokens", "temperature", "top_p", "reasoning_effort"}
  out: {"content", "prompt_tokens", "completion_tokens", "seconds"}  or  {"error"}
"""
import json
import time

import gradio as gr
import spaces
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL_ID = "openai/gpt-oss-120b"

tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
# MXFP4 weights (~61 GB) only fit the full 96 GB card; see size="xlarge" below.
model = AutoModelForCausalLM.from_pretrained(MODEL_ID, torch_dtype="auto", device_map="cuda")

FINAL = "<|channel|>final"
MESSAGE = "<|message|>"


def final_text(decoded: str) -> str:
    """The `final` channel of a harmony completion; the `analysis` (reasoning) channel is dropped.
    The header may carry a constraint before the message, e.g. `final <|constrain|>json<|message|>`."""
    if FINAL not in decoded:
        return ""
    header_and_text = decoded.rsplit(FINAL, 1)[1]
    if MESSAGE not in header_and_text:
        return ""
    text = header_and_text.split(MESSAGE, 1)[1]
    for stop in ("<|return|>", "<|end|>", "<|call|>"):
        text = text.split(stop, 1)[0]
    return text.strip()


assert final_text("<|channel|>analysis<|message|>think<|end|><|start|>assistant<|channel|>final<|message|> hi <|return|>") == "hi"
assert final_text("<|channel|>analysis<|message|>x<|end|><|start|>assistant<|channel|>final <|constrain|>json<|message|>{}<|return|>") == "{}"
assert final_text("<|channel|>analysis<|message|>cut off") == ""


# duration is RESERVED from the daily quota before every call, doubled for xlarge: 60 asked 120 s a call
# while calls take ~8-25 s, so a burst drained the quota and its last 2 minutes could never be used
# (2026-10-17). 40 matches the server's TURN_DEADLINE_MS: a longer call is abandoned by the caller anyway.
@spaces.GPU(duration=40, size="xlarge")
def generate(messages, max_tokens, temperature, top_p, reasoning_effort):
    inputs = tokenizer.apply_chat_template(
        messages,
        add_generation_prompt=True,
        return_tensors="pt",
        return_dict=True,
        reasoning_effort=reasoning_effort,
    ).to(model.device)
    prompt_len = inputs["input_ids"].shape[-1]
    with torch.inference_mode():
        out = model.generate(
            **inputs,
            max_new_tokens=max_tokens,
            do_sample=temperature > 0,
            temperature=temperature if temperature > 0 else None,
            top_p=top_p,
            # gpt-oss runs eager attention here (no sdpa; FA3 is Hopper-only), whose logits for an 8k-token
            # prompt are ~8 GB per layer and ran the card out of memory. Chunked prefill caps that.
            # torch.compile is not supported on ZeroGPU, so the chunked path must not compile.
            prefill_chunk_size=2048,
            disable_compile=True,
        )
    new_tokens = out[0][prompt_len:].cpu()
    return tokenizer.decode(new_tokens, skip_special_tokens=False), prompt_len, len(new_tokens)


def chat(payload: str) -> str:
    started = time.time()
    try:
        req = json.loads(payload)
        messages = [{"role": m["role"], "content": str(m["content"])} for m in req["messages"]]
        decoded, prompt_tokens, completion_tokens = generate(
            messages,
            int(min(max(req.get("max_tokens", 900), 1), 2048)),
            float(req.get("temperature", 0.2)),
            float(req.get("top_p", 0.8)),
            req.get("reasoning_effort", "medium"),
        )
        content = final_text(decoded)
        return json.dumps({
            "content": content,
            # Diagnosis only (the web client ignores it): what came back when no final answer did.
            **({} if content else {"raw_tail": decoded[-400:]}),
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "seconds": round(time.time() - started, 2),
        })
    except Exception as err:  # the caller falls back to basic mode on any error
        return json.dumps({"error": f"{type(err).__name__}: {err}"})


with gr.Blocks() as demo:
    payload = gr.Textbox(label="payload (JSON)")
    result = gr.Textbox(label="result (JSON)")
    gr.Button("Run").click(chat, payload, result, api_name="chat")

demo.queue(default_concurrency_limit=1).launch()
