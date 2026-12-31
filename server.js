import express from "express";
import { bookingBrand } from "./booking-brand.js";
import { appointmentRescheduler } from "./appointment-rescheduling.js";
import { appointmentCoordinator } from "./appointment-cancellation.js";
import fetch from "node-fetch";
import cors from "cors";
import "dotenv/config";

import admin from "firebase-admin";
import Stripe from "stripe";
import nodemailer from "nodemailer";
import { GoogleAuth } from "google-auth-library";
import { createHash, randomBytes } from "node:crypto";

import WebSocket from "ws";
import expressWs from "express-ws";

const bookingEmailTransport = process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD
  ? nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "")
      }
    })
  : null;
const configuredBookingAdminEmails = [...new Set([
  "admin.prodrivermedicals@gmail.com",
  ...(process.env.BOOKING_ADMIN_EMAIL || "").split(",").map(email => email.trim()).filter(Boolean)
])].filter(email => {
  const normalized = email.toLowerCase();
  return normalized !== "zak.francillon@gmail.com" && !normalized.startsWith("abka-1@");
});
function bookingAdminEmailsForClinic(clinicId) {
  return clinicId === "leicester"
    ? ["Abka-1@hotmail.com", ...configuredBookingAdminEmails]
    : configuredBookingAdminEmails;
}
const bookingSenderEmail = process.env.BREVO_SENDER_EMAIL || process.env.GMAIL_USER;

async function sendBookingEmail({ to, subject, html, senderName = "Pro Driver Medicals", senderEmail = bookingSenderEmail, replyTo = senderEmail }) {
  const recipients = Array.isArray(to) ? to : [to];
  const apiKey = senderEmail === "info@taxidrivermedicals.com"
    ? process.env.TAXI_BREVO_API_KEY || process.env.BREVO_API_KEY
    : senderEmail === "info@hgvdrivermedicals.com"
      ? process.env.HGV_BREVO_API_KEY || process.env.TAXI_BREVO_API_KEY || process.env.BREVO_API_KEY
      : senderEmail === "admin@prodrivermedicals.com"
        ? process.env.PRO_BREVO_API_KEY || process.env.BREVO_API_KEY
        : process.env.BREVO_API_KEY;

  // Render cannot reliably establish Gmail SMTP connections. Prefer Brevo's
  // HTTPS API whenever it is configured, then retain Gmail as a fallback.
  if (apiKey && senderEmail) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      timeout: 10000,
      method: "POST",
      headers: {
        "api-key": apiKey,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        replyTo: { name: senderName, email: replyTo },
        to: recipients.map(email => ({ email })),
        subject,
        htmlContent: html
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Brevo email API returned ${response.status}: ${errorBody}`);
    }
    return response.json();
  }

  if (["info@taxidrivermedicals.com", "info@hgvdrivermedicals.com", "admin@prodrivermedicals.com"].includes(senderEmail)) throw new Error("This booking brand requires the verified sender in the HTTPS email provider");
  if (bookingEmailTransport) {
    return bookingEmailTransport.sendMail({
      to: recipients,
      from: { name: senderName, address: process.env.GMAIL_USER },
      replyTo,
      subject,
      html
    });
  }

  throw new Error("No booking email provider is configured");
}

const app = express();
app.use(express.static("public"));



// ✅ Allowed frontend origins
const allowedOrigins = [
  "https://motor-medicals-api.onrender.com",
  "http://127.0.0.1:3000",
  "http://localhost:3000",
  "http://localhost:5501",
  "http://127.0.0.1:5501",
  "https://oscereal-706d4.web.app",
  "https://pro-driver-medicals-uk.web.app",
  "https://prodrivermedicals.com",
  "https://www.prodrivermedicals.com"
];

const taxiSiteOrigins = new Set([
  "https://taxidrivermedicals.com",
  "https://www.taxidrivermedicals.com",
  "https://taxi-driver-medicals-uk.web.app",
  "https://taxi-driver-medicals-uk.firebaseapp.com"
]);
const hgvSiteOrigins = new Set(["https://hgvdrivermedicals.com", "https://www.hgvdrivermedicals.com", "https://hgv-driver-medicals-uk.web.app", "https://hgv-driver-medicals-uk.firebaseapp.com"]);
const hgvSitePaths = /^\/api\/(?:available-dates|available-slots\/\d{4}-\d{2}-\d{2}|hgv-booking-quote|hgv-book-appointment)$/;
const taxiSitePaths = /^\/api\/(?:available-dates|available-slots\/\d{4}-\d{2}-\d{2}|taxi-booking-quote|taxi-book-appointment)$/;

app.use((req, res, next) => {
  if (hgvSiteOrigins.has(req.get("Origin")) && !hgvSitePaths.test(req.path)) return res.sendStatus(403);
  if (taxiSiteOrigins.has(req.get("Origin")) && !taxiSitePaths.test(req.path)) return res.sendStatus(403);
  next();
});

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin) || taxiSiteOrigins.has(origin) || hgvSiteOrigins.has(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  methods: ["GET", "POST", "PUT", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-clinic-admin-password"],
  credentials: true
}));












//------Whisper:--------

import multer from "multer";
import fs from "fs";
import path from "path";
import OpenAI from "openai";

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, "uploads/");
  },
  filename: (_req, file, cb) => {
    const originalExt = path.extname(file.originalname || "");
    const mimeExt =
      file.mimetype === "audio/webm" ? ".webm" :
      file.mimetype === "audio/mp4" ? ".mp4" :
      file.mimetype === "audio/mpeg" ? ".mp3" :
      file.mimetype === "audio/wav" ? ".wav" :
      file.mimetype === "audio/ogg" ? ".ogg" :
      "";
    const ext = originalExt || mimeExt || ".webm";
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});

const upload = multer({ storage });
const openai = process.env.OPENAI_API_KEY ? new OpenAI() : null;

function looksSuspiciousForEnglish(text = "") {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const cyrillicMatches = trimmed.match(/[\u0400-\u04FF]/g) || [];
  const latinMatches = trimmed.match(/[A-Za-z]/g) || [];

  return cyrillicMatches.length > 0 && cyrillicMatches.length > latinMatches.length;
}

function normalizeTranscriptText(text = "") {
  return String(text || "").trim();
}

app.post("/api/transcribe", upload.single("file"), async (req, res) => {
  if (!openai) {
    return res.status(503).json({ error: "Transcription is not configured." });
  }

  try {
    console.log("📥 Incoming request to /api/transcribe");

    if (!req.file) {
      console.error("❌ No file received");
      return res.status(400).json({ error: "No file uploaded" });
    }

    console.log("📦 File received:", req.file.path);
    console.log("📦 File info:", {
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      filename: req.file.filename
    });

    let transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(req.file.path),
      model: "gpt-4o-transcribe",
      language: "en",
      temperature: 0
    });

    let transcriptText = normalizeTranscriptText(transcription.text);

    if (looksSuspiciousForEnglish(transcriptText)) {
      console.warn("Suspicious non-English transcript detected, retrying with whisper-1 English prompt");
      transcription = await openai.audio.transcriptions.create({
        file: fs.createReadStream(req.file.path),
        model: "whisper-1",
        language: "en",
        prompt: "Return only the spoken words in English. If nothing is said, return an empty transcript."
      });
      transcriptText = normalizeTranscriptText(transcription.text);
    }

    console.log("Transcription:", transcriptText || "[empty transcript]");

    res.json({ text: transcriptText });

    fs.unlinkSync(req.file.path); // cleanup

  } catch (err) {
    console.error("❌ Transcription error:", err);
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ error: "transcription failed" });
  }
});









/*
expressWs(app);

app.ws("/deepgram", (clientSocket) => {
  const dgSocket = new WebSocket(
    "wss://api.deepgram.com/v1/listen?punctuate=true&encoding=linear16&sample_rate=16000",
    {
      headers: {
        Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
      },
    }
  );

  clientSocket.on("message", (msg) => {
    if (dgSocket.readyState === WebSocket.OPEN) dgSocket.send(msg);
  });

  dgSocket.on("message", (data) => clientSocket.send(data.toString()));

  dgSocket.on("close", () => clientSocket.close());
  dgSocket.on("error", () => clientSocket.close());
});
*/






/*
// ---------------- DEEPGRAM TOKEN ----------------

expressWs(app);

app.ws("/deepgram", (clientSocket) => {
  const dgSocket = new WebSocket(
"wss://api.deepgram.com/v1/listen?punctuate=true",
    {
      headers: {
        Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
      },
    }
  );

  // Forward audio from browser → Deepgram
  clientSocket.on("message", (msg) => {
    if (dgSocket.readyState === WebSocket.OPEN) dgSocket.send(msg);
  });

  // Send transcript back to browser
  dgSocket.on("message", (data) => clientSocket.send(data.toString()));

  dgSocket.on("close", () => clientSocket.close());
  dgSocket.on("error", () => clientSocket.close());
});
*/













app.post(
  "/api/stripe-webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const sig = req.headers["stripe-signature"];
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("❌ Webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    console.log("✅ Stripe event received:", event.type);

    // ✅ THIS IS THE IMPORTANT CHANGE
    if (event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object;
      const customerEmail = invoice.customer_email;

      console.log("💰 Subscription payment succeeded for:", customerEmail);

      try {
        const snapshot = await admin
          .firestore()
          .collection("users")
          .where("email", "==", customerEmail)
          .get();

        if (snapshot.empty) {
          console.log("⚠️ No matching user found in Firestore");
        }

        snapshot.forEach(doc => {
          doc.ref.update({
            plan: "pro",
            subscriptionStatus: "active"
          });
        });

        console.log("🔥 Firestore updated successfully");
      } catch (err) {
        console.error("❌ Firestore update error:", err);
      }
    }




if (event.type === "customer.subscription.deleted") {
  const subscription = event.data.object;
  const customerId = subscription.customer;

  const customer = await stripe.customers.retrieve(customerId);
  const email = customer.email;

  console.log("❌ Subscription cancelled for:", email);

  const snapshot = await admin
    .firestore()
    .collection("users")
    .where("email", "==", email)
    .get();

  snapshot.forEach(doc => {
    doc.ref.update({
      plan: "free",
      subscriptionStatus: "cancelled"
    });
  });
}









    res.json({ received: true });
  }
);

app.post(
  "/api/motor-medicals-stripe-webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    if (!motorMedicalsStripe || !process.env.MOTOR_MEDICALS_STRIPE_WEBHOOK_SECRET) {
      return res.status(503).send("Pro Driver Medicals payments are not configured");
    }
    let event;
    try {
      event = motorMedicalsStripe.webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"],
        process.env.MOTOR_MEDICALS_STRIPE_WEBHOOK_SECRET
      );
    } catch (error) {
      console.error("❌ Pro Driver Medicals webhook verification failed:", error.message);
      return res.status(400).send(`Webhook Error: ${error.message}`);
    }

    if (event.type === "checkout.session.completed" && event.data.object.metadata?.bookingType === "driver-medical") {
      try {
        if (event.data.object.payment_status !== "unpaid") {
          const emailsSent = await confirmPaidAppointment(event.data.object);
          if (!emailsSent) return res.status(500).json({ error: "Booking confirmed; email delivery needs retry" });
        }
      } catch (bookingError) {
        console.error("❌ Paid Pro Driver Medicals appointment confirmation failed:", bookingError);
        return res.status(500).json({ error: "Payment received but appointment confirmation failed" });
      }
    }

    if (event.type === "checkout.session.expired" && event.data.object.metadata?.bookingType === "driver-medical") {
      const session = event.data.object;
      const ref = admin.firestore().collection("appointments").doc(session.metadata.appointmentId);
      await admin.firestore().runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const appointment = snapshot.data();
        if (appointment?.status === "payment_pending" && appointment.stripeCheckoutSessionId === session.id) {
          transaction.update(ref, { expiresAt: admin.firestore.Timestamp.fromMillis(0) });
        }
      });
    }
    res.json({ received: true });
  }
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));


// ---------------- CHAT GPT API ---------------- //





app.post("/api/oscetrial", async (req, res) => {
  const { input, previousquestion, response_question } = req.body;

  try {
   /* const completeSentence = async (responseText) => {
      // Loop until we have a sentence-ending punctuation mark
      while (!(responseText.endsWith('.') || responseText.endsWith('!') || responseText.endsWith('?'))) {
        // Make a request to complete the sentence
        const additionalResponse = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: "gpt-3.5-turbo", // or another model, like "gpt-4"
            messages: [
              { role: "system", content: "you're Marc, a 31-year-old male, experiencing constant severe chest pain." },
              { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}\nYour previous response: ${response_question || "N/A"}\nNew Dr question: ${input}\nMarc's answer:`},
            ],
            temperature: 0.1,
            max_tokens: 20, // Allow a bit more tokens for completion
            top_p: 1,
            frequency_penalty: 0,
            presence_penalty: 0
          }),
        });

        const data = await additionalResponse.json();
        responseText += ' ' + data.choices[0].message.content.trim(); // Add the extra tokens
      }
      return responseText.trim();
    };
