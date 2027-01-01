import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import wave

# Cap CPU threads BEFORE importing torch / fermion so the web server stays responsive
_cpu_threads = os.environ.get("PHONON_CPU_THREADS") or os.environ.get("FERMION_CPU_THREADS") or "2"
os.environ.setdefault("FERMION_DEVICE", "cpu")
os.environ.setdefault("FERMION_CPU_THREADS", _cpu_threads)
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
os.environ.setdefault("OMP_NUM_THREADS", _cpu_threads)
os.environ.setdefault("OPENBLAS_NUM_THREADS", _cpu_threads)
os.environ.setdefault("MKL_NUM_THREADS", _cpu_threads)
os.environ.setdefault("TORCH_NUM_THREADS", _cpu_threads)

try:
    import torch

    torch.set_num_threads(max(1, int(_cpu_threads)))
except Exception:
    pass

from fermion import transcribe as fermion_transcribe
from fermion._speech import backends as fermion_backends
from fermion._speech import fetch as fermion_fetch


def _wav_duration_sec(wav_path: str) -> float:
    with wave.open(wav_path, "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate() or 16000
        return float(frames) / float(rate)


def _extract_attr_or_key(obj, name: str, default=None):
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _normalize_words(raw_words, offset_sec: float):
    out = []
    if not raw_words:
        return out
    for w in raw_words:
        text = str(_extract_attr_or_key(w, "text", "") or _extract_attr_or_key(w, "word", "") or "").strip()
        if not text:
            continue
        start = _extract_attr_or_key(w, "start", None)
        end = _extract_attr_or_key(w, "end", None)
        if start is None:
            start = _extract_attr_or_key(w, "start_time", 0.0)
        if end is None:
            end = _extract_attr_or_key(w, "end_time", start)
        try:
            s_val = max(0.0, float(start)) + offset_sec
            e_val = max(s_val, float(end) + offset_sec)
        except Exception:
            continue
        out.append({"text": text, "start": round(s_val, 3), "end": round(e_val, 3)})
    return out


def _slice_to_wav_chunks(input_path: str, tmp_dir: str, chunk_sec: int) -> list[str]:
    ffmpeg_bin = os.environ.get("FFMPEG_BIN", "ffmpeg")
    out_pattern = os.path.join(tmp_dir, "chunk_%04d.wav")
    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        input_path,
        "-vn",
        "-af",
        "aresample=async=1:first_pts=0",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        "-f",
        "segment",
        "-segment_time",
        str(max(60, int(chunk_sec))),
        "-reset_timestamps",
        "1",
        out_pattern,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        err = (proc.stderr or "").strip() or f"ffmpeg exited with code {proc.returncode}"
        raise RuntimeError(f"Audio extraction failed: {err}")
    chunks = sorted(glob.glob(os.path.join(tmp_dir, "chunk_*.wav")))
    if not chunks:
        raise RuntimeError("No audio track found in media file")
    return chunks


def _load_speech_model(model_name: str):
    repo, profile_key, pin, local_dir = fermion_transcribe._resolve(model_name)
    engine_kind = fermion_backends.resolve_for("`fermion transcribe`", pin)
    fermion_backends.require_engine_for(engine_kind, pin.get("backend", ""))
    model_dir = (
        local_dir if local_dir is not None else fermion_fetch.ensure(repo, profile_key, pin)
    )
    return fermion_backends.load(
        engine_kind,
        model_dir,
        profile=profile_key,
        backend=pin["backend"],
        quiet=True,
    )


def _transcribe_chunk(speech, wav_path: str, offset_sec: float, chunk_dur: float):
    if hasattr(speech, "transcribe_detailed"):
        try:
            result = speech.transcribe_detailed(wav_path, timestamps=True)
        except TypeError:
            result = speech.transcribe_detailed(wav_path)
        if hasattr(result, "triple"):
            text, _decode_s, _audio_s = result.triple()
            text = str(text or "").strip()
        else:
            text = str(_extract_attr_or_key(result, "text", "") or "").strip()
        timed = getattr(result, "timed", True)
        raw_words = _extract_attr_or_key(result, "words", None) if timed else None
        words = _normalize_words(raw_words, offset_sec)
        if not text and words:
            text = " ".join(w["text"] for w in words).strip()
        return text, words

    raw = speech.transcribe(wav_path)
    if isinstance(raw, tuple):
        text = str(raw[0] or "").strip()
    elif isinstance(raw, str):
        text = raw.strip()
    else:
        text = str(_extract_attr_or_key(raw, "text", "") or "").strip()
    words = []
    if text:
        words.append(
            {
                "text": text,
                "start": round(offset_sec, 3),
                "end": round(offset_sec + chunk_dur, 3),
            }
        )
    return text, words


def main() -> int:
    model_name = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PHONON_MODEL_NAME", "phonon-2.5-en")
    default_chunk_sec = int(os.environ.get("PHONON_CHUNK_SEC", "480"))

    speech = _load_speech_model(model_name)

    sys.stdout.write(json.dumps({"ready": True, "model": model_name}) + "\n")
    sys.stdout.flush()

    for raw_line in sys.stdin:
        line = raw_line.lstrip("\ufeff").strip()
        if not line:
            continue
        req_id = None
        tmp_dir = None
        try:
            req = json.loads(line)
            req_id = req.get("reqId")
            audio_path = str(req.get("audioPath", "")).strip()
            chunk_sec = int(req.get("chunkSec", default_chunk_sec) or default_chunk_sec)
            if not audio_path or not os.path.exists(audio_path):
                raise FileNotFoundError("Media file not found")

            tmp_dir = tempfile.mkdtemp(prefix="vibelms-asr-")
            chunks = _slice_to_wav_chunks(audio_path, tmp_dir, chunk_sec)

            all_texts = []
            all_words = []
            offset_sec = 0.0

            for chunk_wav in chunks:
                dur = _wav_duration_sec(chunk_wav)
                if dur <= 0.05:
                    continue
                chunk_text, chunk_words = _transcribe_chunk(speech, chunk_wav, offset_sec, dur)
                if chunk_text:
                    all_texts.append(chunk_text)
                if chunk_words:
                    all_words.extend(chunk_words)
                offset_sec += dur

            full_text = " ".join(all_texts).strip()
            sys.stdout.write(
                json.dumps(
                    {
                        "ok": True,
                        "reqId": req_id,
                        "text": full_text,
                        "words": all_words,
                        "durationSec": round(offset_sec, 3),
                    }
                )
                + "\n"
            )
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(
                json.dumps({"ok": False, "reqId": req_id, "error": str(exc)}) + "\n"
            )
            sys.stdout.flush()
        finally:
            if tmp_dir:
                shutil.rmtree(tmp_dir, ignore_errors=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
