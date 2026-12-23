import { NextRequest, NextResponse } from 'next/server';
import webPush from 'web-push';
import { createECDH } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const JS_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const VAPID_CONFIG_PATH = 'system_config/vapid';

interface VapidPair {
  publicKey: string;
  privateKey: string;
}

function formatTime12h(t: string): string {
  const [hStr, mStr] = t.split(':');
  const h = Number(hStr);

  if (!Number.isFinite(h) || !mStr) return t;

  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;

  return `${h12}:${mStr} ${suffix}`;
}

// Remove accidental spaces and Base64 padding "=".
function cleanVapidKey(value: string): string {
  return value.trim().replace(/\s/g, '').replace(/^=+|=+$/g, '');
}

// Validate format, key length and whether the public/private keys match.
function validateVapidPair(
  publicKey: string,
  privateKey: string
): boolean {
  try {
    const pub = cleanVapidKey(publicKey);
    const priv = cleanVapidKey(privateKey);

    if (!/^[A-Za-z0-9_-]+$/.test(pub)) return false;
    if (!/^[A-Za-z0-9_-]+$/.test(priv)) return false;

    const publicBuffer = Buffer.from(pub, 'base64url');
    const privateBuffer = Buffer.from(priv, 'base64url');

    // VAPID public key: 65 bytes, uncompressed P-256 point.
    // VAPID private key: 32 bytes.
    if (publicBuffer.length !== 65 || publicBuffer[0] !== 4) {
      return false;
    }

    if (privateBuffer.length !== 32) {
      return false;
    }

    // Derive the public key from the private key and compare.
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(privateBuffer);

    const derivedPublicKey = ecdh.getPublicKey();

    if (!derivedPublicKey.equals(publicBuffer)) {
      return false;
    }

    // Let web-push perform its own validation too.
    webPush.setVapidDetails(
      'mailto:admin@finspace.app',
      pub,
      priv
    );

    return true;
  } catch {
    return false;
  }
}

// Read Vercel environment keys.
function getEnvironmentKeys(): VapidPair {
  return {
    publicKey: cleanVapidKey(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''
    ),
    privateKey: cleanVapidKey(
      process.env.VAPID_PRIVATE_KEY || ''
    ),
  };
}

// Generate a stable key pair and save it in Firestore.
// It will not generate a different pair on every page refresh.
async function getOrCreateSavedVapidPair(): Promise<VapidPair> {
  const adminDb = getAdminDb();
  const configRef = adminDb.doc(VAPID_CONFIG_PATH);

  const generated = webPush.generateVAPIDKeys();

  const pair = await adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(configRef);

    if (snapshot.exists) {
      const data = snapshot.data();

      if (data?.publicKey && data?.privateKey) {
        return {
          publicKey: String(data.publicKey),
          privateKey: String(data.privateKey),
        };
      }
    }

    const newPair = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
    };

    transaction.set(configRef, {
      ...newPair,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return newPair;
  });

  return pair;
}