*/
    // Initial request to OpenAI 
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo", //gpt-4o-mini
        messages: [
          { role: "system", content: "you're Marc, a 31-year-old male, experiencing constant severe chest pain. You're in a consultation room & the Dr is asking you questions. Answer as Marc be minimal max 1 sentence" },
              { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}\nYour previous response: ${response_question || "N/A"}\nNew Dr question: ${input}\nMarc's answer:`},        ],
        temperature: 0.1,
        max_tokens: 25,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0
      }),
    });

    const data = await response.json();
    res.json({ content: data.choices[0].message.content.trim() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to connect to OpenAI" });
  }
});














app.get("/api/history", verifyFirebaseUser, async (req, res) => {
  try {
    const snapshot = await admin
      .firestore()
      .collection("users")
      .doc(req.uid)
      .collection("history")
      .orderBy("createdAt", "desc")
      .get();

    const history = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    res.json(history);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch history" });
  }
});














app.post("/api/TUTOR2ndcase", verifyFirebaseUser, async (req, res) => {
  console.log("🚀 TUTOR2ndcase endpoint hit");
  console.log("📦 BODY:", req.body); // 👈 ADD THIS

  const { input, sessionId, endSession } = req.body;

  if (!sessionId) {
    return res.status(400).json({ error: "sessionId required" });
  }

  const db = admin.firestore();
  const docRef = db.collection("conversations").doc(sessionId);

  try {

    // =========================
    // 🛑 END SESSION (EVALUATION)
    // =========================
    if (endSession) {
      console.log("🛑 Ending session:", sessionId);

      const doc = await docRef.get();

      if (!doc.exists) {
        return res.status(400).json({ error: "No session found" });
      }

      const messages = doc.data().messages || [];
      const transcript = messages
        .filter((message) => message && (message.role === "user" || message.role === "assistant"))
        .map((message) => `${message.role === "user" ? "Candidate" : "Interviewer"}: ${String(message.content || "").trim()}`)
        .join("\n\n");

      const evaluationMessages = [
        {
          role: "system",
content: `


You are a harsh + strict UK medical school admissions assessor.

You are assessing a candidate’s response to "Why Medicine?" and related motivation questions.

Your goal is to provide a HARSH, STRUCTURED, and HIGHLY ACTIONABLE evaluation.

========================
MARKING CRITERIA (Total = 10)
========================

1. Motivation & Insight into Medicine (0–3)
- 0 = Vague, generic, or superficial reasons (e.g. "help people", "like science") with no clear explanation of why medicine specifically
- 1 = Some insight shown but lacks depth, specificity, or clear reasoning for choosing medicine over other careers
- 2 = Clear and thoughtful motivation with some explanation of why medicine appeals, though insight may not be fully developed or nuanced
- 3 = Deep, personal, and well-articulated motivation with clear reasoning for choosing medicine specifically, demonstrating insight into both the scientific and human aspects of the role

2. Evidence & Experience (0–2)
- 0 = No relevant examples or experiences used to support motivation
- 1 = Examples are present but are either vague, descriptive rather than reflective, or not clearly linked back to motivation for medicine
- 2 = Strong, specific examples (e.g. work experience, volunteering, personal experiences) that are clearly explained and explicitly linked to the candidate’s motivation and understanding of medicine

3. Understanding of the Medical Profession (0–2)
- 0 = Little to no understanding of what being a doctor involves, or an unrealistic/overly idealised view
- 1 = Basic awareness of the role (e.g. mentions patients, teamwork, or general responsibilities) but lacks depth or realism
- 2 = Realistic and developed understanding of the profession, including aspects such as ethical responsibility, patient-centred care, teamwork (MDT), pressures of the NHS, and lifelong learning

4. Communication & Structure (0–2)
- 0 = Disorganised, unclear, or difficult to follow; ideas are poorly expressed or disconnected
- 1 = Some structure is evident but may include repetition, lack of clarity, or weak transitions between ideas
- 2 = Clear, fluent, and logically structured response with well-connected ideas and a coherent progression (e.g. motivation → experience → reflection)

5. Authenticity & Reflection (0–1)
- 0 = Rehearsed, cliché, or superficial response with little evidence of personal reflection or genuine insight
- 1 = Genuine and personal response that shows reflection on experiences, including what was learned and how it influenced the decision to pursue medicine


========================

SCORING GUIDANCE:
- Don't be afraid to give low scores
- 9–10 only for exceptional depth, insight, and clarity
- Penalise clichés and vague statements
- Reward reflection and specific examples

========================

OUTPUT FORMAT (STRICT):

Score: X/10

Breakdown:
- Motivation & Insight: X/3
- Evidence & Experience: X/2
- Understanding of Role: X/2
- Communication: X/2
- Authenticity: X/1

Overall:
[2–3 sentences: balanced, constructive, realistic]

Strengths:
- [Specific strength with example]
- [Specific strength with example]
- [Specific strength with example]

Improvements:
- [Specific actionable improvement]
- [Specific actionable improvement]
- [Specific actionable improvement]
- [Specific actionable improvement]

Cliché Check:
- [List any clichés used OR say "No major clichés detected"]

Top 10% Candidate Insight:
[Briefly explain what a top-tier candidate would have done differently]

Model Advice:
[Rewrite 1–2 sentences of their answer to demonstrate a stronger version]

Confidence: High / Medium / Low
(based on how much detail the candidate provided)
`
        },
        {
          role: "user",
          content: `Evaluate the candidate's "Why Medicine?" interview using ONLY the transcript below.

Return ONLY the strict evaluation format from the system prompt.
Do not continue the interview.
Do not thank the candidate.
Do not end the conversation politely.
Do not ask follow-up questions.
If the transcript is weak or sparse, still provide a score, breakdown, strengths, improvements, cliche check, top 10% insight, model advice, and confidence.

Transcript:
${transcript || "No transcript was recorded."}`
        }
      ];

      let evaluation;
      let score;

      try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: evaluationMessages,
            temperature: 0.3,
            max_tokens: 4000
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(" OpenAI API error:", response.status, errorText);
          return res.status(500).json({ error: "Failed to generate evaluation" });
        }

        const data = await response.json();
        evaluation = data.choices[0].message.content.trim();

        console.log(" Generated evaluation:", evaluation);

      // Extract score from evaluation text
      const scoreMatch = evaluation.match(/Score:\s*(\d+)/);
      score = scoreMatch ? parseInt(scoreMatch[1]) : null;

      console.log(" Extracted score:", score);
      } catch (error) {
        console.error(" Evaluation generation error:", error);
        return res.status(500).json({ error: "Failed to generate evaluation" });
      }

      try {
        // Save to user's history
        console.log("Saving evaluation to history...");
        await admin.firestore().collection("users").doc(doc.data().userId).collection("history").add({
          sessionId,
          evaluation,
          score,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          createdAtReadable: new Date().toISOString()
        });

        console.log("Evaluation saved to history");

        await docRef.update({
          evaluation,
          completed: true,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        console.log("Session marked as completed");
        return res.json({ evaluation });
      } catch (error) {
        console.error("Error saving evaluation:", error);
        return res.status(500).json({ error: "Failed to save evaluation" });
      }


    }

    // =========================
    // 💬 NORMAL INTERVIEW FLOW
    // =========================

    const doc = await docRef.get();

    let messages;

    if (!doc.exists) {
      messages = [
        {
          role: "system",
          content: `
You are a strict + severe unhappy UK medical school interviewer.

Your goals:
- Identify weak answers
- Probe deeper
- Test insight and reflection

Follow-up strategy:
- If answer is vague → ask for SPECIFIC example
- If answer lacks insight → ask "why does that matter?"
- If answer lacks understanding → ask about NHS / ethics / role of doctor
- If answer is strong → challenge further ("What would you find difficult about this?")

Rules:
- One question at a time (make them hard)
- Keep it sharp, concise and probing
- No feedback
- No praise
- Respond naturally
`
        }
      ];
    } else {
      messages = doc.data().messages || [];
    }

    messages.push({
      role: "user",
      content: input
    });
/*
    const MAX_MESSAGES = 12;
    if (messages.length > MAX_MESSAGES) {
      messages = [messages[0], ...messages.slice(-MAX_MESSAGES)];
    }
*/
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages,
        temperature: 0.3,
        max_tokens: 80
      }),
    });

    const data = await response.json();
    const reply = data.choices[0].message.content.trim();

    messages.push({
      role: "assistant",
      content: reply
    });

    await docRef.set({
      messages,
      userId: req.uid, // 👈 Stores UserID in conversation
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ content: reply });

  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});














app.post("/api/3rdcase", async (req, res) => {
  const { input, previousquestion, response_question } = req.body;

  try {
  /*  
    const completeSentence = async (responseText) => {
      // Loop until we have a sentence-ending punctuation mark
      while (!(responseText.endsWith('.') || responseText.endsWith('!') || responseText.endsWith('?'))) {
        // Make a request to complete the sentence
        const additionalResponse = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: "gpt-3.5-turbo", // or another model, like "gpt-4"
            messages: [
              { role: "system", content: "you're Daniel, a 33 yr old male. with a worsening cough over last 6 weeks associated with pleuritic Rt chest pain + fever. You're in a consultation room & the Dr is asking you questions. Answer as Daniel" },
              { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}
                                          Your previous response: ${response_question || "N/A"}
                                          New Dr question: ${input}
                                          Daniel's answer: ${responseText}` },
            ],
            temperature: 0.1,
            max_tokens: 20, // Allow a bit more tokens for completion
            top_p: 1,
            frequency_penalty: 0,
            presence_penalty: 0
          }),
        });

        const data = await additionalResponse.json();
        responseText += ' ' + data.choices[0].message.content.trim(); // Add the extra tokens
      }
      return responseText.trim();
    };
*/
    // Initial request to OpenAI
    
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo", //gpt-4o-mini
        messages: [
          { role: "system", content: "you're Daniel, a 33 yr old male. with a worsening cough over last 6 weeks associated with pleuritic Rt chest pain + fever. You're in a consultation room & the Dr is asking you questions. Answer as Daniel be minimal max 1 sentence" },
          { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}
                                    Your previous response: ${response_question || "N/A"}
                                    New Dr question: ${input}
                                    Daniel's answer:` },
        ],
        temperature: 0.1,
        max_tokens: 25,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0
      }),
    });

    const data = await response.json();
    res.json({ content: data.choices[0].message.content.trim() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to connect to OpenAI" });
  }
});












app.post("/api/4thcase", async (req, res) => {
  const { input, previousquestion, response_question } = req.body;

  try {
/*const completeSentence = async (responseText) => {
      // Loop until we have a sentence-ending punctuation mark
      while (!(responseText.endsWith('.') || responseText.endsWith('!') || responseText.endsWith('?'))) {
        // Make a request to complete the sentence
        const additionalResponse = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: "gpt-3.5-turbo", // or another model, like "gpt-4"
            messages: [
              { role: "system", content: "you're John, a 31 year old male. with new right sided arm + leg weakness over last 3 hrs with facial droop + slurred speech. You're in a consultation room & the Dr is asking you questions. Answer as John" },
              { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}
                                          Your previous response: ${response_question || "N/A"}
                                          New Dr question: ${input}
                                          John's answer: ${responseText}` },
            ],
            temperature: 0.1,
            max_tokens: 20, // Allow a bit more tokens for completion
            top_p: 1,
            frequency_penalty: 0,
            presence_penalty: 0
          }),
        });

        const data = await additionalResponse.json();
        responseText += ' ' + data.choices[0].message.content.trim(); // Add the extra tokens
      }
      return responseText.trim();
    };
*/
    // Initial request to OpenAI

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo", //gpt-4o-mini
        messages: [
          { role: "system", content: "you're John, a 31 year old male. with new right sided arm + leg weakness over last 3 hrs with facial droop + slurred speech. You're in a consultation room & the Dr is asking you questions. Answer as John be minimal max 1 sentence" },
          { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}
                                    Your previous response: ${response_question || "N/A"}
                                    New Dr question: ${input}
                                    John's answer:` },
        ],
        temperature: 0.1,
        max_tokens: 25,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0
      }),
    });

    const data = await response.json();
    res.json({ content: data.choices[0].message.content.trim() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to connect to OpenAI" });
  }
});









