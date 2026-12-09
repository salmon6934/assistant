import asyncio
import base64
import json
import sys
import edge_tts
from faster_whisper import WhisperModel

_models: dict[str, WhisperModel] = {}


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

    model = get_whisper_model(model_name)
    segments, info = model.transcribe(
        wav_path,
        language="en",
        beam_size=1,
        best_of=1,
        vad_filter=True,
        initial_prompt=initial_prompt,
    )
    text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()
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
