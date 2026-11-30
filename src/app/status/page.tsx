import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { StatusTracker } from '@/components/status/StatusTracker';

export const metadata: Metadata = {
  title: 'Track Application Status – Cheyutha Foundation',
};

export default function StatusPage() {
  return (
    <>
      <Header navHref="/" navLabel="Register Now" />

      <main className="page-wrap-wide">
        <div className="page-card">
          <div className="page-card-header">
            <h1>Track Your Application</h1>
            <p>See where your payment review and membership approval stand</p>
          </div>
          <div className="page-card-body">
            <Suspense fallback={<div>Loading status tracker…</div>}>
              <StatusTracker />
            </Suspense>
          </div>
        </div>
      </main>

      <Footer showTagline />
    </>
  );
}