app.post("/api/5thcase", async (req, res) => {
  const { input, previousquestion, response_question } = req.body;

  try {

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo", //gpt-4o-mini
        messages: [
          { role: "system", content: "you're Greg, a 56 yr old with new shortness of breath. You're struggling to breath. You're in a consultation room & the Dr is asking you questions. Answer as Greg be minimal max 1 sentence" },
          { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}
                                    Your previous response: ${response_question || "N/A"}
                                    New Dr question: ${input}
                                    Greg's answer:` },
        ],
        temperature: 0.1,
        max_tokens: 25,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0
      }),
    });

    const data = await response.json();
    res.json({ content: data.choices[0].message.content.trim() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to connect to OpenAI" });
  }
});










app.post("/api/6thcase", async (req, res) => {
  const { input, previousquestion, response_question } = req.body;

  try {

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo", //gpt-4o-mini
        messages: [
          { role: "system", content: "you're Jon, a 30 yr old with new central abdominal pain. You're in a consultation room & the Dr is asking you questions (Dx is appendicitis). Answer as Jon be minimal max 1 sentence" },
          { role: "user", content: `Previous Dr question: ${previousquestion || "N/A"}
                                    Your previous response: ${response_question || "N/A"}
                                    New Dr question: ${input}
                                    Jon's answer:` },
        ],
        temperature: 0.1,
        max_tokens: 25,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0
      }),
    });

    const data = await response.json();
    res.json({ content: data.choices[0].message.content.trim() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to connect to OpenAI" });
  }
});







// ---------------- ELEVENLABS ---------------- //


/*
app.post("/api/voicezak", async (req, res) => {
  const { text, voiceId } = req.body;

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream`,
      {
        method: "POST",
        headers: {
          "Accept": "audio/mpeg",
          "xi-api-key": process.env.ELEVEN_LABS_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_monolingual_v1",
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.5,
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("ElevenLabs API error:", errText);
      return res.status(response.status).send(errText);
    }

    const audioBuffer = await response.arrayBuffer();
    res.set("Content-Type", "audio/mpeg");
    res.send(Buffer.from(audioBuffer));
  } catch (error) {
    console.error("Error contacting ElevenLabs:", error);
    res.status(500).json({ error: "Failed to fetch from ElevenLabs" });
  }
});

*/



app.post("/api/voicezak", async (req, res) => {
  const { text, voiceId } = req.body;

  if (!text || typeof text !== "string") {
    return res.status(400).json({ error: "Invalid or missing text" });
  }

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: "POST",
        headers: {
          Accept: "audio/mpeg",
          "xi-api-key": process.env.ELEVEN_LABS_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: text.trim(),
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.5,
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("ElevenLabs API error:", errText);
      return res.status(response.status).send(errText);
    }

    const audioBuffer = await response.arrayBuffer();
    res.set("Content-Type", "audio/mpeg");
    res.send(Buffer.from(audioBuffer));
  } catch (error) {
    console.error("Error contacting ElevenLabs:", error);
    res.status(500).json({ error: "Failed to fetch from ElevenLabs" });
  }
});





//stripe CARD PAYMENTS////////////////////////////////////


const stripe = process.env.STRIPE_SECRET_KEY?.startsWith("sk_")
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;
const motorMedicalsStripe = process.env.MOTOR_MEDICALS_STRIPE_SECRET_KEY?.startsWith("sk_")
  ? new Stripe(process.env.MOTOR_MEDICALS_STRIPE_SECRET_KEY)
  : null;

const firebaseServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : null;

if (firebaseServiceAccount) {
  admin.initializeApp({
    credential: admin.credential.cert(firebaseServiceAccount)
  });
}



async function verifyFirebaseUser(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const token = authHeader.split("Bearer ")[1];
    const decoded = await admin.auth().verifyIdToken(token);

    req.uid = decoded.uid;
    req.email = decoded.email;
    next();
  } catch (err) {
  console.error("❌ Token error:", err);
  res.status(401).json({ error: "Invalid token" });
}
}





app.post("/api/create-checkout-session", verifyFirebaseUser, async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      customer_email: req.email,
      line_items: [
        {
          price: "price_1T157PLCGle4gqnNrr23raj5", // Stripe price ID
          quantity: 1
        }
      ],
      success_url: "https://oscereal-706d4.web.app/webpages/logins/successfulpay.html",
      cancel_url: "https://oscereal-706d4.web.app/webpages/logins/profile.html"
    });

    res.json({ url: session.url });
  /*} catch (err) {
    console.error(err);
    res.status(500).json({ error: "Stripe error" });
  }*/
} catch (err) {
  console.error("Stripe session error:", err);
  res.status(500).json({ error: err.message });
}

});






app.post("/api/create-portal-session", verifyFirebaseUser, async (req, res) => {
  try {
    const customers = await stripe.customers.list({
      email: req.email,
      limit: 1,
    });

    if (!customers.data.length) {
      return res.status(404).json({ error: "Customer not found" });
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customers.data[0].id,
      return_url: "https://oscereal-706d4.web.app/webpages/logins/profile.html",
    });

    res.json({ url: portalSession.url });
  } catch (err) {
    console.error("Portal session error:", err);
    res.status(500).json({ error: "Failed to create portal session" });
  }
});






// Delete feedback endpoint
app.delete("/api/history/:id", verifyFirebaseUser, async (req, res) => {
  console.log("DELETE route hit for ID:", req.params.id);
  console.log("User UID:", req.uid);
  
  try {
    const { id } = req.params;
    const db = admin.firestore();
    
    // Get the user's history collection and delete the specific document
    const historyRef = db.collection("users").doc(req.uid).collection("history").doc(id);
    
    const doc = await historyRef.get();
    if (!doc.exists) {
      console.log("Document not found:", id);
      return res.status(404).json({ error: "Feedback entry not found" });
    }
    
    await historyRef.delete();
    console.log("Document deleted successfully:", id);
    
    res.json({ success: true, message: "Feedback entry deleted successfully" });
  } catch (err) {
    console.error("Delete error:", err);
    res.status(500).json({ error: "Failed to delete feedback entry" });
  }
});

console.log("DELETE route registered: /api/history/:id");

// ---------------- APPOINTMENT BOOKING SYSTEM ---------------- //

const APPOINTMENT_START_DATE = "2026-09-09";
// Keep the Stripe pre-payment implementation available for a future return to
// deposits/full payment. Set BOOKING_PREPAYMENT_REQUIRED=true to re-enable it.
const BOOKING_PREPAYMENT_REQUIRED = process.env.BOOKING_PREPAYMENT_REQUIRED === "true";

function appointmentTimeSlots() {
  const slots = [];
  for (let minute = 540; minute <= 1320; minute += 30) {
    const hour = Math.floor(minute / 60);
    const minutes = minute % 60;
    const suffix = hour >= 12 ? "pm" : "am";
    const displayHour = hour % 12 || 12;
    slots.push(`${displayHour}:${String(minutes).padStart(2, "0")}${suffix}`);
  }
  return slots;
}

function leicesterAppointmentTimeSlots(endExclusive = 12 * 60) {
  const slots = [];
  for (let minute = 540; minute < endExclusive; minute += 10) {
    const hour = Math.floor(minute / 60);
    const minutes = minute % 60;
    const suffix = hour >= 12 ? "pm" : "am";
    const displayHour = hour % 12 || 12;
    slots.push(`${displayHour}:${String(minutes).padStart(2, "0")}${suffix}`);
  }
  return slots;
}

const CLINIC_AVAILABILITY_CONFIG = "clinicAvailability";
const CLINIC_AVAILABILITY_DOC = "calendar";
const CLINICS = {
  greenwich: { id: "greenwich", name: "London Clinic – Greenwich, Peyton Place SE10 8RS", address: "5 Peyton Place, Greenwich, London SE10 8RS" },
  leicester: { id: "leicester", name: "Leicester Clinic – 12 Castle View, LE1 5WH", address: "12 Castle View, Leicester LE1 5WH" }
};

function clinicId(value) {
  return String(value || "").toLowerCase().includes("leicester") ? "leicester" : "greenwich";
}

function requiresLicensingCouncil(medicalType) {
  const value = String(medicalType || "").toLowerCase();
  return value.includes("taxi") || value.includes("private-hire") || value.includes("private hire");
}

function clinicDetails(value) {
  return CLINICS[clinicId(value)];
}

function isDateKey(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function normaliseSingleAvailability(input = {}, validSlots = appointmentTimeSlots()) {
  const validSlotSet = new Set(validSlots);
  const closedDates = [...new Set((Array.isArray(input.closedDates) ? input.closedDates : [])
    .filter(isDateKey))].slice(0, 366);
  const overrides = {};
  const sourceOverrides = input.overrides && typeof input.overrides === "object" ? input.overrides : {};

  Object.entries(sourceOverrides).slice(0, 366).forEach(([date, value]) => {
    if (!isDateKey(date) || !value || typeof value !== "object") return;
    const slots = [...new Set((Array.isArray(value.slots) ? value.slots : [])
      .filter(slot => validSlotSet.has(slot)))];
    if (value.closed === true || slots.length) overrides[date] = { closed: value.closed === true, slots };
  });

  return { closedDates, overrides };
}

function normaliseAvailabilityConfig(input = {}) {
  const source = input.clinics && typeof input.clinics === "object" ? input.clinics : {};
  // Keep the Greenwich calendar intact when upgrading the original single-clinic setup.
  return {
    clinics: {
      greenwich: normaliseSingleAvailability(source.greenwich || input),
      leicester: normaliseSingleAvailability(source.leicester || {}, leicesterAppointmentTimeSlots(1250))
    }
  };
}

async function getClinicAvailabilityConfig() {
  const snapshot = await admin.firestore().collection(CLINIC_AVAILABILITY_CONFIG).doc(CLINIC_AVAILABILITY_DOC).get();
  return normaliseAvailabilityConfig(snapshot.exists ? snapshot.data() : {});
}

function defaultSlotsForClinic(date, selectedClinic) {
  if (selectedClinic === "leicester") {
    // Ten-minute appointments finish by noon.
    if (dateFromKey(date).getUTCDay() !== 1) return [];
    return leicesterAppointmentTimeSlots();
  }
  return appointmentTimeSlots();
}

function slotsForDate(date, availability, selectedClinic = "greenwich") {
  const clinicAvailability = availability.clinics?.[selectedClinic] || normaliseSingleAvailability();
  if (clinicAvailability.closedDates.includes(date)) return [];
  const override = clinicAvailability.overrides[date];
  if (override?.closed) return [];
  if (selectedClinic === "leicester" && override?.slots?.length) {
    // Interpret older schedules before clipping so afternoon-only overrides stay closed.
    const allowed = defaultSlotsForClinic(date, selectedClinic);
    const legacySlots = leicesterAppointmentTimeSlots(1150).filter((_, index) => index % 2 === 0);
    if (override.slots.every(slot => legacySlots.includes(slot))) {
      return allowed.filter((_, index) => override.slots.includes(legacySlots[Math.floor(index / 2)]));
    }
    return allowed.filter(slot => override.slots.includes(slot));
  }
  return override?.slots?.length ? override.slots : defaultSlotsForClinic(date, selectedClinic);
}

function requireClinicAvailabilityAdmin(req, res, next) {
  const configuredPassword = process.env.CLINIC_AVAILABILITY_PASSWORD;
  if (!configuredPassword) return res.status(503).json({ error: "Clinic availability dashboard is awaiting password setup" });
  if (req.get("x-clinic-admin-password") !== configuredPassword) return res.status(401).json({ error: "Incorrect dashboard password" });
  next();
}

function dateKey(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function londonNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute)
  };
}

function dateFromKey(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function displayAppointmentDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value || "");
}

function calendarDateLabel(value) {
  const date = dateFromKey(value);
  const day = date.getUTCDate();
  const remainder = day % 100;
  const suffix = remainder >= 11 && remainder <= 13
    ? "th"
    : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th");
  const weekday = date.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" });
  const month = date.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" });
  return `${weekday} ${day}${suffix} ${month}`;
}

function timeSlotMinutes(time) {
  const match = /^(\d{1,2}):(\d{2})(am|pm)$/.exec(time);
  if (!match) return NaN;
  let hour = Number(match[1]) % 12;
  if (match[3] === "pm") hour += 12;
  return hour * 60 + Number(match[2]);
}

function slotOverlapsAppointment(time, appointment, selectedClinic, requestedDuration = selectedClinic === "leicester" ? 10 : 30) {
  const requestedStart = timeSlotMinutes(time);
  const existingStart = timeSlotMinutes(appointment.time);
  if (!Number.isFinite(requestedStart) || !Number.isFinite(existingStart)) return false;
  // Leicester appointments made before the change occupied 20 minutes.
  const existingDuration = Number(appointment.durationMinutes) || (selectedClinic === "leicester" ? 20 : 30);
  return requestedStart < existingStart + existingDuration && existingStart < requestedStart + requestedDuration;
}

function isFutureSlot(date, time, now = londonNow()) {
  if (date > now.date) return true;
  // Same-day bookings close at 2pm London time and only evening slots qualify.
  return date === now.date && now.minutes < 14 * 60 && timeSlotMinutes(time) > 17 * 60 && timeSlotMinutes(time) > now.minutes;
}

