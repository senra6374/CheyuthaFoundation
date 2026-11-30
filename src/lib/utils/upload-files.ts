import { CONFIG } from '../config';
import { getSupabaseClient } from '../supabase/client';

export async function uploadToStorage(
  bucket: string,
  path: string,
  blob: Blob,
  contentType: string
): Promise<string> {
  const formData = new FormData();
  formData.append('bucket', bucket);
  formData.append('path', path);
  formData.append('file', new File([blob], path.split('/').pop() || 'upload', { type: contentType }));

  const res = await fetch('/api/applications/upload', {
    method: 'POST',
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    path?: string;
    error?: string;
  };

  if (!res.ok || !payload.ok || !payload.path) {
    throw new Error(payload.error || `Storage upload failed (${bucket}/${path})`);
  }

  return payload.path;
}

export function uploadAadhar(memberId: string, blob: Blob): Promise<string> {
  return uploadToStorage(CONFIG.BUCKET_AADHAR, `${memberId}/aadhar.jpg`, blob, 'image/jpeg');
}

export function uploadSelfie(memberId: string, blob: Blob): Promise<string> {
  return uploadToStorage(CONFIG.BUCKET_SELFIE, `${memberId}/selfie.jpg`, blob, 'image/jpeg');
}

export function uploadCardPDF(memberId: string, pdfBlob: Blob): Promise<string> {
  return uploadToStorage(CONFIG.BUCKET_CARDS, `${memberId}/card.pdf`, pdfBlob, 'application/pdf');
}

export function uploadPaymentScreenshot(
  applicationId: string,
  fileOrBlob: Blob,
  contentType: string,
  ext: string
): Promise<string> {
  return uploadToStorage(
    CONFIG.BUCKET_PAYMENTS,
    `${applicationId}/payment.${ext}`,
    fileOrBlob,
    contentType
  );
}

export async function getSignedUrl(
  bucket: string,
  filePath: string,
  expiresInSeconds = 31536000
): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(filePath, expiresInSeconds);

  if (error) {
    throw new Error(`Failed to get signed URL: ${error.message}`);
  }

  return data.signedUrl;
}
