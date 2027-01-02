"""Fast, accurate ASR-guided speaker diarization on CPU using WeSpeaker ONNX
embeddings and pure-NumPy Normalized Laplacian Spectral Clustering.

Instead of running heavy sliding-window neural segmentation (e.g. pyannote)
over raw audio and clustering noisy 0.5-1.0s fragments with a single greedy
threshold, this module leverages the exact word timestamps and punctuation
already produced by ASR:
  1. Groups words into natural sentence/pause utterances (splitting long
     unpunctuated runs > 6.5s at internal pauses).
  2. Extracts L2-normalized speaker embeddings only once per utterance using a
     warm-cached ONNX SpeakerEmbeddingExtractor (slicing directly from int16
     audio to keep transient RAM < 5 MB).
  3. Runs a 3-way 1-speaker monologue check + Normalized Laplacian Spectral
     Clustering with row-wise affinity pruning, cosine silhouette selection,
     and centroid refinement on clean anchor utterances (>= 1.2s).
  4. Matches short utterances and backchannels to speaker centroids and smooths
     the timeline with lightweight boundary-aware Viterbi decoding.
"""

from __future__ import annotations

import re
from typing import Callable, Sequence

import numpy as np

SAMPLE_RATE = 16000
TERMINAL_PUNCT_RE = re.compile(r"""[.?!]["'”’)\]]*$""")
CLAUSE_PUNCT_RE = re.compile(r"""[,;:—–]["'”’)\]]*$""")


def _split_long_word_span(words: list[dict], max_dur_sec: float = 6.5) -> list[list[dict]]:
    """Recursively split an overlong utterance (> max_dur_sec) at its cleanest
    internal pause or clause punctuation so mid-run speaker switches aren't missed."""
    if len(words) < 6:
        return [words]
    span_start = float(words[0]["start"])
    span_end = float(words[-1]["end"])
    span_dur = span_end - span_start
    if span_dur <= max_dur_sec:
        return [words]

    low_t = span_start + span_dur * 0.28
    high_t = span_start + span_dur * 0.72
    best_idx = -1
    best_score = -1.0

    for i in range(2, len(words) - 2):
        prev_end = float(words[i - 1]["end"])
        cur_start = float(words[i]["start"])
        if prev_end < low_t or prev_end > high_t:
            continue
        gap = max(0.0, cur_start - prev_end)
        prev_txt = str(words[i - 1].get("text", "")).strip()
        is_clause = bool(CLAUSE_PUNCT_RE.search(prev_txt))
        score = gap + (0.14 if is_clause else 0.0)
        if score > best_score:
            best_score = score
            best_idx = i

    if best_idx < 0:
        if span_dur <= 10.0:
            return [words]
        best_idx = len(words) // 2
    elif best_score < 0.06 and span_dur <= 10.0:
        return [words]

    left = words[:best_idx]
    right = words[best_idx:]
    if not left or not right:
        return [words]
    return _split_long_word_span(left, max_dur_sec) + _split_long_word_span(right, max_dur_sec)


def build_utterances_from_words(
    words: Sequence[dict],
    pause_split_sec: float = 0.35,
    max_utterance_sec: float = 6.5,
) -> list[dict]:
    """Partition ASR timed words into clean speaker-turn candidate utterances."""
    clean_words: list[dict] = []
    for w in words:
        if not isinstance(w, dict):
            continue
        text = str(w.get("text", "")).strip()
        if not text:
            continue
        try:
            s = max(0.0, float(w.get("start", 0.0)))
            e = max(s, float(w.get("end", s)))
        except Exception:
            continue
        clean_words.append({"text": text, "start": s, "end": e})

    if not clean_words:
        return []

    raw_groups: list[list[dict]] = []
    current: list[dict] = []

    for w in clean_words:
        if current:
            prev = current[-1]
            gap = w["start"] - prev["end"]
            prev_terminal = bool(TERMINAL_PUNCT_RE.search(prev["text"]))
            if prev_terminal or gap >= pause_split_sec:
                raw_groups.append(current)
                current = []
        current.append(w)

    if current:
        raw_groups.append(current)

    utterances: list[dict] = []
    for grp in raw_groups:
        sub_groups = _split_long_word_span(grp, max_dur_sec=max_utterance_sec)
        for sub in sub_groups:
            u_start = float(sub[0]["start"])
            u_end = max(u_start, float(sub[-1]["end"]))
            ends_sentence = bool(TERMINAL_PUNCT_RE.search(sub[-1]["text"]))
            utterances.append(
                {
                    "start": round(u_start, 3),
                    "end": round(u_end, 3),
                    "dur": round(max(0.0, u_end - u_start), 3),
                    "ends_sentence": ends_sentence,
                }
            )

    return utterances