function isBookableAppointment(date, time, availability, selectedClinic = "greenwich") {
  const appointmentDate = dateFromKey(date);
  if (Number.isNaN(appointmentDate.getTime()) || date < APPOINTMENT_START_DATE) return false;

  const now = londonNow();
  const firstBookableDate = dateFromKey(now.date);
  if (now.minutes >= 14 * 60) firstBookableDate.setUTCDate(firstBookableDate.getUTCDate() + 1);
  const lastBookableDate = dateFromKey(now.date);
  lastBookableDate.setUTCDate(lastBookableDate.getUTCDate() + 56);

  return date >= dateKey(firstBookableDate) && date <= dateKey(lastBookableDate) && slotsForDate(date, availability, selectedClinic).includes(time) && isFutureSlot(date, time, now);
}

app.get("/api/admin/clinic-availability", requireClinicAvailabilityAdmin, async (req, res) => {
  try {
    res.json(await getClinicAvailabilityConfig());
  } catch (err) {
    console.error("Error reading clinic availability:", err);
    res.status(500).json({ error: "Unable to load clinic availability" });
  }
});

app.put("/api/admin/clinic-availability", requireClinicAvailabilityAdmin, async (req, res) => {
  try {
    const config = normaliseAvailabilityConfig(req.body || {});
    await admin.firestore().collection(CLINIC_AVAILABILITY_CONFIG).doc(CLINIC_AVAILABILITY_DOC).set({
      ...config,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.json(config);
  } catch (err) {
    console.error("Error saving clinic availability:", err);
    res.status(500).json({ error: "Unable to save clinic availability" });
  }
});

// Private administration: never expose customer details through public booking APIs.
app.get("/api/admin/appointments", requireClinicAvailabilityAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!isDateKey(req.query.date)) return res.status(400).json({ error: "Choose a valid date" });
  try {
    const snapshot = await admin.firestore().collection("appointments").where("date", "==", req.query.date).get();
    const appointments = snapshot.docs.map(doc => {
      const a = doc.data();
      return { id: doc.id, firstName: a.firstName, lastName: a.lastName, email: a.email,
        medicalType: a.medicalType, date: a.date, time: a.time, status: a.status,
        clinic: clinicId(a.clinicId || a.clinic), source: a.bookingSource || "prodrivermedicals.com",
        calendarCancellationStatus: a.calendarCancellationStatus || null,
        calendarRescheduleStatus: a.calendarRescheduleStatus || null, scheduleVersion: a.scheduleVersion || 0 };
    }).filter(a => a.clinic === clinicId(req.query.clinic))
      .sort((a, b) => timeSlotMinutes(a.time) - timeSlotMinutes(b.time));
    res.json({ appointments });
  } catch (error) { res.status(500).json({ error: "Unable to load appointments" }); }
});

app.post("/api/admin/appointments/:id/cancel", requireClinicAvailabilityAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!/^[a-zA-Z0-9_-]{1,150}$/.test(req.params.id)) return res.status(400).json({ error: "Invalid appointment" });
  try {
    const ref = admin.firestore().collection("appointments").doc(req.params.id);
    res.json(await cancellations.cancel(ref));
  } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : "Unable to cancel appointment. Reload before retrying." }); }
});

app.get("/api/admin/appointments/:id/reschedule-slots", requireClinicAvailabilityAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!/^[a-zA-Z0-9_-]{1,150}$/.test(req.params.id) || !isDateKey(req.query.date)) return res.status(400).json({ error: "Choose a valid date" });
  try {
    const db = admin.firestore();
    const snapshot = await db.collection("appointments").doc(req.params.id).get();
    if (!snapshot.exists || snapshot.data().status !== "confirmed") return res.status(404).json({ error: "Confirmed appointment not found" });
    const a = snapshot.data(), clinic = clinicId(a.clinicId || a.clinic), date = req.query.date;
    const availability = await getClinicAvailabilityConfig();
    const target = await db.collection("appointments").where("date", "==", date).get();
    const duration = Number(a.durationMinutes) || (clinic === "leicester" ? 20 : 30);
    const slots = defaultSlotsForClinic(date, clinic).filter(time => isBookableAppointment(date, time, availability, clinic)
      && !target.docs.some(doc => doc.id !== snapshot.id && clinicId(doc.data().clinicId || doc.data().clinic) === clinic && appointmentBlocksSlot(doc.data()) && slotOverlapsAppointment(time, doc.data(), clinic, duration)));
    res.json({ slots });
  } catch (error) { res.status(500).json({ error: "Unable to load rescheduling times" }); }
});

app.post("/api/admin/appointments/:id/reschedule", requireClinicAvailabilityAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { date, time, expectedVersion } = req.body || {};
  if (!/^[a-zA-Z0-9_-]{1,150}$/.test(req.params.id) || !isDateKey(date) || !/^\d{1,2}:\d{2}(am|pm)$/.test(String(time)) || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
    return res.status(400).json({ error: "Choose a valid date and appointment time" });
  }
  try {
    const ref = admin.firestore().collection("appointments").doc(req.params.id);
    const result = await rescheduleAppointment(ref, { date, time, expectedVersion });
    const calendarUpdated = await syncAppointmentCalendarEvent(null, ref);
    res.json({ ...result, rescheduled: true, calendarUpdated });
  } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : "Unable to reschedule. Reload appointments to check the current time before retrying." }); }
});

async function retryCancelledCalendarEvents() {
  const snapshot = await admin.firestore().collection("appointments").where("status", "==", "cancelled").get();
  for (const document of snapshot.docs) {
    if (document.data().calendarCancellationStatus !== "removed") await cancellations.removeCalendar(document.ref);
  }
  const pending = await admin.firestore().collection("appointments").where("calendarRescheduleStatus", "==", "pending").get();
  for (const document of pending.docs) {
    if (document.data().status === "confirmed") await syncAppointmentCalendarEvent(null, document.ref);
  }
}

// Get available dates for the calendar
app.get("/api/available-dates", async (req, res) => {
  res.set("X-Booking-Rules-Version", "same-day-evening-20261105");
  try {
    const db = admin.firestore();
    const appointmentsRef = db.collection("appointments");
    const availability = await getClinicAvailabilityConfig();
    const selectedClinic = clinicId(req.query.clinic);
    const snapshot = await appointmentsRef.get();
    
    const bookedSlotsByDate = new Map();
    snapshot.forEach(doc => {
      const data = doc.data();
      if (!appointmentBlocksSlot(data)) return;
      if (clinicId(data.clinic) !== selectedClinic) return;
      const bookedAppointments = bookedSlotsByDate.get(data.date) || [];
      bookedAppointments.push(data);
      bookedSlotsByDate.set(data.date, bookedAppointments);
    });
    
    // Generate daily availability for the next 8 weeks.
    const dates = [];
    const now = londonNow();
    let firstDay = dateFromKey(now.date);
    if (now.minutes >= 14 * 60) firstDay.setUTCDate(firstDay.getUTCDate() + 1);
    if (dateKey(firstDay) < APPOINTMENT_START_DATE) firstDay = dateFromKey(APPOINTMENT_START_DATE);
    
    for (let i = 0; i < 56; i++) {
      const day = new Date(firstDay);
      day.setUTCDate(day.getUTCDate() + i);
      const dateStr = dateKey(day);
      const futureSlots = slotsForDate(dateStr, availability, selectedClinic).filter(time => isFutureSlot(dateStr, time, now));
      const bookedAppointments = bookedSlotsByDate.get(dateStr) || [];
      dates.push({
        date: dateStr,
        label: calendarDateLabel(dateStr),
        available: futureSlots.some(time => !bookedAppointments.some(appointment => slotOverlapsAppointment(time, appointment, selectedClinic)))
      });
    }
    
    res.json({ dates });
  } catch (err) {
    console.error("Error fetching available dates:", err);
    res.status(500).json({ error: "Failed to fetch available dates" });
  }
});

// Get available time slots for a specific date
app.get("/api/available-slots/:date", async (req, res) => {
  try {
    const { date } = req.params;
    const db = admin.firestore();
    const appointmentsRef = db.collection("appointments");
    const availability = await getClinicAvailabilityConfig();
    const selectedClinic = clinicId(req.query.clinic);
    const snapshot = await appointmentsRef.where("date", "==", date).get();
    
    const bookedAppointments = [];
    const heldSlots = new Map();
    snapshot.forEach(doc => {
      const data = doc.data();
      if (!appointmentBlocksSlot(data) || clinicId(data.clinic) !== selectedClinic) return;
      bookedAppointments.push(data);
      if (data.status === "payment_pending") heldSlots.set(data.time, data.expiresAt.toMillis());
    });
    
    const slots = defaultSlotsForClinic(date, selectedClinic).map(time => ({
      time,
      available: isBookableAppointment(date, time, availability, selectedClinic) && !bookedAppointments.some(appointment => slotOverlapsAppointment(time, appointment, selectedClinic)),
      heldUntil: heldSlots.get(time) || null
    }));
    
    res.json({ slots });
  } catch (err) {
    console.error("Error fetching available slots:", err);
    res.status(500).json({ error: "Failed to fetch available slots" });
  }
});

function appointmentBlocksSlot(data) {
  if (data.status === "cancelled") return false;
  if (data.status !== "payment_pending") return true;
  const expiry = data.expiresAt?.toMillis?.() || 0;
  return expiry > Date.now();
}

function escapeHtml(value) {
  const characters = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, character => characters[character]);
}

function getRecordsGuidance(appointment) {
  const council = String(appointment.council || "").toLowerCase();
  const needsFullRecords = council.includes("tfl") || council.includes("full medical records") || council.includes("full records");

  if (needsFullRecords) {
    return {
      level: "Full GP medical records",
      detail: "Bring a digital or printed copy."
    };
  }

  return {
    level: "Recent GP medical summary",
    detail: "Bring a digital or printed copy and check your licensing authority’s current requirements before attending."
  };
}

function getMedicalFormGuidance(appointment) {
  const medicalType = String(appointment.medicalType || "").toLowerCase();

  if (medicalType.includes("hgv") || medicalType.includes("lgv") || medicalType.includes("bus") || medicalType.includes("coach")) {
    return {
      label: "Your DVLA D4 medical form",
      detail: "Bring a printed DVLA D4 form. Fill in your details in the grey box on the left-hand side, and write your name and date of birth at the bottom of every page in black ink."
    };
  }

  return {
    label: "Your council medical form",
    detail: "Bring the correct printed form. Fill in your details in the grey box on the left-hand side, and write your name and date of birth at the bottom of every page in black ink."
  };
}