// --------------------------------------------------
// GET: Admin VAPID Key Status
// --------------------------------------------------

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req);

    if (actor.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    const envKeys = getEnvironmentKeys();

    // Both keys must be valid and belong to the same pair.
    if (
      envKeys.publicKey &&
      envKeys.privateKey &&
      validateVapidPair(envKeys.publicKey, envKeys.privateKey)
    ) {
      return NextResponse.json({
        configured: true,
        publicKey: envKeys.publicKey,
      });
    }

    // Missing or invalid environment keys:
    // Return the same saved pair on every request.
    const savedPair = await getOrCreateSavedVapidPair();

    return NextResponse.json({
      configured: false,
      generatedPublicKey: savedPair.publicKey,
      generatedPrivateKey: savedPair.privateKey,
      message:
        'Add both generated keys to Vercel Environment Variables and redeploy.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed';

    return NextResponse.json(
      { error: msg },
      { status: 400 }
    );
  }
}

// --------------------------------------------------
// POST: Send Class, Tour Fund and Custom Notifications
// --------------------------------------------------

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);

    if (actor.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'Only Super Admin can send broadcast alerts.' },
        { status: 403 }
      );
    }

    const {
      mode,
      semesterId = 'ALL',
      targetDay = 'tomorrow',
      title,
      message,
    } = await req.json();

    const adminDb = getAdminDb();

    // Validate VAPID keys before attempting phone push.
    const vapidKeys = getEnvironmentKeys();

    const pushReady =
      Boolean(vapidKeys.publicKey && vapidKeys.privateKey) &&
      validateVapidPair(
        vapidKeys.publicKey,
        vapidKeys.privateKey
      );

    if (!pushReady) {
      return NextResponse.json(
        {
          error:
            'VAPID keys are missing, invalid, or do not match. Open Admin → Alerts & Push, copy the generated Public and Private keys into Vercel Environment Variables, then Redeploy.',
          pushReady: false,
        },
        { status: 400 }
      );
    }

    webPush.setVapidDetails(
      'mailto:admin@finspace.app',
      vapidKeys.publicKey,
      vapidKeys.privateKey
    );

    // Get active users.
    const usersSnap = await adminDb
      .collection('users')
      .where('status', '==', 'active')
      .get();

    const activeUsers = usersSnap.docs
      .map((d) => d.data())
      .filter(
        (u) =>
          u.role !== 'super_admin' &&
          (semesterId === 'ALL' ||
            u.currentSemesterId === semesterId)
      );

    // Get all saved push subscriptions.
    const subsSnap = await adminDb
      .collection('push_subscriptions')
      .get();

    const subsByUser = new Map<
      string,
      {
        docId: string;
        sub: webPush.PushSubscription;
      }[]
    >();

    subsSnap.docs.forEach((d) => {
      const data = d.data();

      if (!data.userId || !data.subscription) return;

      const list = subsByUser.get(data.userId) ?? [];

      list.push({
        docId: d.id,
        sub: data.subscription as webPush.PushSubscription,
      });

      subsByUser.set(data.userId, list);
    });

    let inAppCount = 0;
    let pushSent = 0;
    let pushFailed = 0;

    // Save in-app notification and send phone push.
    const sendToUser = async (
      userId: string,
      notifTitle: string,
      notifBody: string,
      category: string,
      link: string
    ) => {
      await adminDb.collection('notifications').add({
        userId,
        category,
        title: notifTitle,
        message: notifBody,
        link,
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      inAppCount++;

      const userSubs = subsByUser.get(userId) ?? [];

      for (const item of userSubs) {
        try {
          await webPush.sendNotification(
            item.sub,
            JSON.stringify({
              title: notifTitle,
              body: notifBody,
              url: link,
            })
          );

          pushSent++;
        } catch (err: unknown) {
          pushFailed++;

          const statusCode = (
            err as { statusCode?: number }
          )?.statusCode;

          // Remove expired subscriptions.
          if (statusCode === 404 || statusCode === 410) {
            await adminDb
              .doc(`push_subscriptions/${item.docId}`)
              .delete()
              .catch(() => null);
          }
        }
      }
    };

    // ----------------------------------------------
    // 1. CLASS ROUTINE REMINDER
    // ----------------------------------------------

    if (mode === 'class_reminder') {
      // Bangladesh time (UTC+6).
      const bdNow = new Date(Date.now() + 6 * 3600_000);

      const dayIdx =
        (bdNow.getUTCDay() +
          (targetDay === 'tomorrow' ? 1 : 0)) %
        7;

      const dayName = JS_DAYS[dayIdx];

      const dayLabel =
        targetDay === 'tomorrow'
          ? `Tomorrow (${dayName})`
          : `Today (${dayName})`;

      const routineSnap = await adminDb
        .collection('routines')
        .where('day', '==', dayName)
        .get();

      const allSlots = routineSnap.docs
        .map((d) => d.data())
        .filter((r) => r.status !== 'cancelled')
        .sort((a, b) =>
          String(a.startTime).localeCompare(
            String(b.startTime)
          )
        );

      for (const u of activeUsers) {
        const userSlots = allSlots.filter(
          (s) => s.semesterId === u.currentSemesterId
        );

        if (userSlots.length === 0) continue;

        const summary = userSlots
          .map(
            (s) =>
              `${s.courseName} (${formatTime12h(
                s.startTime
              )}, Rm ${s.room})`
          )
          .join(' • ');

        await sendToUser(
          u.uid,
          `📚 Class Reminder — ${dayLabel}`,
          summary,
          'routine',
          '/routine'
        );
      }
    }

    // ----------------------------------------------
    // 2. TOUR FUND DUE REMINDER
    // ----------------------------------------------

    else if (mode === 'tour_due_reminder') {
      const duesSnap = await adminDb
        .collection('tour_dues')
        .where('status', 'in', ['due', 'partial'])
        .get();

      const dueMap = new Map<
        string,
        {
          remaining: number;
          months: string[];
        }
      >();

      duesSnap.docs.forEach((d) => {
        const due = d.data();

        if ((due.remainingAmount ?? 0) <= 0) return;

        const curr = dueMap.get(due.userId) ?? {
          remaining: 0,
          months: [],
        };

        curr.remaining += due.remainingAmount;
        curr.months.push(due.month);

        dueMap.set(due.userId, curr);
      });

      for (const u of activeUsers) {
        const info = dueMap.get(u.uid);

        if (!info) continue;

        await sendToUser(
          u.uid,
          '💰 Tour Fund Due Reminder',
          `You have ৳${info.remaining.toLocaleString()} due across ${info.months.join(
            ', '
          )}. Please clear your Tour Fund contribution.`,
          'tour_fund',
          '/tour-fund'
        );
      }
    }

    // ----------------------------------------------
    // 3. CUSTOM BROADCAST
    // ----------------------------------------------

    else if (mode === 'custom') {
      if (!title?.trim() || !message?.trim()) {
        return NextResponse.json(
          { error: 'Title and message are required.' },
          { status: 400 }
        );
      }

      for (const u of activeUsers) {
        await sendToUser(
          u.uid,
          title.trim(),
          message.trim(),
          'system',
          '/notifications'
        );
      }
    }

    // ----------------------------------------------
    // INVALID MODE
    // ----------------------------------------------

    else {
      return NextResponse.json(
        { error: 'Invalid broadcast mode.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      pushReady: true,
      inAppCount,
      pushSent,
      pushFailed,
      subscribedDevices: subsSnap.size,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Broadcast failed.';

    return NextResponse.json(
      { error: msg },
      { status: 400 }
    );
  }
}
