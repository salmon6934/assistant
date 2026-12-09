import argparse
import asyncio
import edge_tts


def format_rate(rate_int: int) -> str:
    clamped = max(-10, min(10, int(rate_int)))
    pct = clamped * 5
    return f"+{pct}%" if pct >= 0 else f"{pct}%"


def format_volume(vol_int: int) -> str:
    clamped = max(0, min(100, int(vol_int)))
    pct = clamped - 100
    return f"+{pct}%" if pct >= 0 else f"{pct}%"


async def run(text: str, out_file: str, voice: str, rate: int, volume: int) -> None:
    communicate = edge_tts.Communicate(
        text=text,
        voice=voice,
        rate=format_rate(rate),
        volume=format_volume(volume),
    )
    await communicate.save(out_file)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--text-file", required=True)
    parser.add_argument("--out-file", required=True)
    parser.add_argument("--voice", default="en-US-AvaMultilingualNeural")
    parser.add_argument("--rate", type=int, default=1)
    parser.add_argument("--volume", type=int, default=100)
    args = parser.parse_args()

    with open(args.text_file, "r", encoding="utf-8") as f:
        text = f.read().strip()

    if not text:
        raise ValueError("Input text is empty.")

    asyncio.run(run(text, args.out_file, args.voice, args.rate, args.volume))


if __name__ == "__main__":
    main()
