"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Flex,
  PasswordField,
  SelectField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Text,
  TextField,
} from "@aws-amplify/ui-react";
import { KeyRound, UserPlus } from "lucide-react";
import { ModalDialog } from "@/components/ui";

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export function AdminUsersClient({ initialUsers }: { initialUsers: AdminUserRow[] }) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"STUDENT" | "TEACHER" | "ADMIN">("TEACHER");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Password reset modal state
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetOk, setResetOk] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to create user");
        return;
      }
      setUsers((prev) => [{ ...data.user, createdAt: String(data.user.createdAt) }, ...prev]);
      setName("");
      setEmail("");
      setPassword("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(u: AdminUserRow) {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, isActive: !row.isActive } : row)),
      );
    }
  }

  async function changeRole(u: AdminUserRow, nextRole: string) {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: nextRole }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, role: nextRole } : row)),
      );
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setResetBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${resetTarget.id}/password`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error ?? "Unable to reset password");
        return;
      }
      setResetOk(`Password updated for ${resetTarget.email}.`);
      setResetTarget(null);
      setNewPassword("");
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card variation="outlined" padding="1.25rem">
        <form onSubmit={handleCreate}>
          <div className="grid gap-3 md:grid-cols-4">
            <TextField label="Full name" required value={name} onChange={(e) => setName(e.target.value)} />
            <TextField label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <TextField label="Temp password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value as "STUDENT" | "TEACHER" | "ADMIN")}>
              <option value="TEACHER">Teacher</option>
              <option value="STUDENT">Student</option>
              <option value="ADMIN">Admin</option>
            </SelectField>
          </div>
          {error && <Alert variation="error" marginTop="0.75rem">{error}</Alert>}
          <Flex justifyContent="flex-end" marginTop="0.75rem">
            <Button type="submit" variation="primary" size="small" isLoading={busy}>
              <UserPlus className="mr-1.5 h-4 w-4" /> Create Account
            </Button>
          </Flex>
        </form>
      </Card>

      {resetOk && (
        <Alert variation="success" isDismissible onDismiss={() => setResetOk(null)}>
          {resetOk}
        </Alert>
      )}

      <Card variation="outlined" padding="0" className="overflow-x-auto">
        <Table highlightOnHover>
          <TableHead>
            <TableRow>
              <TableCell as="th">Name</TableCell>
              <TableCell as="th">Email</TableCell>
              <TableCell as="th">Role</TableCell>
              <TableCell as="th">Status</TableCell>
              <TableCell as="th">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-semibold">{u.name}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  <select
                    className="rounded border border-vibe-border bg-vibe-canvas px-2 py-1 text-xs font-bold"
                    value={u.role}
                    onChange={(e) => changeRole(u, e.target.value)}
                  >
                    <option value="STUDENT">STUDENT</option>
                    <option value="TEACHER">TEACHER</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </TableCell>
                <TableCell>
                  <Badge size="small" variation={u.isActive ? "success" : "error"}>
                    {u.isActive ? "Active" : "Disabled"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="small"
                      variation="link"
                      onClick={() => {
                        setResetTarget(u);
                        setNewPassword("");
                        setResetError(null);
                      }}
                    >
                      <KeyRound className="mr-1 h-3.5 w-3.5" /> Reset Password
                    </Button>
                    <Button size="small" variation="link" onClick={() => toggleActive(u)}>
                      {u.isActive ? "Disable" : "Enable"}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <ModalDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset User Password"
        subtitle={
          resetTarget ? `Set a new password for ${resetTarget.name} (${resetTarget.email}).` : ""
        }
      >
        <form onSubmit={handleResetPassword}>
          <Flex direction="column" gap="1rem">
            {resetError && <Alert variation="error">{resetError}</Alert>}
            <PasswordField
              label="New password"
              required
              minLength={8}
              descriptiveText="Minimum 8 characters. Active sessions for this user will be signed out."
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Text fontSize="0.75rem" variation="tertiary">
              Share this temporary password securely with the user.
            </Text>
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button onClick={() => setResetTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variation="primary" isLoading={resetBusy}>
                Update Password
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
