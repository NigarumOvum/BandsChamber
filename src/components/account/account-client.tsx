"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/react";
import { Check, Copy, Plus, Search, ShieldCheck, UserPlus, X } from "lucide-react";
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
  isActive: boolean;
};

type UserStatusConfirmation = {
  user: RegisteredUser;
  activate: boolean;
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
  const [userSearch, setUserSearch] = useState("");
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [statusConfirmation, setStatusConfirmation] = useState<UserStatusConfirmation | null>(null);
  const [savingStatusUserId, setSavingStatusUserId] = useState<string | null>(null);
  const [verificationFallbackUrl, setVerificationFallbackUrl] = useState<string | null>(null);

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

  const loadUsers = useCallback(async () => {
    if (!currentUser.isAdmin) return;
    setLoading(true);
    try {
      const response = await fetch("/api/account/access", { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        users?: unknown;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Failed to load registered users");
      }
      if (!Array.isArray(payload.users)) {
        throw new Error("The registered-user response was invalid");
      }
      setUsers(payload.users as RegisteredUser[]);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [currentUser.isAdmin]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) =>
      [user.name, user.email].some((value) => value?.toLowerCase().includes(query)),
    );
  }, [userSearch, users]);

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
      toast.success(t("account.userNameUpdated"));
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

  async function handleCreateUser(event: React.FormEvent) {
    event.preventDefault();
    setCreatingUser(true);
    try {
      const response = await fetch("/api/account/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName.trim() || null,
          email: newUserEmail,
          password: newUserPassword,
        }),
      });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        user?: RegisteredUser;
        verificationUrl?: string | null;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Failed to create user");
      }
      if (!payload.user) {
        throw new Error("The created-user response was invalid");
      }

      setUsers((current) => [...current, payload.user as RegisteredUser]);
      setVerificationFallbackUrl(payload.verificationUrl || null);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setIsAddUserOpen(false);
      toast.success(t("account.userCreated"));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleSetUserActive(user: RegisteredUser, isActive: boolean) {
    setSavingStatusUserId(user.id);
    try {
      const response = await fetch("/api/account/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, isActive }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Failed to update user status");
      }

      setUsers((current) => current.map((item) => (
        item.id === user.id ? { ...item, isActive } : item
      )));
      setStatusConfirmation(null);
      toast.success(t(isActive ? "account.userReactivated" : "account.userDeactivated"));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSavingStatusUserId(null);
    }
  }

  async function handleCopyVerificationLink() {
    if (!verificationFallbackUrl) return;
    try {
      await navigator.clipboard.writeText(verificationFallbackUrl);
      toast.success(t("account.userLinkCopied"));
    } catch (error) {
      toast.error((error as Error).message || "Could not copy verification link");
    }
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
          <GlassSurface className="panel rounded-[1.5rem] p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <div className="eyebrow">{t("account.userManagement")}</div>
                <p className="mt-2 text-sm text-[var(--color-sand-2)]">
                  {t("account.userManagementInfo")}
                </p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">
                <label className="relative min-w-0 flex-1 lg:min-w-64">
                  <span className="sr-only">{t("account.userSearch")}</span>
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-sand-2)]" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(event) => setUserSearch(event.target.value)}
                    placeholder={t("account.userSearch")}
                    className="field pl-10"
                  />
                </label>
                <Button
                  type="button"
                  onPress={() => setIsAddUserOpen(true)}
                  className="shrink-0 bg-gradient-to-r from-[var(--color-brass)] to-[var(--color-gold)] font-semibold text-black"
                  radius="full"
                >
                  <UserPlus className="h-4 w-4" />
                  {t("account.userAdd")}
                </Button>
              </div>
            </div>
          </GlassSurface>

          {verificationFallbackUrl ? (
            <GlassSurface className="panel flex flex-col gap-3 rounded-[1.5rem] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--color-foreground)]">
                  {t("account.userVerificationFallback")}
                </div>
                <a
                  href={verificationFallbackUrl}
                  className="mt-1 block break-all text-xs text-[var(--color-brass)] underline"
                >
                  {verificationFallbackUrl}
                </a>
              </div>
              <Button
                type="button"
                variant="bordered"
                onPress={() => void handleCopyVerificationLink()}
                className="shrink-0"
                radius="full"
              >
                <Copy className="h-4 w-4" />
                {t("account.userCopyLink")}
              </Button>
            </GlassSurface>
          ) : null}

          {loading ? (
            <GlassSurface className="glass-card-soft rounded-[1.5rem] p-5 text-[var(--color-sand-2)]">
              {t("account.loadingUsers")}
            </GlassSurface>
          ) : users.length === 0 ? (
            <GlassSurface className="glass-card-soft rounded-[1.5rem] p-5 text-[var(--color-sand-2)]">
              {t("account.noUsers")}
            </GlassSurface>
          ) : filteredUsers.length === 0 ? (
            <GlassSurface className="glass-card-soft rounded-[1.5rem] p-5 text-[var(--color-sand-2)]">
              {t("account.userNoSearchResults")}
            </GlassSurface>
          ) : (
            <div className="space-y-3">
              {filteredUsers.map((user) => {
              const isEditingName = editingNameUserId === user.id;
              const isSavingName = savingKey === `${user.id}:name`;

              return (
                <GlassSurface key={user.id} className="panel rounded-[1.5rem] p-4 sm:p-5">
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-soft)] text-sm font-bold uppercase text-[var(--color-brass)]">
                        {(user.name || user.email).charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        {isEditingName && !user.isAdmin ? (
                          <form
                            className="flex flex-wrap items-center gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              void handleSaveName(user.id);
                            }}
                          >
                            <input
                              type="text"
                              value={draftName}
                              onChange={(event) => setDraftName(event.target.value)}
                              placeholder={t("account.name")}
                              aria-label={t("account.name")}
                              className="field min-w-[200px] flex-1"
                            />
                            <Button
                              type="submit"
                              isDisabled={isSavingName}
                              isLoading={isSavingName}
                              size="sm"
                              radius="full"
                            >
                              {t("common.save")}
                            </Button>
                            <Button
                              type="button"
                              variant="light"
                              isDisabled={isSavingName}
                              onPress={() => setEditingNameUserId(null)}
                              size="sm"
                              radius="full"
                            >
                              {t("common.cancel")}
                            </Button>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-base font-semibold text-[var(--color-foreground)]">
                              {user.name || user.email}
                            </h3>
                            {!user.isAdmin ? (
                              <button
                                type="button"
                                onClick={() => startEditingName(user)}
                                className="text-xs font-semibold text-[var(--color-brass)] transition hover:text-[var(--color-foreground)]"
                              >
                                {t("account.userEditName")}
                              </button>
                            ) : null}
                          </div>
                        )}
                        <p className="mt-1 truncate text-sm text-[var(--color-sand-2)]">{user.email}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${
                            user.isActive
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-[var(--color-border)] bg-[var(--color-surface-soft)] text-[var(--color-sand-2)]"
                          }`}>
                            {user.isActive ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                            {t(user.isActive ? "account.userStatusActive" : "account.userStatusInactive")}
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-soft)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-sand-2)]">
                            {user.isAdmin ? <ShieldCheck className="h-3 w-3" /> : null}
                            {user.isAdmin ? t("account.admin") : user.emailVerifiedAt ? t("account.verified") : t("account.pending")}
                          </span>
                        </div>
                      </div>
                    </div>
                    {!user.isAdmin && user.id !== currentUser.id ? (
                      <Button
                        type="button"
                        variant={user.isActive ? "bordered" : "flat"}
                        color={user.isActive ? "danger" : "primary"}
                        isDisabled={savingStatusUserId === user.id}
                        onPress={() => setStatusConfirmation({ user, activate: !user.isActive })}
                        className="shrink-0"
                        radius="full"
                      >
                        {user.isActive ? <X className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                        {t(user.isActive ? "account.userDeactivate" : "account.userReactivate")}
                      </Button>
                    ) : null}
                  </div>
                </GlassSurface>
              );
            })}
            </div>
          )}
        </section>
      ) : null}

      <Modal
        isOpen={isAddUserOpen}
        onOpenChange={(open) => {
          if (!creatingUser) setIsAddUserOpen(open);
        }}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          <form onSubmit={(event) => void handleCreateUser(event)}>
            <ModalHeader>{t("account.userAddTitle")}</ModalHeader>
            <ModalBody className="gap-4">
              <p className="text-sm text-[var(--color-sand-2)]">{t("account.userAddHint")}</p>
              <label className="field-group">
                <span className="field-label">{t("account.name")}</span>
                <input
                  type="text"
                  value={newUserName}
                  onChange={(event) => setNewUserName(event.target.value)}
                  autoComplete="name"
                  className="field"
                />
              </label>
              <label className="field-group">
                <span className="field-label">{t("account.email")}</span>
                <input
                  type="email"
                  value={newUserEmail}
                  onChange={(event) => setNewUserEmail(event.target.value)}
                  autoComplete="email"
                  required
                  className="field"
                />
              </label>
              <label className="field-group">
                <span className="field-label">{t("account.userTemporaryPassword")}</span>
                <input
                  type="password"
                  value={newUserPassword}
                  onChange={(event) => setNewUserPassword(event.target.value)}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                  className="field"
                />
              </label>
            </ModalBody>
            <ModalFooter>
              <Button
                type="button"
                variant="light"
                onPress={() => setIsAddUserOpen(false)}
                isDisabled={creatingUser}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                isLoading={creatingUser}
                className="bg-gradient-to-r from-[var(--color-brass)] to-[var(--color-gold)] font-semibold text-black"
              >
                {t("account.userCreate")}
              </Button>
            </ModalFooter>
          </form>
        </ModalContent>
      </Modal>

      <Modal
        isOpen={statusConfirmation !== null}
        onOpenChange={(open) => {
          if (!open && !savingStatusUserId) setStatusConfirmation(null);
        }}
        placement="center"
      >
        <ModalContent>
          {(onClose) => statusConfirmation ? (
            <>
              <ModalHeader>
                {t(statusConfirmation.activate ? "account.userReactivateTitle" : "account.userDeactivateTitle")}
              </ModalHeader>
              <ModalBody>
                <p className="text-sm text-[var(--color-sand-2)]">
                  {t(statusConfirmation.activate ? "account.userReactivateConfirmation" : "account.userDeactivateConfirmation")
                    .replace("{email}", statusConfirmation.user.email)}
                </p>
              </ModalBody>
              <ModalFooter>
                <Button
                  type="button"
                  variant="light"
                  onPress={onClose}
                  isDisabled={savingStatusUserId === statusConfirmation.user.id}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  type="button"
                  color={statusConfirmation.activate ? "primary" : "danger"}
                  isLoading={savingStatusUserId === statusConfirmation.user.id}
                  onPress={() => void handleSetUserActive(statusConfirmation.user, statusConfirmation.activate)}
                >
                  {t(statusConfirmation.activate ? "account.userReactivate" : "account.userDeactivate")}
                </Button>
              </ModalFooter>
            </>
          ) : null}
        </ModalContent>
      </Modal>
    </div>
  );
}