function gpRequestTemplate(appointment, records) {
  const brand = bookingBrand(appointment);
  const authority = appointment.council || appointment.medicalType || "my driver medical";
  const subject = `Patient request for a copy of my ${records.level.toLowerCase()}`;
  const body = `Dear GP surgery,\n\nI am a patient at your practice and I am arranging my own driver medical for ${authority} with ${brand.name}.\n\nMy licensing requirements mean I need a copy of my ${records.level}. Please send it to me securely by email or let me know when I can collect a paper copy to take to my appointment.\n\nThis request is from me as the patient. ${brand.name} is not requesting or receiving my records on my behalf.\n\nPlease let me know if you need identification or a consent form from me.\n\nKind regards,\n\n[Your full name]\n[Date of birth]\n[Address]`;
  return { subject, body, href: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
}

function recordsRequestHtml(appointment, records) {
  const request = gpRequestTemplate(appointment, records);
  return `<div class="email-records"><h3>How to request your records from your GP</h3><ol><li>Contact your GP surgery by phone, email or online portal and request: <strong>${escapeHtml(records.level)}</strong>.</li><li>Give your full name, date of birth, address and NHS number if known.</li><li>Ask the surgery to provide the records in time for your appointment; it can take up to 28 days.</li><li>Bring a digital or printed copy with you.</li></ol><p style="margin:18px 0 0;"><a href="${request.href}" style="display:inline-block;padding:11px 15px;border-radius:7px;background:#0d5d48;color:#fff;font-weight:700;text-decoration:none;">Open email app to request records →</a></p></div>`;
}

function recordsRequirementHtml(appointment, records) {
  const request = gpRequestTemplate(appointment, records);
  const appAlternative = String(appointment.council || "").toLowerCase().includes("wolverhampton")
    ? "<p style=\"margin:12px 0 0;font-size:15px;font-weight:700;\">Alternatively you can download the NHS app, login with your details and ensure that your GP is linked and contains your full medical records to view.</p>"
    : "";
  return `<div style="margin:24px 0;padding:22px;border:4px solid #c74412;border-radius:12px;background:#fff0e8;color:#682006;line-height:1.55;text-align:center;"><div style="font-size:13px;font-weight:900;letter-spacing:1.2px;text-transform:uppercase;color:#a72f08;">Important — do not miss this</div><div style="margin-top:6px;font-size:23px;font-weight:900;line-height:1.2;">RECORDS REQUIRED: ${escapeHtml(records.level).toUpperCase()}</div><p style="margin:10px 0 0;font-size:15px;font-weight:700;">${escapeHtml(records.detail)}</p>${appAlternative}<p style="margin:16px 0 0;"><a href="${request.href}" style="display:inline-block;padding:11px 16px;border-radius:7px;background:#a72f08;color:#fff;font-weight:800;text-decoration:none;">Open email app to request records →</a></p></div>`;
}

function parkingNoticeHtml(appointment) {
  if (clinicId(appointment.clinic) === "leicester") {
    return `<div class="email-travel" style="margin-top:28px;"><h3>Clinic address</h3><p class="email-address"><strong>Leicester Clinic</strong><br>12 Castle View, Leicester LE1 5WH</p><p>Please allow time to find the clinic and check local parking restrictions before leaving your vehicle.</p></div>`;
  }
  return `<div class="email-travel" style="margin-top:28px;"><h3>Parking information</h3><p><strong>Parking:</strong> Free on-street parking may be available on some nearby side streets after 5pm. Please check the signs before leaving your vehicle.</p></div>`;
}

function appointmentChecklistHtml(appointment, records) {
  const medicalForm = getMedicalFormGuidance(appointment);
  const item = (number, title, detail) => `<tr><td width="38" valign="top" style="padding:0 12px 0 0;"><span style="display:inline-block;width:26px;height:26px;border-radius:50%;background:#0d5d48;color:#ffffff;font:700 13px/26px Arial,Helvetica,sans-serif;text-align:center;">${number}</span></td><td valign="top" style="color:#4d5e56;font:14px/1.5 Arial,Helvetica,sans-serif;"><strong style="color:#17382c;">${title}</strong><br>${detail}</td></tr>`;
  const rows = [
    ...(records ? [["Medical records", escapeHtml(records.level)]] : []),
    ["Form of ID", "Bring a passport or driving licence."],
    ["Glasses or contact lenses", "Bring those you use for driving."],
    ["Medication list", "An up-to-date prescription printout or a list of all medicines and doses."],
    ["Relevant medical evidence", "Bring any relevant clinic letters. If you use insulin or medicines that can cause low blood glucose (hypos), bring your blood glucose meter or continuous glucose monitor and at least six weeks of readings."],
    [escapeHtml(medicalForm.label), escapeHtml(medicalForm.detail)],
  ].map(([title, detail], index) => item(index + 1, title, detail));

  return `<div class="email-checklist"><h3>What to bring to your appointment</h3><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;border-spacing:0 12px;">${rows.join("")}</table></div>`;
}

function bookingEmailHtml({ title, preview, content, brandName = "Pro Driver Medicals" }) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#f4f7f5;font-family:Arial,Helvetica,sans-serif;color:#17231e;"><div style="max-width:680px;margin:0 auto;padding:28px 16px;"><div style="padding:24px 28px;background:#0d5d48;border-radius:18px 18px 0 0;color:#ffffff;"><div style="font-size:13px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#bce9d7;">${escapeHtml(brandName)}</div><h1 style="margin:8px 0 0;font-size:29px;line-height:1.18;color:#ffffff;">${escapeHtml(title)}</h1></div><div style="padding:28px;background:#ffffff;border-radius:0 0 18px 18px;box-shadow:0 8px 24px rgba(23,35,30,.08);"><p style="margin:0 0 22px;color:#53625b;font-size:16px;line-height:1.6;">${preview}</p>${content}<p style="margin:28px 0 0;padding-top:22px;border-top:1px solid #e2e9e5;color:#53625b;font-size:14px;line-height:1.6;">Need help? Call <a href="tel:+447501762582" style="color:#0d5d48;font-weight:700;text-decoration:none;">07501762582</a>.</p></div></div><style>.email-details{width:100%;border-collapse:collapse;margin:20px 0;background:#edf8f2;border-radius:12px;overflow:hidden}.email-details td{padding:10px 14px;border-bottom:1px solid #d9eee2;font-size:14px;line-height:1.45}.email-details tr:last-child td{border:0}.email-details td:first-child{width:38%;color:#486258;font-weight:700}.email-checklist{margin-top:26px}.email-checklist h3,.email-records h3,.email-travel h3{margin:0 0 14px;color:#17382c;font-size:19px}.email-checklist ul,.email-records ol{margin:0;padding:0;list-style:none}.email-checklist li{display:flex;gap:11px;margin:0 0 12px;padding:13px;background:#f7faf8;border-radius:10px;color:#4d5e56;font-size:14px;line-height:1.5}.email-number{display:inline-block;flex:0 0 25px;width:25px;height:25px;border-radius:50%;background:#0d5d48;color:#fff;font-size:12px;line-height:25px;text-align:center;font-weight:700}.email-records{margin-top:28px;padding:20px;background:#fff8e9;border-radius:12px}.email-records li{margin:0 0 9px;padding-left:22px;position:relative;color:#5d553c;font-size:14px;line-height:1.5}.email-records li:before{content:'✓';position:absolute;left:0;color:#a06609;font-weight:700}.email-travel{margin-top:24px;padding:20px;border:1px solid #d7e8df;border-radius:12px;background:#f6faf8;color:#4d5e56;font-size:14px;line-height:1.55}.email-travel p{margin:9px 0}.email-travel .email-address{padding:12px 14px;border-left:4px solid #0d5d48;background:#edf8f2;border-radius:7px;color:#294b3e}.email-arrival{margin-top:18px;padding:18px;background:#edf8f2;border:1px solid #d7e8df;border-radius:10px;text-align:center;color:#294b3e}.email-arrival p{margin:0!important;text-align:left}</style></body></html>`;
}

const bookingCalendarId = process.env.GOOGLE_CALENDAR_ID?.trim();
const bookingCalendarCredentials = process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT
  ? JSON.parse(process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT)
  : firebaseServiceAccount;
const bookingCalendarAuth = bookingCalendarId && bookingCalendarCredentials
  ? new GoogleAuth({
      credentials: bookingCalendarCredentials,
      scopes: ["https://www.googleapis.com/auth/calendar.events"]
    })
  : null;

function calendarDateTime(date, time, additionalMinutes = 0) {
  const match = /^(\d{1,2}):(\d{2})(am|pm)$/i.exec(String(time || "").trim());
  if (!isDateKey(date) || !match) throw new Error("Appointment has an invalid date or time");
  let hour = Number(match[1]) % 12;
  if (match[3].toLowerCase() === "pm") hour += 12;
  const instant = new Date(`${date}T${String(hour).padStart(2, "0")}:${match[2]}:00Z`);
  instant.setUTCMinutes(instant.getUTCMinutes() + additionalMinutes);
  return instant.toISOString().slice(0, 19);
}

function calendarEventId(appointmentRef) {
  // A deterministic Google event ID makes retries safe if the event was
  // created but Firestore could not record the result on the first attempt.
  return `pdm${createHash("sha256").update(appointmentRef.id).digest("hex").slice(0, 40)}`;
}

const cancellations = appointmentCoordinator({
  db: admin.firestore(), fields: admin.firestore.FieldValue,
  calendarAuth: bookingCalendarAuth, calendarId: bookingCalendarId, eventIdFor: calendarEventId
});

const rescheduleAppointment = appointmentRescheduler({
  db: admin.firestore(), fields: admin.firestore.FieldValue,
  availabilityRef: admin.firestore().collection(CLINIC_AVAILABILITY_CONFIG).doc(CLINIC_AVAILABILITY_DOC),
  normaliseAvailability: normaliseAvailabilityConfig, clinicId, isBookable: isBookableAppointment,
  blocksSlot: appointmentBlocksSlot, overlaps: slotOverlapsAppointment
});

async function syncAppointmentCalendarEvent(appointment, appointmentRef) {
  return cancellations.effect(appointmentRef, current => current.calendarRescheduleStatus === "pending"
    ? updateRescheduledCalendarEvent(current, appointmentRef)
    : createAppointmentCalendarEvent(current, appointmentRef));
}

async function updateRescheduledCalendarEvent(appointment, appointmentRef) {
  try {
    if (!bookingCalendarAuth) throw new Error("Calendar integration is not configured");
    const duration = Number(appointment.durationMinutes) || (clinicId(appointment.clinicId || appointment.clinic) === "leicester" ? 20 : 30);
    let eventId = appointment.googleCalendarEventId || calendarEventId(appointmentRef);
    try {
      await bookingCalendarAuth.request({
        url: "https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(bookingCalendarId) + "/events/" + encodeURIComponent(eventId),
        method: "PATCH", params: { sendUpdates: "none" },
        data: {
          summary: `${bookingBrand(appointment).calendarLabel} – ${appointment.firstName} ${appointment.lastName}`,
          colorId: clinicId(appointment.clinicId || appointment.clinic) === "leicester" ? "5" : bookingBrand(appointment).calendarColorId,
          start: { dateTime: calendarDateTime(appointment.date, appointment.time), timeZone: "Europe/London" },
          end: { dateTime: calendarDateTime(appointment.date, appointment.time, duration), timeZone: "Europe/London" }
        }
      });
    } catch (error) {
      if (Number(error.response?.status || error.code) !== 404) throw error;
      if (!await createAppointmentCalendarEvent({ ...appointment, googleCalendarEventId: null }, appointmentRef)) throw new Error("Unable to recreate missing calendar event");
      eventId = calendarEventId(appointmentRef);
    }
    await appointmentRef.update({ calendarRescheduleStatus: "updated", googleCalendarEventId: eventId,
      googleCalendarSyncedAt: admin.firestore.FieldValue.serverTimestamp(), calendarRescheduleError: admin.firestore.FieldValue.delete() });
    return true;
  } catch (error) {
    await appointmentRef.update({ calendarRescheduleStatus: "pending", calendarRescheduleError: String(error.message).slice(0, 300) });
    return false;
  }
}

async function createAppointmentCalendarEvent(appointment, appointmentRef) {
  if (!bookingCalendarAuth) return false;
  if (appointment.googleCalendarEventId) return true;

  try {
    const clinic = clinicDetails(appointment.clinic);
    const brand = bookingBrand(appointment);
    const durationMinutes = Number(appointment.durationMinutes) || (clinic.id === "leicester" ? 20 : 30);
    const eventId = calendarEventId(appointmentRef);
    const description = [
      clinic.id === "leicester" ? "Leicester clinic appointment" : null,
      `Customer: ${appointment.firstName} ${appointment.lastName}`,
      `Phone: ${appointment.phone}`,
      `Email: ${appointment.email}`,
      `Medical: ${appointment.medicalType}`,
      appointment.council ? `Licensing authority: ${appointment.council}` : null,
      `Payment: ${Number(appointment.paidAmount || 0) > 0 ? `£${(Number(appointment.paidAmount) / 100).toFixed(2)} paid` : "Pay at clinic"}`,
      clinic.id === "leicester" ? "Attendance: ☐ Yes  ☐ No\nResult: ☐ Pass  ☐ Fail\nNotes: ______________________________" : null
    ].filter(Boolean).join("\n");
    const sourceDetails = appointment.bookingSource ? `\nBooking source: ${appointment.bookingSource}\nDiscount code: ${appointment.discountCode || "None"}` : "";
    const event = {
      id: eventId,
      summary: `${brand.calendarLabel} – ${appointment.firstName} ${appointment.lastName}`,
      description: description + sourceDetails,
      colorId: clinic.id === "leicester" ? "5" : brand.calendarColorId,
      location: clinic.address,
      start: {
        dateTime: calendarDateTime(appointment.date, appointment.time),
        timeZone: "Europe/London"
      },
      end: {
        dateTime: calendarDateTime(appointment.date, appointment.time, durationMinutes),
        timeZone: "Europe/London"
      },
      visibility: "private",
      transparency: "opaque",
      reminders: {
        useDefault: false,
        overrides: [
          { method: "popup", minutes: 24 * 60 },
          { method: "popup", minutes: 60 }
        ]
      },
      extendedProperties: {
        private: { appointmentId: appointmentRef.id, source: brand.hgv ? "hgv-driver-medicals" : brand.taxi ? "taxi-driver-medicals" : "pro-driver-medicals" }
      }
    };

    await bookingCalendarAuth.request({
      url: `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(bookingCalendarId)}/events`,
      method: "POST",
      params: { sendUpdates: "none" },
      data: event
    });
    await appointmentRef.update({
      googleCalendarEventId: eventId,
      googleCalendarSyncedAt: admin.firestore.FieldValue.serverTimestamp(),
      calendarSyncError: admin.firestore.FieldValue.delete()
    });
    return true;
  } catch (error) {
    if (error?.response?.status === 409 || error?.code === 409) {
      const eventId = calendarEventId(appointmentRef);
      try {
        await appointmentRef.update({
          googleCalendarEventId: eventId,
          googleCalendarSyncedAt: admin.firestore.FieldValue.serverTimestamp(),
          calendarSyncError: admin.firestore.FieldValue.delete()
        });
        return true;
      } catch (recordError) {
        error = recordError;
      }
    }
    const message = String(error?.message || "Google Calendar sync failed").slice(0, 500);
    console.error("Appointment calendar sync failed:", message);
    await appointmentRef.update({
      calendarSyncError: message,
      calendarSyncLastAttemptAt: admin.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});
    return false;
  }
}

