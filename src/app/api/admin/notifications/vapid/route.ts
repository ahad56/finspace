import { NextRequest, NextResponse } from 'next/server';
import webPush from 'web-push';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);

    if (actor.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'Only Super Admin can generate VAPID keys.' },
        { status: 403 }
      );
    }

    const keys = webPush.generateVAPIDKeys();

    return NextResponse.json(
      {
        ok: true,
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
        message: 'New VAPID key pair generated. Save both keys in Vercel.',
      },
      {
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'VAPID generation failed.';

    return NextResponse.json(
      { error: message },
      { status: 400 }
    );
  }
}
