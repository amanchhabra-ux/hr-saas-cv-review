"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Briefcase, Copy, Paperclip, Send, X } from "lucide-react";
import type { CandidateMessage } from "../../lib/db";
import { formatPhoneDisplay } from "../../lib/cvParser";
import {
  ClientCvProfile,
  PROFILE_ROWS,
  buildClientCvHtml,
  buildClientCvText,
  defaultClientNote,
  defaultClientSubject,
  estimateExperienceYears,
} from "../../lib/cvSummary";
import type { Candidate } from "../page";

type Props = {
  candidate: Candidate;
  userEmail: string;
  onClose: () => void;
  onSent: (changes: Partial<Candidate>, logEntry: CandidateMessage) => void;
  onToast: (msg: string) => void;
};

type SenderInfo = { from: string; fromName: string; mode: string; signature: string };

const LAST_CLIENT_KEY = "nestki_last_client_emails";

function initialProfile(c: Candidate): ClientCvProfile {
  const periods = (c.tataData?.employmentRecord || []).map((r) => r.period);
  return {
    name: c.displayName || c.tataData?.nameOfStaff || "",
    position: c.tataData?.proposedPosition || "",
    qualification: c.qualification || c.qualificationDetail || "",
    experience: c.totalExperience || estimateExperienceYears(c.rawText, periods),
    phone: c.phone ? formatPhoneDisplay(c.phone) : "",
    email: c.email || "",
    noticePeriod: c.noticePeriod || "",
    budget: c.expectedBudget || "",
  };
}