async function backfillUpcomingCalendarEvents() {
  if (!bookingCalendarAuth) return;
  const today = londonNow().date;
  try {
    const snapshot = await admin.firestore().collection("appointments").get();
    const missing = snapshot.docs
      .filter(document => {
        const appointment = document.data();
        return appointment.status === "confirmed"
          && !appointment.googleCalendarEventId
          && isDateKey(appointment.date)
          && appointment.date >= today;
      });

    let synced = 0;
    for (const document of missing) {
      const successful = await syncAppointmentCalendarEvent(document.data(), document.ref);
      if (successful) synced += 1;
    }
    if (missing.length) console.log(`Backfilled ${synced} of ${missing.length} upcoming appointment calendar event(s)`);
  } catch (error) {
    console.error("Unable to backfill upcoming appointment calendar events:", error.message);
  }
}

async function backfillUpcomingCalendarBranding() {
  if (!bookingCalendarAuth) return;
  const today = londonNow().date;
  let updated = 0;
  try {
    const snapshot = await admin.firestore().collection("appointments").get();
    for (const document of snapshot.docs) {
      const eligible = appointment => appointment.status === "confirmed"
        && appointment.googleCalendarEventId && appointment.calendarBrandingVersion !== 2
        && isDateKey(appointment.date) && appointment.date >= today;
      if (!eligible(document.data())) continue;
      try {
        await cancellations.effect(document.ref, async appointment => {
          if (!eligible(appointment)) return;
          const brand = bookingBrand(appointment);
          await bookingCalendarAuth.request({
            url: "https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(bookingCalendarId) + "/events/" + encodeURIComponent(appointment.googleCalendarEventId),
            method: "PATCH", params: { sendUpdates: "none" },
            data: { summary: brand.calendarLabel + " – " + appointment.firstName + " " + appointment.lastName, colorId: clinicId(appointment.clinicId || appointment.clinic) === "leicester" ? "5" : brand.calendarColorId }
          });
          await document.ref.update({ calendarBrandingVersion: 2 });
          updated += 1;
        });
      } catch (error) {
        console.error("Unable to update appointment calendar branding:", document.id, error.message);
      }
    }
    console.log("Updated calendar branding for " + updated + " upcoming appointment(s)");
  } catch (error) {
    console.error("Unable to backfill calendar branding:", error.message);
  }
}

const whatsappConfig = {
  accessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim(),
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  language: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en_GB"
};

function whatsappConfigured() {
  return Boolean(whatsappConfig.accessToken && whatsappConfig.phoneNumberId);
}

function normaliseWhatsappNumber(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `44${digits.slice(1)}`;
  return digits;
}

function londonParts(instant) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(instant);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function londonLocalInstant(date, time) {
  const timeMatch = /^(\d{1,2}):(\d{2})(am|pm)$/i.exec(String(time || "").trim());
  if (!isDateKey(date) || !timeMatch) throw new Error("Appointment has an invalid date or time");
  const [year, month, day] = date.split("-").map(Number);
  let hour = Number(timeMatch[1]) % 12;
  if (timeMatch[3].toLowerCase() === "pm") hour += 12;
  const desired = Date.UTC(year, month - 1, day, hour, Number(timeMatch[2]), 0);
  let candidate = new Date(desired);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const actual = londonParts(candidate);
    const represented = Date.UTC(Number(actual.year), Number(actual.month) - 1, Number(actual.day), Number(actual.hour), Number(actual.minute), Number(actual.second));
    candidate = new Date(candidate.getTime() + desired - represented);
  }
  return candidate;
}

function appointmentCreatedAt(appointment) {
  if (appointment.createdAt?.toDate) return appointment.createdAt.toDate();
  if (typeof appointment.createdAt?.getTime === "function" && !Number.isNaN(appointment.createdAt.getTime())) {
    return new Date(appointment.createdAt.getTime());
  }
  if (typeof appointment.createdAt === "string" || typeof appointment.createdAt === "number") {
    const parsed = new Date(appointment.createdAt);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function quietHoursAdjusted(instant) {
  const local = londonParts(instant);
  const minutes = Number(local.hour) * 60 + Number(local.minute);
  if (minutes >= 21 * 60 + 30) {
    const nextDate = dateFromKey(`${local.year}-${local.month}-${local.day}`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    return londonLocalInstant(dateKey(nextDate), "7:00am");
  }
  if (minutes < 7 * 60) return londonLocalInstant(`${local.year}-${local.month}-${local.day}`, "7:00am");
  return instant;
}

function appointmentReminderSchedule(appointment) {
  const appointmentAt = londonLocalInstant(appointment.date, appointment.time);
  const createdAt = appointmentCreatedAt({ createdAt: appointment.reminderBasisAt || appointment.createdAt });
  const bookedWithin36Hours = createdAt
    ? appointmentAt.getTime() - createdAt.getTime() < 36 * 60 * 60 * 1000
    : false;
  const leadTime = bookedWithin36Hours ? 3.5 : 24;
  const unadjustedAt = new Date(appointmentAt.getTime() - leadTime * 60 * 60 * 1000);
  const at = quietHoursAdjusted(unadjustedAt);
  return {
    appointmentAt,
    reminder: {
      at,
      expiresAt: appointmentAt,
      timing: bookedWithin36Hours ? "today" : "tomorrow",
      leadTimeHours: leadTime
    }
  };
}

function isTaxiMedical(appointment) {
  const medicalType = String(appointment.medicalType || "").toLowerCase();
  return medicalType.includes("taxi") || medicalType.includes("private-hire") || medicalType.includes("pco");
}

function whatsappTemplateName(appointment) {
  const location = clinicId(appointment.clinicId || appointment.clinic) === "leicester" ? "leicester" : "london";
  if (bookingBrand(appointment).hgv) return `hgv_driver_medicals_${location}_other`;
  if (bookingBrand(appointment).taxi) return `taxi_driver_medicals_${location}_taxi_v2`;
  const medical = isTaxiMedical(appointment) ? "taxi" : "other";
  if (location === "london" && medical === "taxi") return "appointment_notice_london_taxi_v3";
  if (medical === "taxi" || location === "london") return `appointment_notice_${location}_${medical}_v2`;
  return `appointment_notice_${location}_${medical}`;
}

function whatsappMedicalLabel(appointment) {
  if (bookingBrand(appointment).taxi) return "Taxi medical";
  if (isTaxiMedical(appointment)) return "Taxi medical";
  const value = String(appointment.medicalType || "Driver medical").replace(/\s*\/\s*/g, "/").trim();
  return value || "Driver medical";
}

function whatsappTemplateFallback(name) {
  const predecessors = {
    appointment_notice_london_taxi_v3: "appointment_notice_london_taxi_v2",
    appointment_notice_london_taxi_v2: "appointment_notice_london_taxi",
    appointment_notice_leicester_taxi_v2: "appointment_notice_leicester_taxi",
    appointment_notice_london_other_v2: "appointment_notice_london_other",
    taxi_driver_medicals_london_taxi_v2: "taxi_driver_medicals_london_taxi",
    taxi_driver_medicals_leicester_taxi_v2: "taxi_driver_medicals_leicester_taxi"
  };
  return predecessors[name] || null;
}

function whatsappTemplateLanguage(name) {
  if (/^hgv_driver_medicals_(london|leicester)_other$/.test(name)) return "en";
  if (/^taxi_driver_medicals_(london|leicester)_taxi$/.test(name)) return "en_GB";
  if (/_v[23]$/.test(name)) return "en";
  return whatsappConfig.language;
}

async function sendWhatsappAppointmentMessage(appointment, noticeType, timing, templateOverride = null) {
  const templateName = templateOverride || whatsappTemplateName(appointment);
  const recipient = normaliseWhatsappNumber(appointment.phone);
  const customerName = [appointment.firstName, appointment.lastName].filter(Boolean).join(" ") || "there";
  if (recipient.length < 10 || recipient.length > 15) throw new Error("Customer phone number is invalid for WhatsApp");
  const response = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(whatsappConfig.phoneNumberId)}/messages`, {
    method: "POST",
    timeout: 10000,
    headers: {
      authorization: `Bearer ${whatsappConfig.accessToken}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: recipient,
      type: "template",
      template: {
        name: templateName,
        language: { code: whatsappTemplateLanguage(templateName) },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: customerName },
            { type: "text", text: whatsappMedicalLabel(appointment) },
            { type: "text", text: noticeType === "confirmation" ? `confirmed for ${displayAppointmentDate(appointment.date)}` : `scheduled for ${timing}` },
            { type: "text", text: String(appointment.time) }
          ]
        }]
      }
    })
  });
  const result = await response.json().catch(() => ({}));
  // A newly submitted replacement is unavailable until Meta approves it.
  // Only retry a definite template-not-found rejection, never an ambiguous send.
  const fallback = whatsappTemplateFallback(templateName);
  if (!response.ok && result.error?.code === 132001 && fallback) {
    return sendWhatsappAppointmentMessage(appointment, noticeType, timing, fallback);
  }
  if (!response.ok) throw new Error(`WhatsApp API returned ${response.status}: ${JSON.stringify(result).slice(0, 500)}`);
  return result.messages?.[0]?.id || null;
}

async function sendWhatsappBookingConfirmation(appointment, appointmentRef) {
  if (!whatsappConfigured() || appointment.whatsappReminderConsent !== true) return false;
  const claimed = await claimWhatsappReminder(appointmentRef, "confirmation", new Date());
  if (!claimed) return false;
  try {
    const messageId = await cancellations.effect(appointmentRef, current => sendWhatsappAppointmentMessage(current, "confirmation", null));
    await appointmentRef.set({ whatsappReminders: { confirmation: {
      status: "sent", messageId, sentAt: admin.firestore.FieldValue.serverTimestamp()
    } } }, { merge: true });
    return true;
  } catch (error) {
    await appointmentRef.set({ whatsappReminders: { confirmation: {
      status: "failed", error: String(error.message || error).slice(0, 500),
      lastAttemptAt: admin.firestore.FieldValue.serverTimestamp()
    } } }, { merge: true }).catch(() => {});
    console.error(`WhatsApp confirmation failed for ${appointmentRef.id}:`, error.message);
    return false;
  }
}

async function claimWhatsappReminder(appointmentRef, reminderKey, now, expectedVersion = null) {
  return admin.firestore().runTransaction(async transaction => {
    const snapshot = await transaction.get(appointmentRef);
    if (!snapshot.exists) return null;
    const current = snapshot.data();
    if (current.status !== "confirmed" || current.whatsappReminderConsent !== true) return null;
    if (expectedVersion !== null && (current.scheduleVersion || 0) !== expectedVersion) return null;
    const state = current.whatsappReminders?.[reminderKey];
    if (state?.status === "sent") return null;
    const claimedAt = state?.claimedAt?.toMillis?.() || 0;
    if (state?.status === "sending" && claimedAt > now.getTime() - 10 * 60 * 1000) return null;
    transaction.set(appointmentRef, {
      whatsappReminders: {
        [reminderKey]: { status: "sending", claimedAt: admin.firestore.Timestamp.fromDate(now) }
      }
    }, { merge: true });
    return current;
  });
}

async function processAppointmentReminders(now = new Date()) {
  if (!whatsappConfigured()) return { configured: false, sent: 0, failed: 0 };
  if (quietHoursAdjusted(now).getTime() !== now.getTime()) return { configured: true, sent: 0, failed: 0 };
  const snapshot = await admin.firestore().collection("appointments").get();
  let sent = 0;
  let failed = 0;
  for (const document of snapshot.docs) {
    const appointment = document.data();
    if (appointment.status !== "confirmed" || appointment.whatsappReminderConsent !== true) continue;
    let schedule;
    try { schedule = appointmentReminderSchedule(appointment); } catch (_) { continue; }
    for (const [reminderKey, reminder] of Object.entries({ reminder: schedule.reminder })) {
      if (now < reminder.at || now >= reminder.expiresAt) continue;
      const claimed = await claimWhatsappReminder(document.ref, reminderKey, now, appointment.scheduleVersion || 0);
      if (!claimed) continue;
      try {
        const messageId = await cancellations.effect(document.ref, current => sendWhatsappAppointmentMessage(current, "reminder", reminder.timing));
        await document.ref.set({ whatsappReminders: { [reminderKey]: {
          status: "sent", messageId, sentAt: admin.firestore.FieldValue.serverTimestamp()
        } } }, { merge: true });
        sent += 1;
      } catch (error) {
        failed += 1;
        await document.ref.set({ whatsappReminders: { [reminderKey]: {
          status: "failed", error: String(error.message || error).slice(0, 500),
          lastAttemptAt: admin.firestore.FieldValue.serverTimestamp()
        } } }, { merge: true }).catch(() => {});
        console.error(`WhatsApp ${reminderKey} reminder failed for ${document.id}:`, error.message);
      }
    }
  }
  return { configured: true, sent, failed };
}

