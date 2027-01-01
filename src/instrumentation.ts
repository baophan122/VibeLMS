export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNodeRuntimeLifecycle } = await import("@/lib/db");
    await registerNodeRuntimeLifecycle();
  }
}