def _l2_normalize_rows(mat: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    return mat / np.maximum(norms, 1e-12)


def _kmeans_pp_deterministic(X: np.ndarray, k: int, n_restarts: int = 10, max_iter: int = 40) -> np.ndarray:
    """Deterministic multi-start k-means++ in pure NumPy."""
    n = X.shape[0]
    if k <= 1 or n <= 1:
        return np.zeros(n, dtype=np.int32)
    if k >= n:
        return np.arange(n, dtype=np.int32)

    best_labels = np.zeros(n, dtype=np.int32)
    best_inertia = float("inf")
    rng = np.random.default_rng(42)

    for restart in range(n_restarts):
        # k-means++ seeding
        centers = np.empty((k, X.shape[1]), dtype=np.float64)
        first_idx = 0 if restart == 0 else int(rng.integers(0, n))
        centers[0] = X[first_idx]
        min_sq_dist = np.sum((X - centers[0]) ** 2, axis=1)

        for c in range(1, k):
            total = float(min_sq_dist.sum())
            if total <= 1e-12:
                next_idx = int(rng.integers(0, n))
            else:
                probs = min_sq_dist / total
                next_idx = int(rng.choice(n, p=probs))
            centers[c] = X[next_idx]
            sq_dist = np.sum((X - centers[c]) ** 2, axis=1)
            min_sq_dist = np.minimum(min_sq_dist, sq_dist)

        labels = np.zeros(n, dtype=np.int32)
        for _ in range(max_iter):
            # Pairwise squared Euclidean distances (n, k)
            dists = np.sum((X[:, None, :] - centers[None, :, :]) ** 2, axis=2)
            new_labels = np.argmin(dists, axis=1).astype(np.int32)
            if np.array_equal(new_labels, labels):
                break
            labels = new_labels
            for c in range(k):
                members = X[labels == c]
                if members.shape[0] > 0:
                    centers[c] = members.mean(axis=0)
                else:
                    # Re-seed empty cluster to farthest point from current centers
                    farthest = int(np.argmax(np.min(dists, axis=1)))
                    centers[c] = X[farthest]

        dists = np.sum((X[:, None, :] - centers[None, :, :]) ** 2, axis=2)
        inertia = float(np.sum(dists[np.arange(n), labels]))
        if inertia < best_inertia:
            best_inertia = inertia
            best_labels = labels.copy()

    return best_labels


def _cosine_silhouette(sim_matrix: np.ndarray, labels: np.ndarray) -> float:
    """Mean cosine silhouette score in [-1, 1] using precomputed similarity matrix."""
    n = sim_matrix.shape[0]
    unique = np.unique(labels)
    if unique.size < 2 or unique.size >= n:
        return -1.0

    dist_matrix = np.clip(1.0 - sim_matrix, 0.0, 2.0)
    scores = np.zeros(n, dtype=np.float64)

    for i in range(n):
        c_i = labels[i]
        same_mask = labels == c_i
        same_count = int(same_mask.sum())
        if same_count <= 1:
            scores[i] = 0.0
            continue
        a_i = float(dist_matrix[i, same_mask].sum() / (same_count - 1))
        b_i = float("inf")
        for c_other in unique:
            if c_other == c_i:
                continue
            other_mask = labels == c_other
            other_count = int(other_mask.sum())
            if other_count > 0:
                mean_d = float(dist_matrix[i, other_mask].mean())
                if mean_d < b_i:
                    b_i = mean_d
        denom = max(a_i, b_i)
        scores[i] = (b_i - a_i) / denom if denom > 1e-12 else 0.0

    return float(scores.mean())


def _compute_centroids(E: np.ndarray, labels: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Compute L2-normalized centroids and sorted unique cluster ids."""
    unique = np.unique(labels)
    centroids = np.empty((unique.size, E.shape[1]), dtype=np.float64)
    for idx, cid in enumerate(unique):
        mean_vec = E[labels == cid].mean(axis=0)
        norm = float(np.linalg.norm(mean_vec))
        centroids[idx] = mean_vec / max(norm, 1e-12)
    return centroids, unique


def _refine_with_cosine_centroids(E: np.ndarray, labels: np.ndarray, steps: int = 3) -> np.ndarray:
    """Refine spectral cluster labels by iterative cosine-centroid assignment."""
    cur = labels.copy()
    for _ in range(steps):
        centroids, _ = _compute_centroids(E, cur)
        if centroids.shape[0] < 2:
            break
        sims = E @ centroids.T
        nxt = np.argmax(sims, axis=1).astype(np.int32)
        if np.unique(nxt).size < centroids.shape[0]:
            break
        if np.array_equal(nxt, cur):
            break
        cur = nxt
    return cur


def _relabel_contiguous(labels: np.ndarray) -> np.ndarray:
    mapping: dict[int, int] = {}
    out = np.empty_like(labels)
    for i, val in enumerate(labels):
        iv = int(val)
        if iv not in mapping:
            mapping[iv] = len(mapping)
        out[i] = mapping[iv]
    return out


def cluster_speaker_embeddings(
    embeddings: np.ndarray,
    max_speakers: int = 6,
    monologue_centroid_sim: float = 0.54,
    min_silhouette: float = 0.17,
) -> tuple[np.ndarray, np.ndarray]:
    """Cluster L2-normalized anchor speaker embeddings via Normalized Laplacian
    Spectral Clustering with automatic speaker-count selection and a 3-way
    monologue guard.

    Returns (labels, centroids) where centroids has shape (K, D).
    """
    if embeddings.ndim != 2 or embeddings.shape[0] == 0:
        return np.zeros(0, dtype=np.int32), np.zeros((0, 0), dtype=np.float64)

    E = _l2_normalize_rows(np.asarray(embeddings, dtype=np.float64))
    m = E.shape[0]
    if m < 2:
        return np.zeros(m, dtype=np.int32), E.copy()

    S = np.clip(E @ E.T, -1.0, 1.0)

    # Silhouette is undefined for m == 2 (unique.size == n always returns -1.0);
    # compare the direct cosine similarity between the 2 anchors instead.
    if m == 2:
        if float(S[0, 1]) < monologue_centroid_sim:
            return np.array([0, 1], dtype=np.int32), E.copy()
        c0 = _l2_normalize_rows(E.mean(axis=0, keepdims=True))
        return np.zeros(2, dtype=np.int32), c0

    # Fast 1-speaker gate: when almost every pair of utterances has high cosine
    # similarity, the clip is unmistakably a single-speaker monologue.
    off_diag = S[~np.eye(m, dtype=bool)]
    if off_diag.size > 0:
        p10 = float(np.percentile(off_diag, 10))
        mean_sim = float(off_diag.mean())
        if p10 >= 0.48 and mean_sim >= 0.58:
            c0 = _l2_normalize_rows(E.mean(axis=0, keepdims=True))
            return np.zeros(m, dtype=np.int32), c0

    # Build p-percentile pruned cosine affinity matrix (Ng-Jordan-Weiss / NeMo style)
    A = np.maximum(S, 0.0)
    np.fill_diagonal(A, 0.0)
    keep_neighbors = max(2, min(m - 1, int(round(0.25 * m))))
    pruned = np.zeros_like(A)
    for i in range(m):
        row = A[i]
        if keep_neighbors < m - 1:
            top_idx = np.argpartition(row, -keep_neighbors)[-keep_neighbors:]
            pruned[i, top_idx] = row[top_idx]
        else:
            pruned[i] = row
    W = 0.5 * (pruned + pruned.T)
    deg = W.sum(axis=1)
    # Connect any isolated nodes gently using raw non-negative affinity
    isolated = deg <= 1e-12
    if np.any(isolated):
        W[isolated, :] = np.maximum(A[isolated, :], 1e-6)
        W[:, isolated] = np.maximum(A[:, isolated], 1e-6)
        np.fill_diagonal(W, 0.0)
        deg = W.sum(axis=1)

    d_inv_sqrt = 1.0 / np.sqrt(np.maximum(deg, 1e-12))
    L_sym = np.eye(m, dtype=np.float64) - (d_inv_sqrt[:, None] * W * d_inv_sqrt[None, :])
    L_sym = 0.5 * (L_sym + L_sym.T)

    eigvals, eigvecs = np.linalg.eigh(L_sym)
    upper_k = min(max(2, int(max_speakers)), m // 2 if m >= 4 else 2)
    if upper_k < 2:
        c0 = _l2_normalize_rows(E.mean(axis=0, keepdims=True))
        return np.zeros(m, dtype=np.int32), c0

    # Compute normalized eigengaps as a tie-breaking signal favoring natural k
    eig_gaps = np.diff(eigvals[: min(m, upper_k + 2)])
    max_gap = float(np.max(eig_gaps[1:])) if eig_gaps.size > 1 else 0.0

    best_k = 1
    best_score = -1.0
    best_labels = np.zeros(m, dtype=np.int32)
    best_centroids = _l2_normalize_rows(E.mean(axis=0, keepdims=True))

    for k in range(2, upper_k + 1):
        U = _l2_normalize_rows(eigvecs[:, :k])
        cand_labels = _kmeans_pp_deterministic(U, k, n_restarts=10)
        cand_labels = _refine_with_cosine_centroids(E, cand_labels, steps=3)
        cand_labels = _relabel_contiguous(cand_labels)

        unique_c, counts = np.unique(cand_labels, return_counts=True)
        if unique_c.size < k:
            continue
        # Reject single-utterance outlier clusters on files with >= 8 anchors
        if m >= 8 and int(counts.min()) < 2:
            continue

        centroids, _ = _compute_centroids(E, cand_labels)
        c_sim = centroids @ centroids.T
        np.fill_diagonal(c_sim, -1.0)
        max_pair_centroid_sim = float(c_sim.max())

        # Strong separation check: two centroids too close means over-splitting 1 speaker
        if max_pair_centroid_sim > monologue_centroid_sim:
            continue

        sil = _cosine_silhouette(S, cand_labels)
        if sil < min_silhouette:
            continue

        # Intra- vs inter-cluster margin guard
        same_pair = cand_labels[:, None] == cand_labels[None, :]
        diag_mask = np.eye(m, dtype=bool)
        intra_vals = S[same_pair & ~diag_mask]
        inter_vals = S[~same_pair]
        if intra_vals.size > 0 and inter_vals.size > 0:
            margin = float(intra_vals.mean() - inter_vals.mean())
            if margin < 0.14:
                continue

        # Slight eigengap bonus + tiny parsimony preference for cleaner k when tied
        gap_bonus = 0.0
        if k - 1 < eig_gaps.size and max_gap > 1e-6:
            gap_bonus = 0.05 * float(eig_gaps[k - 1] / max_gap)
        parsimony_penalty = 0.012 * (k - 2)
        composite = sil + gap_bonus - parsimony_penalty

        if composite > best_score:
            best_score = composite
            best_k = k
            best_labels = cand_labels
            best_centroids = centroids

    if best_k < 2:
        c0 = _l2_normalize_rows(E.mean(axis=0, keepdims=True))
        return np.zeros(m, dtype=np.int32), c0

    return best_labels, best_centroids


def _viterbi_smooth_utterances(
    utterances: Sequence[dict],
    utterance_embeddings: Sequence[np.ndarray | None],
    centroids: np.ndarray,
) -> list[int]:
    """Assign speaker IDs to all utterances (anchors + short backchannels) via
    boundary-aware Viterbi decoding over cosine similarity to cluster centroids."""
    n = len(utterances)
    k = centroids.shape[0]
    if n == 0 or k <= 1:
        return [0] * n

    dp = np.full((n, k), -1e9, dtype=np.float64)
    back = np.zeros((n, k), dtype=np.int32)

    def _emission(idx: int) -> np.ndarray:
        emb = utterance_embeddings[idx]
        if emb is None:
            return np.zeros(k, dtype=np.float64)
        dur = float(utterances[idx]["dur"])
        if dur >= 1.2:
            weight = 1.0
        elif dur >= 0.85:
            weight = 0.72
        else:
            weight = 0.45
        return weight * (centroids @ emb)

    dp[0] = _emission(0)

    for i in range(1, n):
        em = _emission(i)
        prev_u = utterances[i - 1]
        cur_u = utterances[i]
        gap = max(0.0, float(cur_u["start"]) - float(prev_u["end"]))
        prev_ended = bool(prev_u.get("ends_sentence", False))
        # Natural dialogue turn changes happen at sentence ends or pauses >= 0.35s;
        # penalize switches more inside continuous sub-split runs.
        if prev_ended or gap >= 0.35:
            switch_penalty = 0.04
        elif gap >= 0.15:
            switch_penalty = 0.10
        else:
            switch_penalty = 0.18

        for spk in range(k):
            stay_or_switch = dp[i - 1] - switch_penalty
            stay_or_switch[spk] += switch_penalty
            best_prev = int(np.argmax(stay_or_switch))
            dp[i, spk] = float(stay_or_switch[best_prev]) + float(em[spk])
            back[i, spk] = best_prev

    path = [0] * n
    path[n - 1] = int(np.argmax(dp[n - 1]))
    for i in range(n - 2, -1, -1):
        path[i] = int(back[i + 1, path[i + 1]])
    return path


def diarize_utterances_with_embedder(
    words: Sequence[dict],
    embed_interval: Callable[[float, float], np.ndarray | None],
    max_speakers: int = 6,
) -> list[dict]:
    """Run end-to-end ASR-guided utterance diarization given timed ASR words
    and an interval-to-embedding callback. Returns speaker turns ordered by time."""
    utterances = build_utterances_from_words(words)
    if len(utterances) < 2:
        return []

    raw_embeddings: list[np.ndarray | None] = []
    anchor_indices: list[int] = []
    relaxed_indices: list[int] = []

    for idx, u in enumerate(utterances):
        dur = float(u["dur"])
        if dur < 0.45:
            raw_embeddings.append(None)
            continue
        emb = embed_interval(float(u["start"]), float(u["end"]))
        if emb is None or emb.size == 0:
            raw_embeddings.append(None)
            continue
        norm = float(np.linalg.norm(emb))
        if not np.isfinite(norm) or norm <= 1e-12:
            raw_embeddings.append(None)
            continue
        norm_emb = (emb / norm).astype(np.float64, copy=False)
        raw_embeddings.append(norm_emb)
        if dur >= 1.2:
            anchor_indices.append(idx)
        if dur >= 0.75:
            relaxed_indices.append(idx)

    chosen_anchors = anchor_indices if len(anchor_indices) >= 4 else relaxed_indices
    if len(chosen_anchors) < 2:
        return []

    anchor_mat = np.stack([raw_embeddings[i] for i in chosen_anchors], axis=0)
    _, centroids = cluster_speaker_embeddings(anchor_mat, max_speakers=max_speakers)

    # When strict anchors (>= 1.2s) collapse to 1 speaker (e.g. an interviewer
    # whose brief 0.75-1.15s prompts sit alongside long candidate answers),
    # retry clustering on relaxed_indices before falling back to monologue.
    if (
        centroids.shape[0] < 2
        and chosen_anchors is anchor_indices
        and len(relaxed_indices) > len(anchor_indices)
    ):
        relaxed_mat = np.stack([raw_embeddings[i] for i in relaxed_indices], axis=0)
        _, centroids = cluster_speaker_embeddings(relaxed_mat, max_speakers=max_speakers)

    if centroids.shape[0] < 2:
        return []

    labels = _viterbi_smooth_utterances(utterances, raw_embeddings, centroids)

    # Collapse contiguous same-speaker utterances into clean turns
    turns: list[dict] = []
    for u, spk in zip(utterances, labels):
        s_val = float(u["start"])
        e_val = float(u["end"])
        if e_val <= s_val:
            continue
        if turns and turns[-1]["speaker"] == int(spk):
            turns[-1]["end"] = round(max(turns[-1]["end"], e_val), 3)
        else:
            turns.append(
                {
                    "start": round(s_val, 3),
                    "end": round(e_val, 3),
                    "speaker": int(spk),
                }
            )

    return turns