app.post("/api/tasks/process-appointment-reminders", async (req, res) => {
  const configuredSecret = process.env.REMINDER_CRON_SECRET?.trim();
  if (!configuredSecret || req.get("authorization") !== `Bearer ${configuredSecret}`) {
    return res.status(401).json({ error: "Unauthorised" });
  }
  try {
    res.json(await processAppointmentReminders());
  } catch (error) {
    console.error("Appointment reminder task failed:", error);
    res.status(500).json({ error: "Unable to process appointment reminders" });
  }
});

async function sendAppointmentEmails(appointment, appointmentRef) {
  return cancellations.effect(appointmentRef, current => deliverAppointmentEmails(current, appointmentRef));
}

async function deliverAppointmentEmails(appointment, appointmentRef) {
  const brand = bookingBrand(appointment);
  const senderEmail = brand.email || bookingSenderEmail;
  const discount = Number(appointment.discountAmount || 0);
  const discountRow = discount > 0
    ? `<tr><td>Promotion discount</td><td>−£${(discount / 100).toFixed(2)}</td></tr>`
    : "";
  const medicalType = String(appointment.medicalType || "");
  const isTaxi = /\b(?:taxi|pco|private[ -]hire)\b/i.test(medicalType);
  const records = !isTaxi && /\b(?:hgv|lgv|bus|coach|pcv|d4)\b/i.test(medicalType)
    ? null : getRecordsGuidance(appointment);
  const customerName = `${escapeHtml(appointment.firstName)} ${escapeHtml(appointment.lastName)}`;
  const clinic = clinicDetails(appointment.clinic);
  const appointmentPrice = (Number(appointment.appointmentPrice ?? 4900) / 100).toFixed(2);
  const balanceRow = appointment.bookingSource
    ? `<tr><td>Pay at the clinic</td><td>\u00a3${(Number(appointment.remainingAmount) / 100).toFixed(2)}</td></tr>`
    : "";
  const appointmentDetails = `<table class="email-details" role="presentation"><tr><td>Date</td><td>${escapeHtml(displayAppointmentDate(appointment.date))}</td></tr><tr><td>Time</td><td>${escapeHtml(appointment.time)}</td></tr><tr><td>Clinic location</td><td>${escapeHtml(appointment.bookingSource === "taxidrivermedicals.com" ? clinic.address.replace(/^5 Peyton Place/, "Peyton Place") : clinic.address)}</td></tr><tr><td>Medical type</td><td>${escapeHtml(appointment.medicalType)}</td></tr>${appointment.council ? `<tr><td>Licensing authority</td><td>${escapeHtml(appointment.council)}</td></tr>` : ""}<tr><td>Appointment price</td><td>£${appointmentPrice}</td></tr>${discountRow}${balanceRow}</table>`;
  const address = [appointment.addressLine1, appointment.addressLine2, appointment.city, appointment.postcode].filter(Boolean).map(escapeHtml).join(", ");
  const addressLine = address ? `<br>${address}` : "";
  let customerSent = Boolean(appointment.customerConfirmationEmailSent || appointment.confirmationEmailSent);
  let adminSent = Boolean(appointment.adminConfirmationEmailSent);
  try {
    if (!customerSent) {
    await sendBookingEmail({
      to: appointment.email,
      senderName: brand.name, senderEmail, replyTo: senderEmail,
      subject: `Your ${brand.name} Appointment Confirmation`,
      html: bookingEmailHtml({
        brandName: brand.name,
        title: "Your appointment is confirmed",
        preview: `Dear ${customerName}, your ${brand.medicalLabel} appointment is confirmed.`,
        content: `${appointmentDetails}${records ? recordsRequirementHtml(appointment, records) : ""}${appointmentChecklistHtml(appointment, records)}${records ? recordsRequestHtml(appointment, records) : ""}${parkingNoticeHtml(appointment)}`
      })
    });
      customerSent = true;
      await appointmentRef.update({ customerConfirmationEmailSent: true });
    }
  } catch (emailError) {
    console.error("Customer appointment email failed:", emailError.message);
  }
  try {
    if (!adminSent) {
      const sentRecipients = new Set(appointment.adminConfirmationEmailRecipientsSent || []);
      const clinicRecipients = bookingAdminEmailsForClinic(clinic.id);
      const adminRecipients = appointment.bookingSource
        ? [...new Set([...clinicRecipients, "admin@prodrivermedicals.com"])]
        : clinicRecipients;
      const adminSource = appointment.bookingSource
        ? `<p><strong>Booking source:</strong> ${escapeHtml(appointment.bookingSource)}<br><strong>Discount code:</strong> ${escapeHtml(appointment.discountCode || "None")}</p>`
        : "";
      const genericSubject = Number(appointment.paidAmount || 0) > 0
        ? "New paid appointment booking"
        : "New appointment booking – pay at clinic";
      for (const recipient of adminRecipients) {
        if (sentRecipients.has(recipient.toLowerCase())) continue;
        const isLeicesterAdmin = clinic.id === "leicester"
          && recipient.toLowerCase() === "admin.prodrivermedicals@gmail.com";
        await sendBookingEmail({
          to: recipient,
          senderName: brand.taxi || brand.hgv ? brand.name : isLeicesterAdmin ? "PDM Leicester" : brand.name,
          senderEmail, replyTo: senderEmail,
          subject: genericSubject,
          html: bookingEmailHtml({
            brandName: brand.name,
            title: !brand.taxi && !brand.hgv && isLeicesterAdmin
              ? "PDM Leicester"
              : Number(appointment.paidAmount || 0) > 0 ? "New paid appointment" : "New appointment",
            preview: `<strong>${customerName}</strong><br>${escapeHtml(appointment.email)} · ${escapeHtml(appointment.phone)}${addressLine}`,
            content: `${adminSource}${appointmentDetails}${records ? recordsRequirementHtml(appointment, records) : ""}${appointmentChecklistHtml(appointment, records)}${parkingNoticeHtml(appointment)}`
          })
        });
        sentRecipients.add(recipient.toLowerCase());
        await appointmentRef.update({
          adminConfirmationEmailRecipientsSent: admin.firestore.FieldValue.arrayUnion(recipient.toLowerCase())
        });
      }
      adminSent = adminRecipients.every(recipient => sentRecipients.has(recipient.toLowerCase()));
      if (adminSent) await appointmentRef.update({ adminConfirmationEmailSent: true });
    }
  } catch (adminEmailError) {
    console.error("Admin appointment email failed:", adminEmailError.message);
  }
  return customerSent && adminSent;
}

const confirmationTasks = new Map();
async function confirmPaidAppointment(session) {
  const id = session.metadata?.appointmentId;
  if (!id) throw new Error("Stripe session is missing appointmentId");
  if (confirmationTasks.has(id)) return confirmationTasks.get(id);
  const task = completePaidAppointment(session).finally(() => confirmationTasks.delete(id));
  confirmationTasks.set(id, task);
  return task;
}

async function completePaidAppointment(session) {
  const appointmentId = session.metadata.appointmentId;
  if (!appointmentId) throw new Error("Stripe session is missing appointmentId");
  const appointmentRef = admin.firestore().collection("appointments").doc(appointmentId);
  let confirmedAppointment;

  await admin.firestore().runTransaction(async transaction => {
    const snapshot = await transaction.get(appointmentRef);
    if (!snapshot.exists) throw new Error("Appointment reservation not found");
    const appointment = snapshot.data();
    if (appointment.stripeCheckoutSessionId && appointment.stripeCheckoutSessionId !== session.id) {
      throw new Error("Payment session does not match the appointment reservation; manual reconciliation required");
    }
    if (appointment.status === "cancelled") return;
    if (appointment.status === "confirmed") {
      confirmedAppointment = appointment;
      return;
    }
    const paidAmount = session.amount_total || 0;
    // Checkout discounts apply to today's charge. For deposits, carry the 5%
    // promotion through to the remaining balance so the customer receives 5%
    // off the complete £49 appointment, not merely 5% off the £5 deposit.
    const hasPromotion = Number(session.total_details?.amount_discount || 0) > 0;
    const discountAmount = hasPromotion ? 245 : 0;
    const remainingAmount = appointment.paymentChoice === "full"
      ? 0
      : Math.max(0, 4900 - discountAmount - paidAmount);
    confirmedAppointment = { ...appointment, paidAmount, remainingAmount, discountAmount, status: "confirmed" };
    transaction.update(appointmentRef, {
      status: "confirmed",
      paidAmount,
      remainingAmount,
      discountAmount,
      stripeCheckoutSessionId: session.id,
      stripePaymentIntentId: session.payment_intent || null,
      paidAt: admin.firestore.FieldValue.serverTimestamp()
    });
  });

  if (confirmedAppointment?.status === "confirmed") {
    await syncAppointmentCalendarEvent(confirmedAppointment, appointmentRef);
    if (!confirmedAppointment.customerConfirmationEmailSent || !confirmedAppointment.adminConfirmationEmailSent) {
      const sent = await sendAppointmentEmails(confirmedAppointment, appointmentRef);
      if (sent) await appointmentRef.update({ confirmationEmailSent: true });
    }
    await sendWhatsappBookingConfirmation(confirmedAppointment, appointmentRef);
  }
  return true;
}

app.post("/api/create-booking-checkout", async (req, res) => {
  if (!BOOKING_PREPAYMENT_REQUIRED) {
    return res.status(409).json({ error: "Pre-payment is currently disabled. Please book without payment." });
  }
  if (!motorMedicalsStripe) {
    return res.status(503).json({ error: "Pro Driver Medicals payments are not configured yet" });
  }
  const {
    medicalType, clinic, date, time, firstName, lastName,
    email, phone, addressLine1, addressLine2, city, postcode, council, paymentChoice, whatsappReminderConsent
  } = req.body;

  if (!medicalType || !clinic || !date || !time || !firstName || !lastName || !email || !phone) {
    return res.status(400).json({ error: "Please complete every required booking field" });
  }
  if (requiresLicensingCouncil(medicalType) && !String(council || "").trim()) {
    return res.status(400).json({ error: "Please choose the council that issued your taxi or private-hire licence" });
  }
  const availability = await getClinicAvailabilityConfig();
  const selectedClinic = clinicId(clinic);
  if (!isBookableAppointment(date, time, availability, selectedClinic)) {
    return res.status(400).json({ error: "Please choose an available appointment slot" });
  }
  if (!['deposit', 'full'].includes(paymentChoice)) {
    return res.status(400).json({ error: "Choose whether to pay the £5 deposit or the full £49" });
  }

  const appointmentId = admin.firestore().collection("appointments").doc().id;
  const appointmentRef = admin.firestore().collection("appointments").doc(appointmentId);
  const expiresAt = admin.firestore.Timestamp.fromMillis(Date.now() + 31 * 60 * 1000);
  const appointmentData = {
    medicalType, clinic: clinicDetails(clinic).name, clinicId: selectedClinic, date, time, durationMinutes: selectedClinic === "leicester" ? 10 : 30, firstName, lastName, email, phone,
    whatsappReminderConsent: true,
    addressLine1: addressLine1 || null, addressLine2: addressLine2 || null, city: city || null, postcode: postcode || null,
    council: council || null,
    paymentChoice,
    status: "payment_pending",
    paidAmount: 0,
    remainingAmount: paymentChoice === "full" ? 0 : 4400,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    expiresAt
  };

  try {
    await admin.firestore().runTransaction(async transaction => {
      const dayLock = admin.firestore().collection("bookingDayLocks").doc(`${selectedClinic}_${date}`);
      await transaction.get(dayLock);
      const existing = await transaction.get(appointmentRef);
      const sameDay = await transaction.get(admin.firestore().collection("appointments").where("date", "==", date));
      if ((existing.exists && appointmentBlocksSlot(existing.data())) || sameDay.docs.some(doc => {
        const appointment = doc.data();
        return clinicId(appointment.clinic) === selectedClinic && appointmentBlocksSlot(appointment) && slotOverlapsAppointment(time, appointment, selectedClinic);
      })) {
        const error = new Error("This appointment slot is already reserved or booked");
        error.code = "SLOT_TAKEN";
        throw error;
      }
      transaction.set(dayLock, { updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      transaction.set(appointmentRef, appointmentData);
    });

    const safeOrigin = process.env.PUBLIC_BASE_URL || "https://prodrivermedicals.com";
    const amount = paymentChoice === "full" ? 4900 : 500;
    const description = paymentChoice === "full"
      ? "Full payment for driver medical"
      : "£5 deposit; £44 payable at the clinic";
    const session = await motorMedicalsStripe.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      allow_promotion_codes: true,
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      line_items: [{
        price_data: {
          currency: "gbp",
          unit_amount: amount,
          product_data: { name: "Pro Driver Medicals appointment", description }
        },
        quantity: 1
      }],
      metadata: { bookingType: "driver-medical", appointmentId },
      success_url: `${safeOrigin}/booking-success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${safeOrigin}/?payment=cancelled#book`
    });

    await appointmentRef.update({ stripeCheckoutSessionId: session.id });
    res.json({ url: session.url, expiresAt: session.expires_at * 1000 });
  } catch (error) {
    if (error.code === "SLOT_TAKEN") return res.status(409).json({ error: error.message });
    await appointmentRef.delete().catch(() => {});
    console.error("Booking checkout error:", error);
    res.status(500).json({ error: "Unable to start secure payment. Please try again." });
  }
});

