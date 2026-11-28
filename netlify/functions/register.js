// AI Ads Webinar registration handler (replaced Typeform IjOr8yfc, Nov 2026).
//
// The registration modal on index.html POSTs here. This function cleans the
// data, then forwards it to the n8n workflow "AI Ads Webinar - Registration to GHL"
// (https://n8n.salesgenius.co/workflow/gIvcf69iqQNpbo7E), which:
//   1. saves the raw submission to the n8n data table "AI Ads Webinar Registrations"
//   2. upserts the contact in the SalesGenius GHL sub-account (GCI, AI usage, UTMs, fbc/fbp)
//   3. adds the tag "ai ads webinar" (licensed) or "ai ads webinar - not licensed"
//
// Netlify env vars (set on the salesgenius-masterclass site):
//   AIADS_N8N_URL  production webhook URL of that workflow
//   AIADS_N8N_KEY  shared secret, checked by the webhook's "Only run if" option

const FIELDS = [
  "firstName", "lastName", "email", "phone", "licensed", "gci", "aiUsage", "pageUrl",
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbc", "fbp", "fbclid"
];

function normalizePhone(raw) {
  const s = String(raw || "").trim();
  const digits = s.replace(/\D/g, "");
  if (!digits) return "";
  if (s.startsWith("+")) return "+" + digits;
  if (digits.length === 10) return "+1" + digits;              // Canada / US without country code
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits;
  return "+" + digits;
}

async function forward(url, key, payload) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-aiads-key": key },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    });
    return res.ok;
  } finally {
    clearTimeout(t);
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  let data = {};
  try { data = JSON.parse(event.body || "{}"); }
  catch (e) { return { statusCode: 400, body: JSON.stringify({ ok: false, error: "Bad JSON" }) }; }

  const payload = {};
  for (const k of FIELDS) {
    if (data[k] !== undefined && data[k] !== null) payload[k] = String(data[k]).trim().slice(0, 500);
  }
  payload.email = (payload.email || "").toLowerCase();
  payload.phone = normalizePhone(payload.phone);
  payload.consent = data.consent === true;

  if (!payload.firstName || !payload.email) {
    return { statusCode: 422, body: JSON.stringify({ ok: false, error: "Name and email required" }) };
  }

  const url = process.env.AIADS_N8N_URL;
  const key = process.env.AIADS_N8N_KEY;
  let sent = false;
  if (url && key) {
    for (let attempt = 1; attempt <= 2 && !sent; attempt++) {
      try { sent = await forward(url, key, payload); }
      catch (e) { console.error("n8n forward failed (attempt " + attempt + "):", e.message); }
    }
  } else {
    console.error("AIADS_N8N_URL / AIADS_N8N_KEY not set");
  }

  // Logged either way so a failed forward can be recovered from the function logs.
  console.log("AI Ads registrant", JSON.stringify({ sent, email: payload.email, licensed: payload.licensed, gci: payload.gci }));
  if (!sent) console.log("UNSENT REGISTRATION", JSON.stringify(payload));

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ok: true, sent })
  };
};
