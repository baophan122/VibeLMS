import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __clearAudioCacheForTests,
  isAudioCached,
  prefetchAudio,
  speakWithPiper,
  stopActiveAudio,
  type AudioPlaybackState,
} from "@/lib/vocab/tts-client";

class MockAudio {
  src: string;
  playbackRate = 1;
  preservesPitch = false;
  currentTime = 0;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onpause: (() => void) | null = null;
  static instances: MockAudio[] = [];

  constructor(src: string) {
    this.src = src;
    MockAudio.instances.push(this);
  }

  play() {
    setTimeout(() => {
      this.onended?.();
    }, 0);
    return Promise.resolve();
  }

  pause() {
    this.onpause?.();
  }
}

describe("tts-client playback lifecycle", () => {
  const originalFetch = globalThis.fetch;
  const originalAudio = globalThis.Audio;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    __clearAudioCacheForTests();
    MockAudio.instances = [];
    vi.stubGlobal("Audio", MockAudio);
    let urlCounter = 0;
    URL.createObjectURL = vi.fn(() => `blob:mock-${++urlCounter}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    stopActiveAudio();
    vi.unstubAllGlobals();
    globalThis.fetch = originalFetch;
    globalThis.Audio = originalAudio;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("reports buffering -> playing -> idle on cache miss and skips buffering on cache hit", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav", "X-TTS-Speed": "normal" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const states1: AudioPlaybackState[] = [];
    const res1 = await speakWithPiper("wood", "gb", {
      rate: 1,
      onStateChange: (s) => states1.push(s),
    });

    expect(res1).toBe("piper");
    expect(states1).toEqual(["buffering", "playing", "idle"]);
    expect(isAudioCached("wood", "gb")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const states2: AudioPlaybackState[] = [];
    const res2 = await speakWithPiper("wood", "gb", {
      rate: 1,
      onStateChange: (s) => states2.push(s),
    });
    expect(res2).toBe("piper");
    expect(states2).toEqual(["playing", "idle"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reuses the clean cached audio for slow playback with pitch-preserving playbackRate", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav", "X-TTS-Speed": "normal" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await speakWithPiper("mitigate", "us", { rate: 1 });
    await speakWithPiper("mitigate", "us", { rate: 0.72 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tts?voice=us&text=mitigate",
      expect.any(Object),
    );
    expect(MockAudio.instances[0].playbackRate).toBe(1);
    expect(MockAudio.instances[1].playbackRate).toBe(0.72);
    expect(MockAudio.instances[1].preservesPitch).toBe(true);
  });

  it("cancels cleanly when stopActiveAudio is called while buffering", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const states: AudioPlaybackState[] = [];
    const promise = speakWithPiper("obsolescence", "gb", {
      rate: 1,
      onStateChange: (s) => states.push(s),
    });

    stopActiveAudio();
    resolveFetch(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav" },
      }),
    );

    const result = await promise;
    expect(result).toBe("cancelled");
    expect(states).toEqual(["buffering", "idle"]);
    expect(MockAudio.instances).toHaveLength(0);
  });

  it("normalizes newlines and tabs in cache keys so prefetchAudio and speakWithPiper share cache entries", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav", "X-TTS-Speed": "normal" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", globalThis);

    prefetchAudio(["Line one\nLine two\tthree"], "gb", 1);
    await new Promise((r) => setTimeout(r, 10));

    expect(isAudioCached("Line one\nLine two\tthree", "gb")).toBe(true);
    expect(isAudioCached("Line one Line two three", "gb")).toBe(true);

    const states: AudioPlaybackState[] = [];
    const res = await speakWithPiper("Line one\nLine two\tthree", "gb", {
      rate: 1,
      onStateChange: (s) => states.push(s),
    });
    expect(res).toBe("piper");
    expect(states).toEqual(["playing", "idle"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes LRU order on cache hit and revokes evicted Blob URLs cleanly", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav", "X-TTS-Speed": "normal" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    // Fill cache to 80 items (word-0 .. word-79)
    for (let i = 0; i < 80; i++) {
      await speakWithPiper(`word-${i}`, "gb", { rate: 1 });
    }
    // Hit word-0 to refresh its LRU recency before inserting word-80
    await speakWithPiper("word-0", "gb", { rate: 1 });
    await speakWithPiper("word-80", "gb", { rate: 1 });

    // word-0 should survive eviction; word-1 (now oldest) should be evicted and its Blob URL revoked
    expect(isAudioCached("word-0", "gb")).toBe(true);
    expect(isAudioCached("word-1", "gb")).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-2");
  });

  it("revokes replaced Blob URL when concurrent prefetch and playback cache the same key", async () => {
    const resolvers: Array<(res: Response) => void> = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", globalThis);

    // Start speakWithPiper first (not yet in blobUrlCache or prefetchInFlight), then prefetchAudio
    const playPromise = speakWithPiper("concurrent", "gb", { rate: 1 });
    prefetchAudio(["concurrent"], "gb", 1);
    await new Promise((r) => setTimeout(r, 0));

    expect(resolvers).toHaveLength(2);
    // Resolve playback fetch first -> stores blob:mock-1
    resolvers[0](
      new Response(new Uint8Array([1, 2]), {
        status: 200,
        headers: { "Content-Type": "audio/wav" },
      }),
    );
    await playPromise;
    // Resolve prefetch fetch second -> overwrites key with blob:mock-2 and must revoke blob:mock-1
    resolvers[1](
      new Response(new Uint8Array([3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav" },
      }),
    );
    await new Promise((r) => setTimeout(r, 10));

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-1");
  });

  it("preserves case in cache keys so acronyms like US and us do not collide", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/wav", "X-TTS-Speed": "normal" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await speakWithPiper("US", "us", { rate: 1 });
    expect(isAudioCached("US", "us")).toBe(true);
    expect(isAudioCached("us", "us")).toBe(false);

    await speakWithPiper("us", "us", { rate: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
