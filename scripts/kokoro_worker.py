import json
import os
import sys
import wave

# Cap OpenMP/ONNX Runtime CPU threads BEFORE importing numpy/kokoro_onnx
# so a 2-vCPU VPS stays responsive for web requests.
_cpu_threads = os.environ.get("KOKORO_CPU_THREADS", "2")
os.environ.setdefault("OMP_NUM_THREADS", _cpu_threads)
os.environ.setdefault("OPENBLAS_NUM_THREADS", _cpu_threads)
os.environ.setdefault("MKL_NUM_THREADS", _cpu_threads)
os.environ.setdefault("ORT_NUM_THREADS", _cpu_threads)

import numpy as np
from kokoro_onnx import Kokoro


def write_wav_pcm16(path: str, samples: np.ndarray, sample_rate: int) -> None:
    clipped = np.clip(samples, -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm16.tobytes())


def main() -> int:
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: kokoro_worker.py <model_path> <voices_path>\n")
        return 2

    model_path = sys.argv[1]
    voices_path = sys.argv[2]

    kokoro = Kokoro(model_path, voices_path)

    sys.stdout.write(json.dumps({"ready": True}) + "\n")
    sys.stdout.flush()

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            text = str(req.get("text", "")).strip()
            voice = str(req.get("voice", "bf_emma"))
            lang = str(req.get("lang", "en-gb"))
            speed = float(req.get("speed", 1.0))
            out_path = str(req.get("outPath", ""))
            if not text or not out_path:
                raise ValueError("Missing text or outPath")

            samples, sample_rate = kokoro.create(text, voice=voice, speed=speed, lang=lang)
            write_wav_pcm16(out_path, np.asarray(samples, dtype=np.float32), int(sample_rate))

            sys.stdout.write(json.dumps({"ok": True, "sampleRate": int(sample_rate)}) + "\n")
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(json.dumps({"ok": False, "error": str(exc)}) + "\n")
            sys.stdout.flush()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
