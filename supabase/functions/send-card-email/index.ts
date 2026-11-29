import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { fullName, email, memberId, cardDownloadUrl } = await req.json();

    if (!fullName || !email || !memberId || !cardDownloadUrl) {
      return new Response(
        JSON.stringify({ ok: false, error: "Missing required fields" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const brevoKey = Deno.env.get("BREVO_API_KEY");
    const senderEmail = Deno.env.get("BREVO_SENDER_EMAIL");
    const senderName = Deno.env.get("BREVO_SENDER_NAME") || "Cheyutha Foundation";

    if (!brevoKey || !senderEmail) {
      return new Response(
        JSON.stringify({ ok: false, error: "BREVO_API_KEY or BREVO_SENDER_EMAIL not set" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }

    // Download the generated PDF so we can attach it directly to the email
    const pdfRes = await fetch(cardDownloadUrl);
    if (!pdfRes.ok) {
      throw new Error(`Failed to fetch card PDF (${pdfRes.status})`);
    }
    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    const pdfBase64 = uint8ToBase64(pdfBytes);
    const safeFileId = String(memberId).replace(/[^A-Za-z0-9_-]/g, "") || "member";

    const safeName = escapeHtml(fullName);
    const safeMemberId = escapeHtml(memberId);
    const safeUrl = escapeHtml(cardDownloadUrl);

    const emailRes = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": brevoKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email, name: fullName }],
        subject: `Your Cheyutha Foundation Health Card (${memberId})`,
        htmlContent: `
          <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6; max-width: 600px;">
            <h2 style="color: #1a3561; margin-bottom: 8px;">Cheyutha Foundation</h2>
            <p>Dear ${safeName},</p>
            <p>Your Membership Health Card (<strong>${safeMemberId}</strong>) is ready and attached to this email as a PDF.</p>
            <p>
              You can also download it anytime using this link:<br />
              <a href="${safeUrl}" style="color: #2563eb; font-weight: bold;">Download Your Health Card (PDF)</a>
            </p>
            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
            <p style="font-size: 13px; color: #6b7280;">
              Helpline: 8328605200 | www.cfotindia.org
            </p>
          </div>
        `,
        attachment: [
          {
            name: `${safeFileId}-health-card.pdf`,
            content: pdfBase64,
          },
        ],
      }),
    });

    if (!emailRes.ok) throw new Error(await emailRes.text());

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    await supabase.from("members").update({ email_status: "sent" }).eq("member_id", memberId);

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ ok: false, error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
