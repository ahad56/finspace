import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '',
  });
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    const { subscription } = await req.json();

    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return NextResponse.json({ error: 'Valid push subscription required.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const subHash = crypto
      .createHash('sha256')
      .update(String(subscription.endpoint))
      .digest('hex')
      .slice(0, 32);

    await adminDb.doc(`push_subscriptions/${subHash}`).set({
      id: subHash,
      userId: actor.uid,
      semesterId: actor.currentSemesterId || 'ALL',
      subscription,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Subscription failed.';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 400 });
  }
}
