import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { VerifyForm } from '@/components/verify/VerifyForm';

export const metadata: Metadata = {
  title: 'Verify Health Card – Cheyutha Foundation',
};

export default function VerifyPage() {
  return (
    <>
      <Header navHref="/" navLabel="Register Now" />

      <div className="page-wrap-wide">
        <div className="page-card">
          <div className="page-card-header">
            <h1>Verify a Membership Card</h1>
            <p>For hospitals, labs, and members—confirm card validity in seconds</p>
          </div>
          <div className="page-card-body">
            <Suspense fallback={<div>Loading verification form…</div>}>
              <VerifyForm />
            </Suspense>
          </div>
        </div>
      </div>

      <Footer />
    </>
  );
}
