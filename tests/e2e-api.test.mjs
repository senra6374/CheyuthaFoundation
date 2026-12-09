import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';

const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64'
);
const TINY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

const ADMIN_EMAIL = 'admin@cheyuthafoundation.org';
const ADMIN_PASS = 'test-pass-123';
const ADMIN_TOKEN = 'mock-admin-access-token';
const ADMIN_REFRESH = 'mock-admin-refresh-token';

const dbRows = [];
const storageObjects = new Map();
let simulateMemberIdCollisionOnce = false;
let failBucketOnce = null;

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function matchFilters(rows, searchParams) {
  let out = [...rows];
  for (const [k, v] of searchParams.entries()) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    if (v.startsWith('eq.')) {
      const target = v.slice(3);
      out = out.filter((r) => String(r[k] ?? '') === target);
    } else if (v.startsWith('like.')) {
      const pattern = v.slice(5).replace(/%/g, '.*');
      const re = new RegExp(`^${pattern}$`);
      out = out.filter((r) => re.test(String(r[k] ?? '')));
    } else if (v.startsWith('gte.')) {
      const target = v.slice(4);
      out = out.filter((r) => String(r[k] ?? '') >= target);
    }
  }
  const order = searchParams.get('order');
  if (order) {
    const [col, dir] = order.split('.');
    out.sort((a, b) => {
      const av = String(a[col] ?? '');
      const bv = String(b[col] ?? '');
      return dir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
    });
  }
  const limit = Number(searchParams.get('limit'));
  if (Number.isFinite(limit) && limit > 0) {
    out = out.slice(0, limit);
  }
  return out;
}

