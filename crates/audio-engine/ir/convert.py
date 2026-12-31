"""Extract the two mono 48 kHz Jester Dyne captures as signed PCM24 LE."""
from argparse import ArgumentParser
from math import cos, pi
from pathlib import Path
import wave

TAPS = 2048
TAPER = 256
SOURCES = {
    "vintage30": "1_Cookie_Monster.wav",
    "greenback": "1_Nacho_Guacamole_48.wav",
}


def convert(path: Path) -> bytes:
    with wave.open(str(path), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 3, 48000):
            raise ValueError(f"{path} must be mono 48 kHz PCM24")
        data = bytearray(wav.readframes(TAPS))
    if len(data) != TAPS * 3:
        raise ValueError(f"{path} is too short")

    for i in range(TAPER):
        offset = 3 * (TAPS - TAPER + i)
        sample = int.from_bytes(data[offset:offset + 3], "little", signed=True)
        gain = 0.5 * (1 + cos(pi * i / (TAPER - 1)))
        data[offset:offset + 3] = round(sample * gain).to_bytes(3, "little", signed=True)
    return bytes(data)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="directory containing both WAV files")
    source = parser.parse_args().source
    for name, filename in SOURCES.items():
        Path(__file__).with_name(f"{name}.pcm").write_bytes(convert(source / filename))

