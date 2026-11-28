import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const yearPrefix = String(new Date().getFullYear()).slice(-2);
    const prefix = `CF${yearPrefix}`;

    const { data, error } = await supabase
      .from("members")
      .select("member_id")
      .like("member_id", `${prefix}%`)
      .order("member_id", { ascending: false })
      .limit(1);

    if (error) throw error;

    let nextNum = 1;
    if (data && data.length > 0) {
      const lastSeq = parseInt(String(data[0].member_id).slice(4), 10);
      if (!isNaN(lastSeq)) nextNum = lastSeq + 1;
    }

    const memberId = `${prefix}${String(nextNum).padStart(4, "0")}`;

    return new Response(JSON.stringify({ memberId }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