function startMockSupabase() {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    const method = req.method || 'GET';

    if (path === '/auth/v1/token' && method === 'POST') {
      const body = JSON.parse((await parseBody(req)).toString('utf8') || '{}');
      const grantType = url.searchParams.get('grant_type');
      if (grantType === 'password') {
        if (body.email === ADMIN_EMAIL && body.password === ADMIN_PASS) {
          return sendJson(res, 200, {
            access_token: ADMIN_TOKEN,
            refresh_token: ADMIN_REFRESH,
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            token_type: 'bearer',
            user: { id: 'admin-uuid-1', email: ADMIN_EMAIL },
          });
        }
        return sendJson(res, 400, {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
          msg: 'Invalid login credentials',
        });
      }
      if (grantType === 'refresh_token') {
        if (body.refresh_token === ADMIN_REFRESH) {
          return sendJson(res, 200, {
            access_token: ADMIN_TOKEN,
            refresh_token: ADMIN_REFRESH,
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            token_type: 'bearer',
            user: { id: 'admin-uuid-1', email: ADMIN_EMAIL },
          });
        }
        return sendJson(res, 400, { error: 'invalid_grant', msg: 'Invalid Refresh Token' });
      }
    }

    if (path === '/auth/v1/user' && method === 'GET') {
      const auth = req.headers.authorization || '';
      if (auth === `Bearer ${ADMIN_TOKEN}`) {
        return sendJson(res, 200, { id: 'admin-uuid-1', email: ADMIN_EMAIL });
      }
      return sendJson(res, 401, { msg: 'Invalid JWT' });
    }

    const signMatch = path.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
    if (signMatch && method === 'POST') {
      const bucket = decodeURIComponent(signMatch[1]);
      const objPath = decodeURIComponent(signMatch[2]);
      return sendJson(res, 200, {
        signedURL: `/object/sign/${bucket}/${objPath}?token=mock-sig`,
      });
    }

    const removeMatch = path.match(/^\/storage\/v1\/object\/([^/]+)$/);
    if (removeMatch && method === 'DELETE') {
      const bucket = decodeURIComponent(removeMatch[1]);
      const body = JSON.parse((await parseBody(req)).toString('utf8') || '{}');
      const prefixes = Array.isArray(body.prefixes) ? body.prefixes : [];
      const removed = [];
      for (const p of prefixes) {
        const key = `${bucket}/${p}`;
        if (storageObjects.has(key)) {
          storageObjects.delete(key);
          removed.push({ name: p });
        }
      }
      return sendJson(res, 200, removed);
    }

    const objMatch = path.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
    if (objMatch) {
      const bucket = decodeURIComponent(objMatch[1]);
      const objPath = decodeURIComponent(objMatch[2]);
      const key = `${bucket}/${objPath}`;
      if (method === 'POST' || method === 'PUT') {
        if (failBucketOnce === bucket) {
          failBucketOnce = null;
          return sendJson(res, 500, { error: 'Simulated bucket error', message: 'Simulated bucket error' });
        }
        const bytes = await parseBody(req);
        storageObjects.set(key, {
          bytes,
          contentType: req.headers['content-type'] || 'application/octet-stream',
        });
        return sendJson(res, 200, { Key: key, Id: crypto.randomUUID() });
      }
      if (method === 'GET') {
        const entry = storageObjects.get(key);
        if (!entry) return sendJson(res, 404, { error: 'Not found' });
        res.writeHead(200, { 'Content-Type': entry.contentType });
        return res.end(entry.bytes);
      }
    }

    if (path === '/rest/v1/members') {
      const accept = req.headers.accept || '';
      const isSingleObject = accept.includes('application/vnd.pgrst.object+json');
      const prefer = req.headers.prefer || '';

      if (method === 'GET') {
        let matched = matchFilters(dbRows, url.searchParams);
        const selectParam = url.searchParams.get('select');
        if (selectParam && selectParam !== '*') {
          const cols = selectParam.split(',').map((s) => s.trim()).filter(Boolean);
          matched = matched.map((row) => {
            const proj = {};
            for (const c of cols) {
              if (c in row) proj[c] = row[c];
            }
            return proj;
          });
        }
        if (isSingleObject) {
          if (matched.length === 0) {
            return sendJson(res, 406, { code: 'PGRST116', message: 'no rows' });
          }
          return sendJson(res, 200, matched[0]);
        }
        return sendJson(res, 200, matched);
      }

      if (method === 'POST') {
        const payload = JSON.parse((await parseBody(req)).toString('utf8'));
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = [];
        for (const item of items) {
          if (item.application_id && dbRows.some((r) => r.application_id === item.application_id)) {
            return sendJson(res, 409, { code: '23505', message: 'duplicate application_id' });
          }
          const row = {
            id: crypto.randomUUID(),
            created_at: new Date().toISOString(),
            updated_at: null,
            ...item,
          };
          dbRows.push(row);
          inserted.push(row);
        }
        return sendJson(res, 201, prefer.includes('return=representation') ? inserted : []);
      }

      if (method === 'PATCH') {
        const patch = JSON.parse((await parseBody(req)).toString('utf8'));
        if (simulateMemberIdCollisionOnce && patch.member_id) {
          simulateMemberIdCollisionOnce = false;
          // Insert a competing record with that member_id so retry must increment
          dbRows.push({
            id: crypto.randomUUID(),
            application_id: 'APP26-RACE99',
            member_id: patch.member_id,
            full_name: 'Concurrent Member',
            membership_status: 'approved',
            payment_status: 'verified',
            status: 'active',
            created_at: new Date().toISOString(),
          });
          return sendJson(res, 409, { code: '23505', message: 'duplicate member_id' });
        }
        const matched = matchFilters(dbRows, url.searchParams);
        for (const r of matched) Object.assign(r, patch);
        if (prefer.includes('return=representation')) {
          if (isSingleObject) {
            if (matched.length === 0) return sendJson(res, 406, { code: 'PGRST116', message: 'no rows' });
            return sendJson(res, 200, matched[0]);
          }
          return sendJson(res, 200, matched);
        }
        return sendJson(res, 204, '');
      }

      if (method === 'DELETE') {
        const matched = matchFilters(dbRows, url.searchParams);
        for (const r of matched) {
          const idx = dbRows.indexOf(r);
          if (idx >= 0) dbRows.splice(idx, 1);
        }
        return sendJson(res, 204, '');
      }
    }

    sendJson(res, 404, { error: `Unhandled mock path ${method} ${path}` });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(baseUrl);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Next.js server did not start in time');
}