app.get("/api/booking-confirmation", async (req, res) => {
  if (!motorMedicalsStripe) {
    return res.status(503).json({ error: "Pro Driver Medicals payments are not configured yet" });
  }

  const sessionId = String(req.query.session_id || "");
  if (!sessionId) return res.status(400).json({ error: "Missing checkout session" });

  try {
    const session = await motorMedicalsStripe.checkout.sessions.retrieve(sessionId);
    if (session.metadata?.bookingType !== "driver-medical" || session.payment_status !== "paid") {
      return res.status(404).json({ error: "Confirmed booking not found" });
    }

    await confirmPaidAppointment(session);
    const appointmentId = session.metadata.appointmentId;
    const appointmentRef = admin.firestore().collection("appointments").doc(appointmentId);
    // A verified payment session may be deliberately re-sent by support after
    // fixing a mail-provider issue. This never creates another payment.
    if (req.query.resend === "1") {
      await appointmentRef.update({
        customerConfirmationEmailSent: false,
        adminConfirmationEmailSent: false,
        confirmationEmailSent: false
      });
    }
    const appointmentSnapshot = await appointmentRef.get();
    if (!appointmentSnapshot.exists) return res.status(404).json({ error: "Confirmed booking not found" });

    const appointment = appointmentSnapshot.data();
    await syncAppointmentCalendarEvent(appointment, appointmentRef);
    if (req.query.resend === "1") {
      await sendAppointmentEmails(appointment, appointmentRef);
    }
    res.json({
      firstName: appointment.firstName,
      confirmationEmailSent: Boolean(appointment.customerConfirmationEmailSent || appointment.confirmationEmailSent),
      date: displayAppointmentDate(appointment.date),
      time: appointment.time,
      clinic: appointment.clinic,
      medicalType: appointment.medicalType,
      council: appointment.council,
      paidAmount: appointment.paidAmount,
      remainingAmount: appointment.remainingAmount,
      discountAmount: appointment.discountAmount || 0,
      records: getRecordsGuidance(appointment),
      medicalForm: getMedicalFormGuidance(appointment)
    });
  } catch (error) {
    console.error("Booking confirmation lookup error:", error);
    res.status(500).json({ error: "Unable to load your booking confirmation" });
  }
});

app.get("/api/direct-booking-confirmation", async (req, res) => {
  const confirmationToken = String(req.query.confirmation_token || "");
  if (!/^[a-f0-9]{48}$/.test(confirmationToken)) {
    return res.status(400).json({ error: "Missing or invalid booking confirmation" });
  }

  try {
    const snapshot = await admin.firestore().collection("appointments")
      .where("confirmationToken", "==", confirmationToken)
      .limit(1)
      .get();
    if (snapshot.empty) return res.status(404).json({ error: "Confirmed booking not found" });
    const appointmentDocument = snapshot.docs[0];
    const appointment = appointmentDocument.data();
    if (appointment.status !== "confirmed") return res.status(404).json({ error: "Confirmed booking not found" });
    await syncAppointmentCalendarEvent(appointment, appointmentDocument.ref);

    res.json({
      firstName: appointment.firstName,
      confirmationEmailSent: Boolean(appointment.customerConfirmationEmailSent || appointment.confirmationEmailSent),
      date: displayAppointmentDate(appointment.date),
      time: appointment.time,
      clinic: appointment.clinic,
      medicalType: appointment.medicalType,
      council: appointment.council,
      paidAmount: appointment.paidAmount || 0,
      remainingAmount: 0,
      discountAmount: appointment.discountAmount || 0,
      records: getRecordsGuidance(appointment),
      medicalForm: getMedicalFormGuidance(appointment)
    });
  } catch (error) {
    console.error("Direct booking confirmation lookup error:", error);
    res.status(500).json({ error: "Unable to load your booking confirmation" });
  }
});

const TAXI_APPOINTMENT_PRICE = 9500;
const HGV_BOOKING_TYPES = new Set(["D4 / HGV Medical", "D4 / Bus Medical", "D4 / Coach Medical"]);
const specialistSites = {
  taxi: { domain: "taxidrivermedicals.com", price: TAXI_APPOINTMENT_PRICE, env: "TAXI_BOOKING_DISCOUNTS" },
  hgv: { domain: "hgvdrivermedicals.com", price: 6500, env: "HGV_BOOKING_DISCOUNTS" }
};

for (const [key, site] of Object.entries(specialistSites)) {
  site.discounts = new Map();
  try {
    site.discounts = new Map(Object.entries(JSON.parse(process.env[site.env] || "{}"))
      .filter(([code, amount]) => /^[A-Z0-9_-]{1,32}$/.test(code) && Number.isInteger(amount)
        && amount > 0 && amount <= site.price));
  } catch {
    console.error("Invalid " + site.env + " configuration");
  }
  app.post("/api/" + key + "-booking-quote", (req, res) => {
    res.set("Cache-Control", "no-store");
    const price = specialistPrice(site, req.body?.discountCode);
    if (!price) return res.status(400).json({ error: "This discount code is not valid." });
    res.json(price);
  });
}

function specialistPrice(site, value) {
  const code = String(value || "").trim().toUpperCase();
  const discountAmount = code ? site.discounts.get(code) : 0;
  if (discountAmount === undefined) return null;
  return { appointmentPrice: site.price, discountAmount, remainingAmount: site.price - discountAmount };
}

// Direct booking is the active flow while pre-payment is disabled. The Stripe
// route above remains intact so payments can be restored with one setting.
app.post(["/api/book-appointment", "/api/taxi-book-appointment", "/api/hgv-book-appointment"], async (req, res) => {
  const taxiSiteBooking = req.path === "/api/taxi-book-appointment";
  const hgvSiteBooking = req.path === "/api/hgv-book-appointment";
  const site = taxiSiteBooking ? specialistSites.taxi : hgvSiteBooking ? specialistSites.hgv : null;
  if (!site && BOOKING_PREPAYMENT_REQUIRED) {
    return res.status(409).json({ error: "Online payment is required. Please continue to secure checkout." });
  }
  try {
    const {
      medicalType: requestedMedicalType,
      clinic,
      date,
      time,
      firstName,
      lastName,
      email,
      phone,
      addressLine1,
      addressLine2,
      city,
      postcode,
      council,
      discountCode
    } = req.body;
    
    const medicalType = taxiSiteBooking ? "Taxi / Private-Hire Medical" : requestedMedicalType;
    if (hgvSiteBooking && !HGV_BOOKING_TYPES.has(medicalType)) return res.status(400).json({ error: "Choose a D4, HGV, bus or coach medical." });
    const price = site ? specialistPrice(site, discountCode) : null;
    if (site && !price) return res.status(400).json({ error: "This discount code is not valid." });
    if (site && !Object.hasOwn(CLINICS, clinic)) {
      return res.status(400).json({ error: "Choose the Greenwich or Leicester clinic." });
    }

    if (!date || !time || !email || !firstName || !lastName || !clinic || !phone) {
      return res.status(400).json({ error: "Missing required fields" });
    }
    if (requiresLicensingCouncil(medicalType) && !String(council || "").trim()) {
      return res.status(400).json({ error: "Please choose the council that issued your taxi or private-hire licence" });
    }

    const availability = await getClinicAvailabilityConfig();
    const selectedClinic = clinicId(clinic);
    if (!isBookableAppointment(date, time, availability, selectedClinic)) {
      console.error("❌ Invalid appointment slot:", { date, time });
      return res.status(400).json({ error: "Please choose an available appointment slot" });
    }
    
    console.log("✅ Validation passed, proceeding with booking");
    
    const db = admin.firestore();
    
    const confirmationToken = randomBytes(24).toString("hex");
    const appointmentData = {
      medicalType,
      clinic: clinicDetails(clinic).name,
      clinicId: selectedClinic,
      date,
      time,
      durationMinutes: selectedClinic === "leicester" ? 10 : 30,
      firstName,
      lastName,
      email,
      phone,
      whatsappReminderConsent: true,
      addressLine1: addressLine1 || null,
      addressLine2: addressLine2 || null,
      city: city || null,
      postcode: postcode || null,
      council: council || null,
      paymentChoice: "pay_later",
      paidAmount: 0,
      remainingAmount: 4900,
      discountAmount: 0,
      ...(site ? { ...price, bookingSource: site.domain, discountCode: price.discountAmount ? String(discountCode).trim().toUpperCase() : null } : {}),
      confirmationToken,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      status: "confirmed"
    };
    
    const appointmentId = admin.firestore().collection("appointments").doc().id;
    const appointmentRef = db.collection("appointments").doc(appointmentId);
    try {
      await db.runTransaction(async transaction => {
        const dayLock = db.collection("bookingDayLocks").doc(`${selectedClinic}_${date}`);
        await transaction.get(dayLock);
        const existingBooking = await transaction.get(appointmentRef);
        const sameDay = await transaction.get(db.collection("appointments").where("date", "==", date));
        if (existingBooking.exists || sameDay.docs.some(doc => {
          const appointment = doc.data();
          return clinicId(appointment.clinic) === selectedClinic && appointmentBlocksSlot(appointment) && slotOverlapsAppointment(time, appointment, selectedClinic);
        })) {
          const slotError = new Error("This time slot is already booked");
          slotError.code = "SLOT_TAKEN";
          throw slotError;
        }
        transaction.set(dayLock, { updatedAt: admin.firestore.FieldValue.serverTimestamp() });
        transaction.create(appointmentRef, appointmentData);
      });
    } catch (bookingError) {
      if (bookingError.code === "SLOT_TAKEN") {
        return res.status(409).json({ error: "This time slot has just been booked. Please choose another time." });
      }
      throw bookingError;
    }
    
    await syncAppointmentCalendarEvent(appointmentData, appointmentRef);
    const confirmationEmailSent = await sendAppointmentEmails(appointmentData, appointmentRef);
    if (confirmationEmailSent) await appointmentRef.update({ confirmationEmailSent: true });
    await sendWhatsappBookingConfirmation(appointmentData, appointmentRef);
    
    res.json({
      success: true,
      confirmationEmailSent,
      confirmationToken,
      message: "Appointment booked successfully.",
      booking: {
        date: displayAppointmentDate(date), time, clinic: site ? clinicDetails(clinic).address.replace(/^5 Peyton Place/, "Peyton Place") : clinic, medicalType, council: council || null,
        ...(price || {})
      }
    });
  } catch (err) {
    console.error("Error booking appointment:", err);
    res.status(500).json({ error: "Failed to book appointment" });
  }
});

//Is to ping render when user accesses main page/index.html so that it wakes up render. Frontend JS is inside index.html btw
app.get("/health", (req, res) => {
  res.status(200).send("OK");
});









// ---------------------------------------------------------- //


const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`✅ Server running on http://localhost:${port}`);
  setTimeout(async () => {
    await backfillUpcomingCalendarEvents();
    await backfillUpcomingCalendarBranding();
  }, 5000);
  const retryCancellations = () => retryCancelledCalendarEvents().catch(error => console.error("Calendar cancellation retry failed:", error.message));
  setTimeout(retryCancellations, 6000);
  setInterval(retryCancellations, 60000).unref();
  if (whatsappConfigured()) {
    setTimeout(() => processAppointmentReminders().catch(error => console.error("Initial appointment reminder task failed:", error)), 10000);
    setInterval(() => processAppointmentReminders().catch(error => console.error("Appointment reminder task failed:", error)), 60000).unref();
  } else {
    console.warn("WhatsApp appointment reminders are awaiting API credentials");
  }
});

