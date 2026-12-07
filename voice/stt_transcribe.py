import argparse
import json
import sys
from faster_whisper import WhisperModel


def main():
    parser = argparse.ArgumentParser(description="Local Whisper speech-to-text transcription")
    parser.add_argument("audio_path", help="Path to 16kHz mono PCM WAV file")
    parser.add_argument("--model", default="base.en", help="Whisper model size (default: base.en)")
    parser.add_argument("--language", default="en", help="Language code (default: en)")
    parser.add_argument("--prompt", default="", help="Optional initial prompt for domain terms")
    args = parser.parse_args()

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    transcribe_opts = {
        "language": args.language,
        "beam_size": 5,
        "vad_filter": True,
    }
    if args.prompt.strip():
        transcribe_opts["initial_prompt"] = args.prompt.strip()

    segments, info = model.transcribe(args.audio_path, **transcribe_opts)

    text_parts = []
    for segment in segments:
        cleaned = (segment.text or "").strip()
        if cleaned:
            text_parts.append(cleaned)

    payload = {
        "text": " ".join(text_parts).strip(),
        "language": getattr(info, "language", args.language),
        "durationSeconds": round(float(getattr(info, "duration", 0.0)), 3),
    }
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        sys.exit(1)
