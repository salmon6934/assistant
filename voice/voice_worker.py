import asyncio
import base64
import gc
import io
import json
import os
import sys
import threading
import time
import wave
import edge_tts
import numpy as np
from faster_whisper import WhisperModel

_models: dict[str, WhisperModel] = {}
_kokoro = None
_kokoro_lock = threading.Lock()
_kokoro_last_used = 0.0
_kokoro_sleep_timer: threading.Timer | None = None
KOKORO_IDLE_TTL_SECONDS = 600.0
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
KOKORO_MODEL_PATH = os.path.join(BASE_DIR, "models", "kokoro", "kokoro-v1.0.int8.onnx")
KOKORO_VOICES_PATH = os.path.join(BASE_DIR, "models", "kokoro", "voices-v1.0.bin")


def _schedule_kokoro_sleep(ttl_seconds: float = KOKORO_IDLE_TTL_SECONDS) -> None:
    global _kokoro_sleep_timer
    if _kokoro_sleep_timer is not None:
        _kokoro_sleep_timer.cancel()
        _kokoro_sleep_timer = None

    def _sleep_if_idle() -> None:
        global _kokoro, _kokoro_sleep_timer
        with _kokoro_lock:
            if _kokoro is not None and (time.monotonic() - _kokoro_last_used) >= ttl_seconds:
                _kokoro = None
                _kokoro_sleep_timer = None
                gc.collect()

    timer = threading.Timer(ttl_seconds, _sleep_if_idle)
    timer.daemon = True
    timer.start()
    _kokoro_sleep_timer = timer


def get_kokoro(ttl_seconds: float = KOKORO_IDLE_TTL_SECONDS):
    global _kokoro, _kokoro_last_used
    with _kokoro_lock:
        if _kokoro is None:
            from kokoro_onnx import Kokoro
            _kokoro = Kokoro(KOKORO_MODEL_PATH, KOKORO_VOICES_PATH)
        _kokoro_last_used = time.monotonic()
        _schedule_kokoro_sleep(ttl_seconds)
        return _kokoro


def get_whisper_model(model_name: str) -> WhisperModel:
    if model_name not in _models:
        _models[model_name] = WhisperModel(model_name, device="cpu", compute_type="int8")
    return _models[model_name]


def format_rate(rate_int: int) -> str:
    clamped = max(-10, min(10, int(rate_int)))
    pct = clamped * 5
    return f"+{pct}%" if pct >= 0 else f"{pct}%"


def format_volume(vol_int: int) -> str:
    clamped = max(0, min(100, int(vol_int)))
    pct = clamped - 100
    return f"+{pct}%" if pct >= 0 else f"{pct}%"


def handle_stt(req: dict) -> dict:
    wav_path = req["wav_path"]
    model_name = req.get("model") or "base.en"
    initial_prompt = req.get("prompt") or None
    hotwords = req.get("hotwords") or None

    model = get_whisper_model(model_name)
    segments, info = model.transcribe(
        wav_path,
        language="en",
        beam_size=1,
        best_of=1,
        vad_filter=True,
        condition_on_previous_text=False,
        initial_prompt=initial_prompt,
        hotwords=hotwords,
    )
    kept_texts = []
    for seg in segments:
        if model_name == "tiny.en":
            if getattr(seg, "no_speech_prob", 0.0) > 0.50:
                continue
            if getattr(seg, "avg_logprob", 0.0) < -0.85:
                continue
        if seg.text and seg.text.strip():
            kept_texts.append(seg.text.strip())
    text = " ".join(kept_texts).strip()
    return {
        "text": text,
        "language": getattr(info, "language", "en") or "en",
        "durationSeconds": round(float(getattr(info, "duration", 0.0) or 0.0), 3),
    }


async def handle_tts_edge(loop_req: dict) -> dict:
    communicate = edge_tts.Communicate(
        text=loop_req["text"],
        voice=loop_req.get("voice") or "en-US-AvaMultilingualNeural",
        rate=format_rate(loop_req.get("rate", 1)),
        volume=format_volume(loop_req.get("volume", 100)),
    )
    await communicate.save(loop_req["out_file"])
    return {"saved": True}