export default function SendCvToClientModal({ candidate, userEmail, onClose, onSent, onToast }: Props) {
  const [profile, setProfile] = useState<ClientCvProfile>(() => initialProfile(candidate));
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [subject, setSubject] = useState(() => defaultClientSubject(initialProfile(candidate)));
  const [subjectEdited, setSubjectEdited] = useState(false);
  const [note, setNote] = useState(() => defaultClientNote());
  const [attachCv, setAttachCv] = useState(true);
  const [sender, setSender] = useState<SenderInfo | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/send-cv")
      .then((r) => r.json())
      .then(setSender)
      .catch(() => setSender(null));
    try {
      const last = localStorage.getItem(LAST_CLIENT_KEY);
      if (last) setTo(last);
    } catch {}
  }, []);

  // Keep subject in step with the profile until the user types their own
  useEffect(() => {
    if (!subjectEdited) setSubject(defaultClientSubject(profile));
  }, [profile, subjectEdited]);

  const signature = sender?.signature || "Regards,\nRecruitment Team\nNestki Consulting Pvt. Ltd.";
  const previewHtml = useMemo(() => buildClientCvHtml(profile, note, signature), [profile, note, signature]);

  const missing = PROFILE_ROWS.filter(
    (r) => (r.key === "experience" || r.key === "noticePeriod" || r.key === "budget") && !profile[r.key],
  ).map((r) => r.label);

  function setField(key: keyof ClientCvProfile, value: string) {
    setProfile((p) => ({ ...p, [key]: value }));
  }

  function handleRecipientName(v: string) {
    setRecipientName(v);
    setNote((n) => n.replace(/^Dear [^,\n]*,/, `Dear ${v || "Sir/Madam"},`));
  }

  async function handleSend() {
    setError("");
    if (!to.trim()) {
      setError("Enter the client's email address.");
      return;
    }
    if (missing.length && !confirm(`Some fields are blank (${missing.join(", ")}). Send anyway?`)) return;
    setSending(true);
    try {
      const res = await fetch("/api/send-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: candidate.id, to, cc, subject, note, profile, attachCv, senderEmail: userEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Email could not be sent.");
      } else {
        try { localStorage.setItem(LAST_CLIENT_KEY, to); } catch {}
        onSent(
          {
            totalExperience: profile.experience,
            noticePeriod: profile.noticePeriod,
            expectedBudget: profile.budget,
            email: profile.email || candidate.email,
          },
          data.logEntry,
        );
        onToast(`CV of ${profile.name} sent from ${data.from} to ${data.to.join(", ")}${data.attached ? " with CV attached" : ""}`);
        onClose();
      }
    } catch {
      setError("Network error – email not sent.");
    }
    setSending(false);
  }

  function handleCopy() {
    navigator.clipboard.writeText(`Subject: ${subject}\n\n${buildClientCvText(profile, note, signature)}`);
    onToast("Profile summary copied to clipboard");
  }

  const notConfigured = sender && sender.mode === "not-configured";
  const placeholders: Partial<Record<keyof ClientCvProfile, string>> = {
    experience: "e.g. 8 years",
    noticePeriod: "e.g. 30 days / Immediate",
    budget: "e.g. ₹ 12 LPA (negotiable)",
    position: "e.g. Sr. Electrical Engineer",
  };

  return (
    <div className="commModalOverlay" onClick={onClose}>
      <div className="commModalCard" style={{ maxWidth: 980, width: "96vw" }} onClick={(e) => e.stopPropagation()}>
        <div className="commModalHeader">
          <div className="commModalHeaderTitle">
            <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#1e3a8a", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Briefcase size={15} />
            </div>
            <div>
              <div style={{ lineHeight: 1.2 }}>Send CV to Client</div>
              <div style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)", marginTop: 2 }}>
                From: <strong>{sender?.from || "Nestki ID (not set)"}</strong>
              </div>
            </div>
          </div>
          <button type="button" className="commModalCloseBtn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="commModalBody" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 18, maxHeight: "72vh", overflowY: "auto" }}>
          <div>
            {notConfigured && (
              <div className="commDispatchBanner" style={{ background: "#fff7ed", borderColor: "#fed7aa", color: "#9a3412" }}>
                <span>Sending from the Nestki ID is not configured on the server yet. You can still fill this in and use Copy.</span>
              </div>
            )}
            <div className="commInputGroup">
              <label>To (client email – separate several with commas)</label>
              <input className="commInput" type="text" value={to} onChange={(e) => setTo(e.target.value)} placeholder="hr@client.com" />
            </div>
            <div className="commInputGroup">
              <label>CC</label>
              <input className="commInput" type="text" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="optional" />
            </div>
            <div className="commInputGroup">
              <label>Addressed to</label>
              <input className="commInput" type="text" value={recipientName} onChange={(e) => handleRecipientName(e.target.value)} placeholder="e.g. Mr. Sharma (blank = Sir/Madam)" />
            </div>
            <div className="commInputGroup">
              <label>Subject</label>
              <input className="commInput" type="text" value={subject} onChange={(e) => { setSubject(e.target.value); setSubjectEdited(true); }} />
            </div>

            <div style={{ fontWeight: 700, fontSize: 12, letterSpacing: ".05em", color: "#1e3a8a", margin: "14px 0 6px" }}>CANDIDATE PROFILE</div>
            {PROFILE_ROWS.map((r) => (
              <div className="commInputGroup" key={r.key}>
                <label>
                  {r.label}
                  {(r.key === "experience" || r.key === "noticePeriod" || r.key === "budget") && !profile[r.key] && (
                    <span style={{ color: "#d97706", marginLeft: 6 }}>• fill in</span>
                  )}
                </label>
                <input
                  className="commInput"
                  type="text"
                  value={profile[r.key] || ""}
                  placeholder={placeholders[r.key] || ""}
                  onChange={(e) => setField(r.key, e.target.value)}
                />
              </div>
            ))}

            <div className="commInputGroup">
              <label>Cover note</label>
              <textarea className="commTextarea" rows={6} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginTop: 6 }}>
              <input type="checkbox" checked={attachCv} onChange={(e) => setAttachCv(e.target.checked)} />
              <Paperclip size={13} /> Attach original CV ({candidate.fileName})
            </label>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 6 }}>Email preview</div>
            <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 16, background: "#fff" }}>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 10 }}>
                <div><strong>Subject:</strong> {subject}</div>
                {attachCv && <div><strong>Attachment:</strong> 📎 {candidate.fileName}</div>}
              </div>
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          </div>
        </div>

        {error && (
          <div style={{ color: "#b91c1c", fontSize: 13, padding: "0 20px 8px" }}>{error}</div>
        )}
        <div className="commModalFooter">
          <button type="button" className="commModalBtn" onClick={handleCopy} title="Copy summary text">
            <Copy size={14} /> Copy
          </button>
          <button type="button" className="commModalBtn primaryEmail" disabled={sending || !!notConfigured} onClick={handleSend}>
            <Send size={14} /> {sending ? "Sending..." : "Send to Client"}
          </button>
        </div>
      </div>
    </div>
  );
}
