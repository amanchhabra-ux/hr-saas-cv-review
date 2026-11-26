import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { readDb, getCandidateFile, updateCandidate } from "../../../lib/db";
import {
  ClientCvProfile,
  buildClientCvHtml,
  buildClientCvText,
} from "../../../lib/cvSummary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SendCvPayload = {
  candidateId: string;
  to: string;
  cc?: string;
  subject: string;
  note: string;
  profile: ClientCvProfile;
  attachCv?: boolean;
  senderEmail?: string; // logged-in app user, for the activity log
};

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

function splitEmails(list?: string): string[] {
  return (list || "")
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter(Boolean);
}

function fromAddress() {
  const email = process.env.CV_FROM_EMAIL || process.env.SMTP_USER || "";
  const name = process.env.CV_FROM_NAME || "Nestki Consulting";
  return { email, name, header: email ? `"${name}" <${email}>` : "" };
}

function signature(): string {
  return (
    process.env.CV_SIGNATURE ||
    `Regards,\nRecruitment Team\nNestki Consulting Pvt. Ltd.\n${process.env.CV_FROM_EMAIL || ""}`
  ).replace(/\\n/g, "\n");
}

function sendMode(): "smtp" | "resend" | "not-configured" {
  // Nestki mail is on Google Workspace, so smtp.gmail.com is the default host
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  if (process.env.RESEND_API_KEY && fromAddress().email) return "resend";
  return "not-configured";
}

export async function GET() {
  // Lets the UI show which ID the mail goes out from, and whether sending is configured.
  const from = fromAddress();
  return NextResponse.json({ from: from.email, fromName: from.name, mode: sendMode(), signature: signature() });
}

export async function POST(request: Request) {
  let body: SendCvPayload;
  try {
    body = (await request.json()) as SendCvPayload;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  const to = splitEmails(body.to);
  const cc = splitEmails(body.cc);
  const bad = [...to, ...cc].filter((e) => !EMAIL_RE.test(e));
  if (to.length === 0) {
    return NextResponse.json({ ok: false, error: "Enter at least one recipient email." }, { status: 400 });
  }
  if (bad.length) {
    return NextResponse.json({ ok: false, error: `Invalid email: ${bad.join(", ")}` }, { status: 400 });
  }

  const mode = sendMode();
  const from = fromAddress();
  if (mode === "not-configured") {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Sending from the Nestki ID is not set up yet. Add SMTP_USER (Nestki email) and SMTP_PASS (Google app password) in Vercel → Settings → Environment Variables, then redeploy.",
      },
      { status: 503 },
    );
  }

  const db = await readDb();
  const candidate = db.candidates.find((c) => c.id === body.candidateId);
  if (!candidate) {
    return NextResponse.json({ ok: false, error: "Candidate not found" }, { status: 404 });
  }

  const sig = signature();
  const html = buildClientCvHtml(body.profile, body.note || "", sig);
  const text = buildClientCvText(body.profile, body.note || "", sig);
  const subject = body.subject?.trim() || `CV Submission: ${body.profile.name} – Nestki Consulting`;

  // Attach the original CV file as uploaded (PDF / DOC / DOCX)
  const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
  if (body.attachCv !== false) {
    const file = await getCandidateFile(candidate.id);
    if (!file) {
      return NextResponse.json(
        { ok: false, error: "The original CV file could not be found in storage. Untick 'Attach CV' to send the summary only." },
        { status: 404 },
      );
    }
    const safeName = (body.profile.name || candidate.displayName || "Candidate").replace(/[^\w .-]/g, "").trim();
    const ext = (candidate.fileName.match(/\.[a-z0-9]{2,5}$/i)?.[0] || "").toLowerCase();
    attachments.push({
      filename: `CV_${safeName.replace(/\s+/g, "_")}${ext}`,
      content: file.data,
      contentType: file.mimeType || "application/octet-stream",
    });
  }

  try {
    if (mode === "smtp") {
      const port = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transporter.sendMail({
        from: from.header,
        replyTo: from.email,
        to,
        cc: cc.length ? cc : undefined,
        subject,
        text,
        html,
        attachments,
      });
    } else {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: from.header,
          reply_to: from.email,
          to,
          cc: cc.length ? cc : undefined,
          subject,
          text,
          html,
          attachments: attachments.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })),
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Resend rejected the email (${res.status}) ${detail.slice(0, 200)}`);
      }
    }
  } catch (err: any) {
    console.error("send-cv failed:", err);
    return NextResponse.json({ ok: false, error: err?.message || "Email could not be sent" }, { status: 502 });
  }

  // Save the client-facing fields + log the dispatch on the candidate
  const logEntry = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: "email" as const,
    direction: "outbound" as const,
    sender: from.email,
    recipient: [...to, ...cc].join(", "),
    subject,
    text: `CV sent to client by ${body.senderEmail || "recruiter"}${attachments.length ? " (CV attached)" : ""}\n\n${text}`,
    timestamp: new Date().toISOString(),
  };
  await updateCandidate(body.senderEmail || "", candidate.id, {
    totalExperience: body.profile.experience,
    noticePeriod: body.profile.noticePeriod,
    expectedBudget: body.profile.budget,
    phone: body.profile.phone || candidate.phone,
    email: body.profile.email || candidate.email,
    messages: [...(candidate.messages || []), logEntry],
  });

  return NextResponse.json({ ok: true, from: from.email, to, cc, attached: attachments.length > 0, logEntry });
}
