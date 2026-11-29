const CONFIG = {
  SUPABASE_URL: 'https://mwhctxtgsjcaoqebrlcl.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_LHIiF1hsNCXYYJq0bMrD1g_AkA01iZd',
  BUCKET_AADHAR: 'aadhar',
  BUCKET_SELFIE: 'selfie',
  BUCKET_CARDS: 'cards',
  FN_CREATE_MEMBER: 'create-member-id',
  FN_SEND_EMAIL: 'send-card-email',
  // Replace the github.io URL below with your deployed Vercel app URL (e.g. https://cheyutha-foundation.vercel.app/api/send-card-email)
  EMAIL_API_URL: window.location.hostname.endsWith('github.io')
    ? 'https://YOUR-VERCEL-APP.vercel.app/api/send-card-email'
    : '/api/send-card-email',
  YEAR_PREFIX: String(new Date().getFullYear()).slice(-2),
};
Object.freeze(CONFIG);
