"use client";

import { useEffect, useState } from "react";

import { toast } from "sonner";

import { LogoutButton } from "@/components/auth/logout-button";
import { useI18n } from "@/components/language-provider";
import { GlassSurface } from "@/components/ui/glass-surface";

type RegisteredUser = {
  id: string;
  email: string;
  name: string | null;
  emailVerifiedAt: string | null;
  isAdmin: boolean;
};

type AccountClientProps = {
  currentUser: {
    id: string;
    email: string;
    name: string | null;
    emailVerifiedAt: string | null;
    isAdmin: boolean;
  };
  emailChangeToken?: string;
};

export function AccountClient({ currentUser, emailChangeToken }: AccountClientProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<"profile" | "users">("profile");
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [editingNameUserId, setEditingNameUserId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");

  // Change password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // Change email form
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  // Auto-confirm a pending email change opened from the inbox link.
  useEffect(() => {
    if (!emailChangeToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/account/email/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: emailChangeToken }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error((payload as { error?: string }).error || "Failed to confirm email change");
        }
        if (!cancelled) {
          const confirmedEmail = String((payload as { email?: string }).email ?? "");
          toast.success(t("account.emailChanged").replace("{email}", confirmedEmail));
          window.setTimeout(() => window.location.replace("/account"), 1200);
        }
      } catch (error) {
        if (!cancelled) toast.error((error as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailChangeToken]);

  useEffect(() => {
    if (!currentUser.isAdmin) {
      return;
    }

    let cancelled = false;

    async function loadUsers() {
      setLoading(true);
      try {
        const response = await fetch("/api/account/access", { cache: "no-store" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error((payload as { error?: string }).error || "Failed to load registered users");
        }

        if (!cancelled) {
          setUsers((payload as { users?: RegisteredUser[] }).users || []);
        }
      } catch (error) {
        if (!cancelled) {
          toast.error((error as Error).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadUsers();

    return () => {
      cancelled = true;
    };
  }, [currentUser.isAdmin]);

  async function handleSaveName(userId: string) {
    setSavingKey(`${userId}:name`);
    try {
      const response = await fetch("/api/account/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, name: draftName.trim() || null }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((payload as { error?: string }).error || "Failed to update user");
      }

      const nextName = draftName.trim() || null;
      setUsers((current) => current.map((user) => (
        user.id === userId ? { ...user, name: nextName } : user
      )));
      setEditingNameUserId(null);
      toast.success("User name updated");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSavingKey(null);
    }
  }

  function startEditingName(user: RegisteredUser) {
    setEditingNameUserId(user.id);
    setDraftName(user.name || "");
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (nextPassword !== confirmPassword) {
      toast.error(t("account.passwordMismatch"));
      return;
    }
    setSavingPassword(true);
    try {
      const response = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, nextPassword }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((payload as { error?: string }).error || "Failed to change password");
      }
      setCurrentPassword("");
      setNextPassword("");
      setConfirmPassword("");
      toast.success(t("account.passwordChanged"));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleChangeEmail(e: React.FormEvent) {
    e.preventDefault();
    setSavingEmail(true);
    try {
      const response = await fetch("/api/account/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: emailPassword, newEmail }),
      });
      const payload = await response.json().catch(() => ({})) as { sent?: boolean; url?: string | null; newEmail?: string };
      if (!response.ok) {
        throw new Error((payload as { error?: string }).error || "Failed to request email change");
      }
      setEmailPassword("");
      if (payload.sent) {
        toast.success(t("account.emailSent").replace("{email}", payload.newEmail || newEmail));
      } else if (payload.url) {
        toast.message(t("account.emailFallback"));
      }
      setNewEmail("");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSavingEmail(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("profile")}
          className={`glass-pill px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition ${activeTab === "profile" ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)] text-[var(--color-foreground)]" : "text-[var(--color-sand-2)] hover:-translate-y-0.5"}`}
        >
          {t("account.profile")}
        </button>
        {currentUser.isAdmin ? (
          <button
            type="button"
            onClick={() => setActiveTab("users")}
            className={`glass-pill px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition ${activeTab === "users" ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)] text-[var(--color-foreground)]" : "text-[var(--color-sand-2)] hover:-translate-y-0.5"}`}
          >
            {t("account.userManagement")}
          </button>
        ) : null}
      </div>

      {activeTab === "profile" ? (
        <section className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <GlassSurface className="panel rounded-[1.5rem] p-5">
              <div className="eyebrow">{t("account.email")}</div>
              <p className="mt-3 text-lg font-semibold text-[var(--color-foreground)]">{currentUser.email}</p>
            </GlassSurface>
            <GlassSurface className="panel rounded-[1.5rem] p-5">
              <div className="eyebrow">{t("account.name")}</div>
              <p className="mt-3 text-lg font-semibold text-[var(--color-foreground)]">{currentUser.name || "Not set"}</p>
            </GlassSurface>
            <GlassSurface className="panel rounded-[1.5rem] p-5">
              <div className="eyebrow">{t("account.verification")}</div>
              <p className="mt-3 text-lg font-semibold text-[var(--color-foreground)]">{currentUser.emailVerifiedAt ? t("account.verified") : t("account.pending")}</p>
            </GlassSurface>
            <GlassSurface className="panel rounded-[1.5rem] p-5">
              <div className="eyebrow">{t("account.role")}</div>
              <p className="mt-3 text-lg font-semibold text-[var(--color-foreground)]">{currentUser.isAdmin ? t("account.admin") : t("account.member")}</p>
            </GlassSurface>
            <GlassSurface className="panel rounded-[1.5rem] p-5 flex items-center justify-between">
              <div>
                <div className="eyebrow">{t("account.session")}</div>
                <p className="mt-3 text-sm text-[var(--color-sand-2)]">{t("account.logoutHint")}</p>
              </div>
              <LogoutButton />
            </GlassSurface>
          </div>

          <GlassSurface className="panel rounded-[1.5rem] p-5">
            <div className="eyebrow">{t("account.security")}</div>
            <p className="mt-2 text-sm text-[var(--color-sand-2)]">{t("account.securityHint")}</p>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-foreground)]">{t("account.changePassword")}</h3>
                <label className="field-group">
                  <span className="field-label">{t("account.currentPassword")}</span>
                  <input
                    type="password"
                    className="field"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">{t("account.newPassword")}</span>
                  <input
                    type="password"
                    className="field"
                    value={nextPassword}
                    onChange={(e) => setNextPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">{t("account.confirmPassword")}</span>
                  <input
                    type="password"
                    className="field"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="glass-pill px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-foreground)] transition hover:-translate-y-0.5 disabled:opacity-50"
                >
                  {t("account.updatePassword")}
                </button>
              </form>

              <form onSubmit={(e) => void handleChangeEmail(e)} className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-foreground)]">{t("account.changeEmail")}</h3>
                <label className="field-group">
                  <span className="field-label">{t("account.newEmail")}</span>
                  <input
                    type="email"
                    className="field"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={currentUser.email}
                    required
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">{t("account.yourPassword")}</span>
                  <input
                    type="password"
                    className="field"
                    value={emailPassword}
                    onChange={(e) => setEmailPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingEmail}
                  className="glass-pill px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-foreground)] transition hover:-translate-y-0.5 disabled:opacity-50"
                >
                  {t("account.sendConfirmation")}
                </button>
              </form>
            </div>
            </GlassSurface>

            <GlassSurface className="panel rounded-[1.5rem] p-5">
              <div className="eyebrow">{t("account.yourAccess")}</div>
              <p className="mt-2 text-sm text-[var(--color-sand-2)]">{t("account.publicAccessInfo")}</p>
            </GlassSurface>
        </section>
      ) : null}

      {activeTab === "users" && currentUser.isAdmin ? (
        <section className="space-y-4">
          <GlassSurface className="glass-card-soft rounded-[1.5rem] p-5 text-sm text-[var(--color-sand-2)]">
            {t("account.userManagementInfo")}
          </GlassSurface>
          {loading ? (
            <GlassSurface className="glass-card-soft rounded-[1.5rem] p-5 text-[var(--color-sand-2)]">{t("account.loadingUsers")}</GlassSurface>
          ) : users.length === 0 ? (
            <GlassSurface className="glass-card-soft rounded-[1.5rem] p-5 text-[var(--color-sand-2)]">{t("account.noUsers")}</GlassSurface>
          ) : (
            users.map((user) => {
              const isEditingName = editingNameUserId === user.id;
              const isSavingName = savingKey === `${user.id}:name`;

              return (
                <GlassSurface key={user.id} className="panel rounded-[1.5rem] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-4">
                    <div className="min-w-0 flex-1 space-y-2">
                      {isEditingName && !user.isAdmin ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={draftName}
                            onChange={(event) => setDraftName(event.target.value)}
                            placeholder="Display name"
                            className="glass-card-soft min-w-[220px] rounded-full px-4 py-2 text-sm text-[var(--color-foreground)] outline-none focus:border-[var(--color-info-border)]"
                          />
                          <button
                            type="button"
                            disabled={isSavingName}
                            onClick={() => void handleSaveName(user.id)}
                            className="glass-pill px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-foreground)] transition hover:-translate-y-0.5"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            disabled={isSavingName}
                            onClick={() => setEditingNameUserId(null)}
                            className="glass-pill px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-sand-2)] transition hover:-translate-y-0.5"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-lg font-semibold text-[var(--color-foreground)]">{user.name || user.email}</p>
                          {!user.isAdmin ? (
                            <button
                              type="button"
                              onClick={() => startEditingName(user)}
                              className="text-xs uppercase tracking-[0.18em] text-[var(--color-brass)] transition hover:text-[var(--color-foreground)]"
                            >
                              Edit name
                            </button>
                          ) : null}
                        </div>
                      )}
                      <p className="text-sm text-[var(--color-sand-2)]">{user.email}</p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <div className="text-xs uppercase tracking-[0.18em] text-[var(--color-brass)]">
                        {user.isAdmin ? "Admin" : user.emailVerifiedAt ? "Verified" : "Pending verification"}
                      </div>
                    </div>
                  </div>
                </GlassSurface>
              );
            })
          )}
        </section>
      ) : null}
    </div>
  );
}
