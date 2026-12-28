"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
  Divider,
  Flex,
  Heading,
  PasswordField,
  Text,
  TextField,
  View,
} from "@aws-amplify/ui-react";
import { GraduationCap } from "lucide-react";

export function RegisterForm({
  allowSelfRegistration = true,
  brandName = "VibeLMS",
  logoFileId = null,
}: {
  allowSelfRegistration?: boolean;
  brandName?: string;
  logoFileId?: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to create account");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while registering.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View className="flex min-h-screen items-center justify-center bg-vibe-canvas px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="mb-4 flex items-center gap-2.5">
            {logoFileId ? (
              <img
                src={`/api/files/${logoFileId}`}
                alt={brandName}
                className="h-10 w-10 rounded-xl border border-vibe-border bg-white object-contain p-0.5 shadow-sm"
              />
            ) : (
              <div className="vibe-brand-bg flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm">
                <GraduationCap className="h-6 w-6" />
              </div>
            )}
            <span className="text-xl font-extrabold tracking-tight text-vibe-ink">{brandName}</span>
          </Link>
          <Heading level={3} className="font-bold">
            Create student account
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            Join your teacher&apos;s classroom with a code and track your IELTS progress.
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          {!allowSelfRegistration ? (
            <Flex direction="column" gap="1rem">
              <Alert variation="warning">
                Public student self-registration is currently disabled. Please ask your teacher or
                administrator to create your account.
              </Alert>
              <Link
                href="/login"
                className="text-center text-sm font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
              >
                ← Back to sign in
              </Link>
            </Flex>
          ) : (
            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="1rem">
                {error && <Alert variation="error">{error}</Alert>}
                <TextField
                  label="Full name"
                  required
                  placeholder="Minh Nguyen"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <TextField
                  label="Email address"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <PasswordField
                  label="Password"
                  autoComplete="new-password"
                  required
                  descriptiveText="At least 8 characters"
                  placeholder="Create a strong password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button
                  type="submit"
                  variation="primary"
                  isFullWidth
                  isLoading={loading}
                  loadingText="Creating account..."
                >
                  Create account
                </Button>
              </Flex>
            </form>
          )}
          <Divider marginBlock="1.25rem" />
          <Text textAlign="center" fontSize="0.875rem" variation="secondary">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]">
              Sign in
            </Link>
          </Text>
        </Card>
      </div>
    </View>
  );
}