async def handle_tts_edge_stream(loop_req: dict, req_id: str | None) -> dict:
    communicate = edge_tts.Communicate(
        text=loop_req["text"],
        voice=loop_req.get("voice") or "en-US-AvaMultilingualNeural",
        rate=format_rate(loop_req.get("rate", 1)),
        volume=format_volume(loop_req.get("volume", 100)),
    )
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            encoded = base64.b64encode(chunk["data"]).decode("ascii")
            sys.stdout.write(json.dumps({"id": req_id, "chunk": encoded}) + "\n")
            sys.stdout.flush()
    return {"streamed": True}


def _compress_internal_pauses(samples: np.ndarray, sr: int, min_pause_ms: float = 100.0) -> np.ndarray:
    """Halve internal pause durations (e.g. around commas) without introducing clicks."""
    if len(samples) == 0 or sr <= 0:
        return samples
    min_len = int(sr * (min_pause_ms / 1000.0))
    silent = np.abs(samples) < 0.008
    padded = np.concatenate(([False], silent, [False]))
    starts = np.where(~padded[:-1] & padded[1:])[0]
    ends = np.where(padded[:-1] & ~padded[1:])[0]

    parts = []
    cursor = 0
    total = len(samples)
    for st, en in zip(starts, ends):
        run_len = int(en - st)
        if st > 0 and en < total and run_len >= min_len:
            keep_edge = max(1, run_len // 4)
            parts.append(samples[cursor : st + keep_edge])
            cursor = en - keep_edge
    if not parts:
        return samples
    parts.append(samples[cursor:])
    return np.concatenate(parts)


def handle_tts_kokoro(req: dict) -> dict:
    voice = req.get("voice") or "af_bella"
    rate_int = max(-10, min(10, int(req.get("rate", 1))))
    speed = max(0.6, min(1.5, 1.0 + rate_int * 0.04))
    vol_int = max(0, min(100, int(req.get("volume", 100))))
    lang = "en-gb" if voice.startswith(("bf_", "bm_")) else "en-us"
    ttl = float(req.get("idle_ttl_seconds") or KOKORO_IDLE_TTL_SECONDS)

    kokoro = get_kokoro(ttl)
    samples, sr = kokoro.create(req["text"], voice=voice, speed=speed, lang=lang)
    samples = _compress_internal_pauses(samples, sr)
    with _kokoro_lock:
        global _kokoro_last_used
        _kokoro_last_used = time.monotonic()
        _schedule_kokoro_sleep(ttl)
    if vol_int < 100:
        samples = samples * (vol_int / 100.0)
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype(np.int16)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())

    return {"audio_b64": base64.b64encode(buf.getvalue()).decode("ascii")}


def handle_warmup_kokoro(req: dict) -> dict:
    ttl = float(req.get("idle_ttl_seconds") or KOKORO_IDLE_TTL_SECONDS)
    get_kokoro(ttl)
    return {"warmed": True, "idleTtlSeconds": ttl}


def main() -> None:
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    # Signal readiness
    sys.stdout.write(json.dumps({"ready": True}) + "\n")
    sys.stdout.flush()

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            op = req.get("op")
            if op == "stt":
                result = handle_stt(req)
            elif op == "tts_edge":
                result = loop.run_until_complete(handle_tts_edge(req))
            elif op == "tts_edge_stream":
                result = loop.run_until_complete(handle_tts_edge_stream(req, req_id))
            elif op == "tts_kokoro":
                result = handle_tts_kokoro(req)
            elif op == "warmup_kokoro":
                result = handle_warmup_kokoro(req)
            elif op == "kokoro_status":
                result = {"loaded": _kokoro is not None}
            elif op == "ping":
                result = {"pong": True}
            else:
                raise ValueError(f"Unsupported worker op: {op}")

            sys.stdout.write(json.dumps({"id": req_id, "ok": True, "result": result}) + "\n")
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\n")
            sys.stdout.flush()

    loop.close()


if __name__ == "__main__":
    main()
