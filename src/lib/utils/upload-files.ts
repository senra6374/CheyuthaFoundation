import { CONFIG } from '../config';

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

  const res = await fetch('/api/v1/applications/upload', {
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
