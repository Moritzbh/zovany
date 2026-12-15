"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Users,
  UserPlus,
  Mail,
  Loader2,
  Trash2,
  Crown,
  Clock,
  X,
} from "lucide-react";

interface Member {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt: string;
}

interface Invite {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
}

export function TeamManagement() {
  const { data: session } = useSession();
  const currentUserId = (session?.user as { id?: string })?.id;

  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  async function loadTeam() {
    try {
      const res = await fetch("/api/team");
      const data = await res.json();
      setMembers(data.members || []);
      setInvites(data.invites || []);
      setIsAdmin(data.currentUserRole === "ADMIN");
    } catch {
      toast.error("Team konnte nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTeam();
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const normalized = email.toLowerCase().trim();
    if (!normalized) return;

    setSending(true);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized }),
      });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Einladung fehlgeschlagen");
        return;
      }

      setEmail("");
      toast.success(`Einladung an ${normalized} gesendet`);
      loadTeam();
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setSending(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!confirm("Mitglied wirklich entfernen? Der Zugang wird sofort gesperrt.")) return;

    try {
      const res = await fetch(`/api/team?memberId=${memberId}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Mitglied entfernt");
        loadTeam();
      } else {
        const data = await res.json();
        toast.error(data.error || "Fehler");
      }
    } catch {
      toast.error("Netzwerkfehler");
    }
  }

  async function handleCancelInvite(inviteId: string) {
    try {
      const res = await fetch(`/api/team?inviteId=${inviteId}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Einladung zurückgezogen");
        loadTeam();
      }
    } catch {
      toast.error("Netzwerkfehler");
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Invite — only for ADMIN */}
      {isAdmin && (
      <div className="rounded-xl border border-slate-100 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
            <UserPlus className="h-4 w-4 text-indigo-600" />
          </div>
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">Mitglied einladen</h2>
            <p className="text-[12px] text-slate-500">
              Eingeladene Personen erhalten vollen Zugriff auf das Dashboard
            </p>
          </div>
        </div>
        <div className="p-6">
          <form onSubmit={handleInvite} className="flex gap-2">
            <div className="relative flex-1">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="kollegin@agentur.de"
                className="w-full rounded-lg border border-slate-200 py-2.5 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <Button
              type="submit"
              disabled={!email.trim() || sending}
              className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Einladen"}
            </Button>
          </form>
        </div>
      </div>
      )}

      {/* Members */}
      <div className="rounded-xl border border-slate-100 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
            <Users className="h-4 w-4 text-violet-600" />
          </div>
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Teammitglieder ({members.length})
            </h2>
          </div>
        </div>
        <div className="divide-y divide-slate-50">
          {members.map((member) => (
            <div key={member.id} className="flex items-center justify-between px-6 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">
                  {(member.name || member.email).charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">
                      {member.name || member.email}
                    </span>
                    {member.role === "ADMIN" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                        <Crown className="h-3 w-3" /> Admin
                      </span>
                    )}
                    {member.id === currentUserId && (
                      <span className="text-[10px] text-slate-400">(Du)</span>
                    )}
                  </div>
                  <span className="text-[12px] text-slate-500">{member.email}</span>
                </div>
              </div>
              {isAdmin && member.id !== currentUserId && member.role !== "ADMIN" && (
                <button
                  onClick={() => handleRemoveMember(member.id)}
                  className="rounded-lg p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                  title="Entfernen"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Pending Invites */}
      {isAdmin && invites.length > 0 && (
        <div className="rounded-xl border border-slate-100 bg-white">
          <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50">
              <Clock className="h-4 w-4 text-orange-600" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">
                Ausstehende Einladungen ({invites.length})
              </h2>
            </div>
          </div>
          <div className="divide-y divide-slate-50">
            {invites.map((invite) => (
              <div key={invite.id} className="flex items-center justify-between px-6 py-3">
                <div>
                  <span className="text-sm text-slate-700">{invite.email}</span>
                  <p className="text-[11px] text-slate-400">
                    Läuft ab am{" "}
                    {new Date(invite.expiresAt).toLocaleDateString("de-DE", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })}
                  </p>
                </div>
                <button
                  onClick={() => handleCancelInvite(invite.id)}
                  className="rounded-lg p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                  title="Einladung zurückziehen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
