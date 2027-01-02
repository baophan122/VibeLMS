import gc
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
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")

import numpy as np

# Run TTS synthesis at slightly lower OS scheduling priority on POSIX so the
# Node.js web server stays responsive during background pre-warming.
if hasattr(os, "nice"):
    try:
        os.nice(5)
    except OSError:
        pass

from kokoro_onnx import Kokoro


def polish_waveform(samples: np.ndarray, sample_rate: int) -> np.ndarray:
    """Sanitizes NaN/Inf, removes DC offset, and applies a gentle 6ms fade-in/fade-out."""
    arr = np.asarray(samples, dtype=np.float32)
    if arr.size == 0:
        return arr
    arr = np.nan_to_num(arr, nan=0.0, posinf=1.0, neginf=-1.0)
    arr = arr - float(np.mean(arr))
    fade = min(int(sample_rate * 0.006), arr.size // 4)
    if fade > 1:
        ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
        arr[:fade] *= ramp
        arr[-fade:] *= ramp[::-1]
    return np.clip(arr, -1.0, 1.0)


def write_wav_pcm16(path: str, samples: np.ndarray, sample_rate: int) -> None:
    cleaned = polish_waveform(samples, sample_rate)
    pcm16 = (cleaned * 32767.0).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm16.tobytes())


def main() -> int:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass

    if len(sys.argv) < 3:
        sys.stderr.write("Usage: kokoro_worker.py <model_path> <voices_path>\n")
        sys.stderr.flush()
        return 2

    model_path = sys.argv[1]
    voices_path = sys.argv[2]

    kokoro = Kokoro(model_path, voices_path)

    try:
        sys.stdout.write(json.dumps({"ready": True}) + "\n")
        sys.stdout.flush()
    except BrokenPipeError:
        return 0

    for raw_line in sys.stdin:
        line = raw_line.lstrip("\ufeff").strip()
        if not line:
            continue
        req_id = None
        samples = None
        try:
            req = json.loads(line)
            if not isinstance(req, dict):
                raise ValueError("Invalid request payload: expected JSON object")
            req_id = req.get("reqId")
            action = str(req.get("action", "synthesize"))

            if action == "phonemize":
                terms = req.get("terms")
                if not isinstance(terms, list):
                    raise ValueError("Missing terms list")
                results = []
                for raw_term in terms[:100]:
                    term = str(raw_term or "").strip()
                    if not term:
                        results.append({"gb": None, "us": None})
                        continue
                    try:
                        gb = kokoro.tokenizer.phonemize(term, lang="en-gb").strip() or None
                    except Exception:
                        gb = None
                    try:
                        us = kokoro.tokenizer.phonemize(term, lang="en-us").strip() or None
                    except Exception:
                        us = None
                    results.append({"gb": gb, "us": us})
                sys.stdout.write(json.dumps({"ok": True, "reqId": req_id, "results": results}) + "\n")
                sys.stdout.flush()
                continue

            text = str(req.get("text", "")).strip()
            voice = str(req.get("voice", "bf_emma"))
            lang = str(req.get("lang", "en-gb"))
            speed = float(req.get("speed", 1.0))
            out_path = str(req.get("outPath", ""))
            if not text or not out_path:
                raise ValueError("Missing text or outPath")

            samples, sample_rate = kokoro.create(text, voice=voice, speed=speed, lang=lang)
            if samples is None or len(samples) == 0:
                raise ValueError("TTS synthesis produced empty audio")
            write_wav_pcm16(out_path, samples, int(sample_rate))
            del samples
            samples = None

            sys.stdout.write(
                json.dumps({"ok": True, "reqId": req_id, "sampleRate": int(sample_rate)}) + "\n"
            )
            sys.stdout.flush()
        except BrokenPipeError:
            return 0
        except Exception as exc:
            try:
                sys.stdout.write(json.dumps({"ok": False, "reqId": req_id, "error": str(exc)}) + "\n")
                sys.stdout.flush()
            except BrokenPipeError:
                return 0
        finally:
            samples = None
            gc.collect()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