describe('End-to-End Application, Auth, Security & Admin Workflows', () => {
  let mockServer;
  let nextProc;
  const appPort = 3205;
  const appUrl = `http://127.0.0.1:${appPort}`;
  let token = '';
  let cookieHeader = '';
  let memberDbId = '';
  let assignedMemberId = '';
  const appId = 'APP26-E2E001';

  before(async () => {
    const started = await startMockSupabase();
    mockServer = started.server;
    const mockUrl = `http://127.0.0.1:${started.port}`;

    nextProc = spawn('npx', ['next', 'start', '-p', String(appPort)], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        SUPABASE_URL: mockUrl,
        SUPABASE_ANON_KEY: 'mock-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key',
        NEXT_PUBLIC_SUPABASE_URL: mockUrl,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'mock-anon-key',
        GMAIL_USER: '',
        GMAIL_APP_PASSWORD: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(appUrl);
  });

  after(() => {
    nextProc?.kill('SIGTERM');
    mockServer?.close();
  });

  it('serves all pages with security headers and noindex on /admin', async () => {
    for (const p of ['/', '/status', '/verify', '/success', '/admin/login', '/admin']) {
      const r = await fetch(`${appUrl}${p}`);
      assert.equal(r.status, 200, `Expected 200 for ${p}`);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
      if (p.startsWith('/admin')) {
        assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
      }
    }
  });

  it('rejects all unauthenticated admin API requests with 401 and no-store cache headers', async () => {
    for (const [method, p] of [
      ['GET', '/api/admin/applications'],
      ['GET', '/api/admin/auth/session'],
      ['PATCH', '/api/admin/applications/123'],
      ['DELETE', '/api/admin/applications/123'],
      ['POST', '/api/admin/applications/123/approve'],
      ['POST', '/api/admin/applications/123/reject'],
      ['POST', '/api/admin/applications/123/renew'],
      ['POST', '/api/admin/applications/123/regenerate-card'],
      ['POST', '/api/admin/applications/123/retry-email'],
      ['POST', '/api/admin/files/signed-url'],
      ['GET', '/api/admin/reports/weekly'],
    ]) {
      const r = await fetch(`${appUrl}${p}`, { method });
      assert.equal(r.status, 401, `Expected 401 on unauth ${method} ${p}`);
      assert.match(r.headers.get('cache-control') || '', /no-store/);
    }
  });

  it('rejects malformed uploads, path traversal, and cleans up partial uploads on storage failure', async () => {
    const badPathFd = new FormData();
    badPathFd.append('bucket', 'selfie');
    badPathFd.append('path', '../etc/passwd');
    badPathFd.append('file', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'a.jpg');
    assert.equal((await fetch(`${appUrl}/api/applications/upload`, { method: 'POST', body: badPathFd })).status, 400);

    const badMimeFd = new FormData();
    badMimeFd.append('bucket', 'selfie');
    badMimeFd.append('path', 'APP26-BAD1/selfie.jpg');
    badMimeFd.append('file', new Blob(['#!/bin/sh'], { type: 'application/x-sh' }), 'evil.sh');
    assert.equal((await fetch(`${appUrl}/api/applications/upload`, { method: 'POST', body: badMimeFd })).status, 400);

    // Partial failure cleanup: selfie succeeds, payment-screenshots fails -> selfie must be rolled back
    failBucketOnce = 'payment-screenshots';
    const partialFd = new FormData();
    partialFd.append('applicationId', 'APP26-FAIL01');
    partialFd.append('fullName', 'Rollback Test');
    partialFd.append('gender', 'Female');
    partialFd.append('age', '30');
    partialFd.append('relation', 'Self');
    partialFd.append('mobile', '9876543211');
    partialFd.append('email', 'rollback@example.com');
    partialFd.append('address', '10-20-30 Jubilee Hills, Hyderabad');
    partialFd.append('paymentConfirmed', 'true');
    partialFd.append('consent', 'true');
    partialFd.append('paymentExt', 'jpg');
    partialFd.append('selfieFile', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'selfie.jpg');
    partialFd.append('paymentFile', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'payment.jpg');

    const failRes = await fetch(`${appUrl}/api/applications/submit`, { method: 'POST', body: partialFd });
    assert.equal(failRes.status, 500);
    assert.equal(storageObjects.has('selfie/APP26-FAIL01/selfie.jpg'), false);
  });

  it('submits application via multipart, handles duplicate idempotently, and looks up status', async () => {
    const fd = new FormData();
    fd.append('applicationId', appId);
    fd.append('fullName', 'Ravi Kumar');
    fd.append('gender', 'Male');
    fd.append('age', '38');
    fd.append('relation', 'Self');
    fd.append('mobile', '9876543210');
    fd.append('email', 'ravi@example.com');
    fd.append('address', '12-3-45 Jubilee Hills, Hyderabad 500033');
    fd.append('anyQuery', 'Need dialysis guidance');
    fd.append('hospitalName', 'NIMS Hyderabad');
    fd.append('doctorName', 'Dr. Anita Rao');
    fd.append('membershipPlan', '10_year');
    fd.append('paymentConfirmed', 'true');
    fd.append('consent', 'true');
    fd.append('paymentExt', 'jpg');
    fd.append('selfieFile', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'selfie.jpg');
    fd.append('aadharFile', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'aadhar.jpg');
    fd.append('paymentFile', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'payment.jpg');

    const res = await fetch(`${appUrl}/api/applications/submit`, { method: 'POST', body: fd });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);

    // Duplicate retry
    const dupRes = await fetch(`${appUrl}/api/applications/submit`, { method: 'POST', body: fd });
    const dupJson = await dupRes.json();
    assert.equal(dupRes.status, 200);
    assert.equal(dupJson.duplicate, true);

    // Public status lookup by APP ID and mobile
    const st1 = await (await fetch(`${appUrl}/api/public/status?q=${appId}`)).json();
    assert.equal(st1.member.full_name, 'Ravi Kumar');
    assert.equal(st1.member.payment_amount, 1000);
    assert.equal(st1.member.membership_duration_years, 10);
    const st2 = await (await fetch(`${appUrl}/api/public/status?q=9876543210`)).json();
    assert.equal(st2.member.application_id, appId);
    // Sensitive fields must NOT be exposed in public status
    assert.equal(st1.member.email, undefined);
    assert.equal(st1.member.mobile_number, undefined);
    assert.equal(st1.member.aadhar_path, undefined);
  });

  it('authenticates admin via server proxy, validates filters, and updates member details', async () => {
    const badLogin = await fetch(`${appUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${appUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS }),
    });
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    token = loginJson.session.access_token;
    cookieHeader = loginRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    assert.ok(cookieHeader.includes('cf_admin_access_token='));

    assert.equal(
      (await fetch(`${appUrl}/api/admin/auth/session`, { headers: { Cookie: cookieHeader } })).status,
      200
    );

    // Invalid filter param -> 400
    assert.equal(
      (
        await fetch(`${appUrl}/api/admin/applications?paymentStatus=bogus`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status,
      400
    );

    const listJson = await (
      await fetch(`${appUrl}/api/admin/applications`, { headers: { Authorization: `Bearer ${token}` } })
    ).json();
    assert.equal(listJson.members.length, 1);
    assert.equal(listJson.members[0].hospital_name, 'NIMS Hyderabad');
    assert.equal(listJson.members[0].doctor_name, 'Dr. Anita Rao');
    memberDbId = listJson.members[0].id;

    // PATCH invalid mobile -> 400
    assert.equal(
      (
        await fetch(`${appUrl}/api/admin/applications/${memberDbId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            full_name: 'Ravi Kumar',
            gender: 'Male',
            age: 38,
            mobile_number: '123',
            email: 'ravi@example.com',
            relation: 'Self',
            status: 'inactive',
            address: '12-3-45 Jubilee Hills',
          }),
        })
      ).status,
      400
    );

    // PATCH valid -> 200
    const editRes = await fetch(`${appUrl}/api/admin/applications/${memberDbId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        full_name: 'Ravi Kumar Updated',
        gender: 'Male',
        age: 39,
        mobile_number: '9876543210',
        email: 'ravi@example.com',
        relation: 'Self',
        status: 'inactive',
        address: '12-3-45 Jubilee Hills, Hyderabad',
        hospital_name: 'Apollo Hospitals',
        doctor_name: 'Dr. Suresh Reddy',
      }),
    });
    assert.equal(editRes.status, 200);
    const editPayload = await editRes.json();
    assert.equal(editPayload.member.full_name, 'Ravi Kumar Updated');
    assert.equal(editPayload.member.hospital_name, 'Apollo Hospitals');
    assert.equal(editPayload.member.doctor_name, 'Dr. Suresh Reddy');

    // Invalid weekly report range -> 400
    assert.equal(
      (
        await fetch(`${appUrl}/api/admin/reports/weekly?range=invalid`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status,
      400
    );

    // Valid weekly Excel report download -> 200 XLSX
    const reportRes = await fetch(`${appUrl}/api/admin/reports/weekly?range=7d`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(reportRes.status, 200);
    assert.equal(
      reportRes.headers.get('content-type'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    assert.match(
      reportRes.headers.get('content-disposition') || '',
      /^attachment; filename="cheyutha-weekly-report-\d{4}-\d{2}-\d{2}\.xlsx"$/
    );
    const reportBytes = new Uint8Array(await reportRes.arrayBuffer());
    assert.ok(reportBytes.length > 2000);
    assert.equal(reportBytes[0], 0x50);
    assert.equal(reportBytes[1], 0x4b);
  });

  it('handles reject -> resubmit payment -> concurrent approval collision retry -> regenerate card -> verify -> delete', async () => {
    const rejectRes = await fetch(`${appUrl}/api/admin/applications/${memberDbId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ rejectionReason: 'Blurry UTR' }),
    });
    assert.equal(rejectRes.status, 200);

    // Path mismatch on resubmit -> 400
    assert.equal(
      (
        await fetch(`${appUrl}/api/applications/resubmit-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ applicationId: appId, paymentScreenshotPath: 'OTHER/payment.jpg' }),
        })
      ).status,
      400
    );

    const retryPath = `${appId}-retry-1/payment.jpg`;
    const upFd = new FormData();
    upFd.append('bucket', 'payment-screenshots');
    upFd.append('path', retryPath);
    upFd.append('file', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'payment.jpg');
    assert.equal((await fetch(`${appUrl}/api/applications/upload`, { method: 'POST', body: upFd })).status, 200);

    assert.equal(
      (
        await fetch(`${appUrl}/api/applications/resubmit-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ applicationId: appId, paymentScreenshotPath: retryPath }),
        })
      ).status,
      200
    );

    // Simulate concurrent member_id collision on first update attempt
    simulateMemberIdCollisionOnce = true;
    const approveRes = await fetch(`${appUrl}/api/admin/applications/${memberDbId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deferPdf: true }),
    });
    const approveJson = await approveRes.json();
    assert.equal(approveRes.status, 200, JSON.stringify(approveJson));
    assignedMemberId = approveJson.memberId;
    assert.ok(assignedMemberId.endsWith('0002'), `Expected retry to assign 0002, got ${assignedMemberId}`);
    const issuedYear = new Date(approveJson.issuedAt).getUTCFullYear();
    const expiryYear = new Date(approveJson.expiresAt).getUTCFullYear();
    assert.equal(expiryYear - issuedYear, 10);

    // Regenerate card PDF
    const regenFd = new FormData();
    regenFd.append('pdfFile', new Blob([TINY_PDF], { type: 'application/pdf' }), 'card.pdf');
    regenFd.append('sendEmail', 'true');
    regenFd.append('asyncEmail', 'false');
    const regenRes = await fetch(`${appUrl}/api/admin/applications/${memberDbId}/regenerate-card`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: regenFd,
    });
    const regenJson = await regenRes.json();
    assert.equal(regenRes.status, 200);
    assert.equal(regenJson.emailSent, false); // blank GMAIL_USER
    const targetRow = dbRows.find((r) => r.id === memberDbId);
    assert.equal(targetRow.email_status, 'failed');

    // Public verify
    const verifyRes = await fetch(`${appUrl}/api/public/verify?id=${assignedMemberId}`);
    const verifyJson = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyJson.member.card_status, 'Active');
    assert.equal(verifyJson.member.email, undefined);

    // Renewal workflow: bad member -> 404, upload + submit -> 200, duplicate -> 409, reject -> resubmit -> deactivate -> admin renew -> verify Active
    assert.equal(
      (
        await fetch(`${appUrl}/api/applications/renew`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'CF269999',
            plan: '1_year',
            paymentScreenshotPath: 'CF269999-renew-1/payment.jpg',
          }),
        })
      ).status,
      404
    );

    const renewPath1 = `${assignedMemberId}-renew-1/payment.jpg`;
    const renewFd1 = new FormData();
    renewFd1.append('bucket', 'payment-screenshots');
    renewFd1.append('path', renewPath1);
    renewFd1.append('file', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'payment.jpg');
    assert.equal((await fetch(`${appUrl}/api/applications/upload`, { method: 'POST', body: renewFd1 })).status, 200);

    const submitRenew1 = await fetch(`${appUrl}/api/applications/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: assignedMemberId,
        plan: '1_year',
        paymentScreenshotPath: renewPath1,
      }),
    });
    assert.equal(submitRenew1.status, 200);

    // Duplicate while pending -> 409
    assert.equal(
      (
        await fetch(`${appUrl}/api/applications/renew`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: assignedMemberId,
            plan: '1_year',
            paymentScreenshotPath: renewPath1,
          }),
        })
      ).status,
      409
    );

    // Admin rejects renewal screenshot -> preserves existing active member_id & marks renewal_status rejected
    const rejectRenewRes = await fetch(`${appUrl}/api/admin/applications/${memberDbId}/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'reject', rejectionReason: 'Renewal UTR unclear' }),
    });
    assert.equal(rejectRenewRes.status, 200);
    assert.equal(dbRows.find((r) => r.id === memberDbId).renewal_status, 'rejected');

    // Member uploads new renewal screenshot
    const renewPath2 = `${assignedMemberId}-renew-2/payment.jpg`;
    const renewFd2 = new FormData();
    renewFd2.append('bucket', 'payment-screenshots');
    renewFd2.append('path', renewPath2);
    renewFd2.append('file', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'payment.jpg');
    assert.equal((await fetch(`${appUrl}/api/applications/upload`, { method: 'POST', body: renewFd2 })).status, 200);

    assert.equal(
      (
        await fetch(`${appUrl}/api/applications/renew`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: assignedMemberId,
            plan: '1_year',
            paymentScreenshotPath: renewPath2,
          }),
        })
      ).status,
      200
    );

    // Simulate member marked inactive before admin approves renewal -> verify Revoked -> admin approves renewal -> reactivates to Active
    dbRows.find((r) => r.id === memberDbId).status = 'inactive';
    const revokedCheck = await (await fetch(`${appUrl}/api/public/verify?id=${assignedMemberId}`)).json();
    assert.equal(revokedCheck.member.card_status, 'Revoked');

    const approveRenewRes = await fetch(`${appUrl}/api/admin/applications/${memberDbId}/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'approve', plan: '1_year' }),
    });
    const approveRenewJson = await approveRenewRes.json();
    assert.equal(approveRenewRes.status, 200, JSON.stringify(approveRenewJson));
    assert.equal(approveRenewJson.renewalCount, 1);
    assert.equal(approveRenewJson.durationYears, 1);
    assert.equal(approveRenewJson.paymentAmount, 250);

    const reactivatedCheck = await (await fetch(`${appUrl}/api/public/verify?id=${assignedMemberId}`)).json();
    assert.equal(reactivatedCheck.member.card_status, 'Active');

    // Delete & logout
    assert.equal(
      (
        await fetch(`${appUrl}/api/admin/applications/${memberDbId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status,
      200
    );
    assert.equal(storageObjects.has(`cards/${assignedMemberId}/card.pdf`), false);
    assert.equal((await fetch(`${appUrl}/api/admin/auth/logout`, { method: 'POST' })).status, 200);
  });
});
