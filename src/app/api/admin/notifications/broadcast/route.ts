import { NextRequest, NextResponse } from 'next/server';
import webPush from 'web-push';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function formatTime12h(t: string): string {
  const [hStr, mStr] = t.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h) || !mStr) return t;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    if (actor.role !== 'super_admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
    const priv = process.env.VAPID_PRIVATE_KEY || '';
    const configured = Boolean(pub && priv);

    if (configured) {
      return NextResponse.json({ configured: true, publicKey: pub });
    }

    // Generate keys on server so mobile-only Admin can copy into Vercel without CLI
    const generated = webPush.generateVAPIDKeys();
    return NextResponse.json({
      configured: false,
      generatedPublicKey: generated.publicKey,
      generatedPrivateKey: generated.privateKey,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    if (actor.role !== 'super_admin') {
      return NextResponse.json({ error: 'Only Super Admin can send broadcast alerts.' }, { status: 403 });
    }

    const { mode, semesterId = 'ALL', targetDay = 'tomorrow', title, message } = await req.json();
    const adminDb = getAdminDb();

    const pubKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
    const privKey = process.env.VAPID_PRIVATE_KEY || '';
    const pushReady = Boolean(pubKey && privKey);

    if (pushReady) {
      webPush.setVapidDetails('mailto:admin@finspace.app', pubKey, privKey);
    }

    // Determine active recipients
    const usersSnap = await adminDb.collection('users').where('status', '==', 'active').get();
    const activeUsers = usersSnap.docs
      .map((d) => d.data())
      .filter((u) => u.role !== 'super_admin' && (semesterId === 'ALL' || u.currentSemesterId === semesterId));

    // Fetch all push subscriptions
    const subsSnap = await adminDb.collection('push_subscriptions').get();
    const subsByUser = new Map<string, { docId: string; sub: webPush.PushSubscription }[]>();
    subsSnap.docs.forEach((d) => {
      const data = d.data();
      const list = subsByUser.get(data.userId) ?? [];
      list.push({ docId: d.id, sub: data.subscription as webPush.PushSubscription });
      subsByUser.set(data.userId, list);
    });

    let inAppCount = 0;
    let pushSent = 0;
    let pushFailed = 0;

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

      if (!pushReady) return;
      const userSubs = subsByUser.get(userId) ?? [];
      for (const item of userSubs) {
        try {
          await webPush.sendNotification(
            item.sub,
            JSON.stringify({ title: notifTitle, body: notifBody, url: link })
          );
          pushSent++;
        } catch (err: unknown) {
          pushFailed++;
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await adminDb.doc(`push_subscriptions/${item.docId}`).delete().catch(() => null);
          }
        }
      }
    };

    if (mode === 'class_reminder') {
      // Calculate Bangladesh Time (UTC+6) day
      const bdNow = new Date(Date.now() + 6 * 3600_000);
      const dayIdx = (bdNow.getUTCDay() + (targetDay === 'tomorrow' ? 1 : 0)) % 7;
      const dayName = JS_DAYS[dayIdx];
      const dayLabel = targetDay === 'tomorrow' ? `Tomorrow (${dayName})` : `Today (${dayName})`;

      const routineSnap = await adminDb.collection('routines').where('day', '==', dayName).get();
      const allSlots = routineSnap.docs
        .map((d) => d.data())
        .filter((r) => r.status !== 'cancelled')
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));

      for (const u of activeUsers) {
        const userSlots = allSlots.filter((s) => s.semesterId === u.currentSemesterId);
        if (userSlots.length === 0) continue;

        const summary = userSlots
          .map((s) => `${s.courseName} (${formatTime12h(s.startTime)}, Rm ${s.room})`)
          .join(' • ');

        await sendToUser(
          u.uid,
          `📚 Class Reminder — ${dayLabel}`,
          summary,
          'routine',
          '/routine'
        );
      }
    } else if (mode === 'tour_due_reminder') {
      const duesSnap = await adminDb
        .collection('tour_dues')
        .where('status', 'in', ['due', 'partial'])
        .get();

      const dueMap = new Map<string, { remaining: number; months: string[] }>();
      duesSnap.docs.forEach((d) => {
        const due = d.data();
        if ((due.remainingAmount ?? 0) <= 0) return;
        const curr = dueMap.get(due.userId) ?? { remaining: 0, months: [] };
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
          `You have ৳${info.remaining.toLocaleString()} due across ${info.months.join(', ')}. Please clear your Tour Fund contribution.`,
          'tour_fund',
          '/tour-fund'
        );
      }
    } else if (mode === 'custom') {
      if (!title?.trim() || !message?.trim()) {
        return NextResponse.json({ error: 'Title and message are required.' }, { status: 400 });
      }
      for (const u of activeUsers) {
        await sendToUser(u.uid, title.trim(), message.trim(), 'system', '/notifications');
      }
    } else {
      return NextResponse.json({ error: 'Invalid broadcast mode.' }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      pushReady,
      inAppCount,
      pushSent,
      pushFailed,
      subscribedDevices: subsSnap.size,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Broadcast failed.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
