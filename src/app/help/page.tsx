'use client';

import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { HelpCircle, LifeBuoy, Send } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Card } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

const FAQS = [
  {
    q: 'How do I access my Tour Fund records?',
    a: 'Open "Tour Fund" from the sidebar or mobile bottom menu. It is linked directly to your existing FinSpace Student account—no separate login is required.',
  },
  {
    q: 'Why is my account showing Pending?',
    a: 'New student registrations require verification and approval by FinSpace Super Admin before academic modules unlock.',
  },
  {
    q: 'Can I edit my Student ID or Attendance?',
    a: 'No. Student ID, official attendance, examination results, and Tour Fund transactions are protected for academic and financial integrity.',
  },
];

export default function HelpPage() {
  const { firebaseUser, profile } = useAuth();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState('');

  const sendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    await addDoc(collection(db, 'support_tickets'), {
      userId: firebaseUser.uid,
      studentId: profile.studentId,
      fullName: profile.fullName,
      subject: subject.trim(),
      message: message.trim(),
      status: 'open',
      createdAt: serverTimestamp(),
    });
    setSubject('');
    setMessage('');
    setSent('Your support message has been submitted to FinSpace Admin.');
  };

  return (
    <AppShell title="Help Center">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <HelpCircle size={18} className="text-[#0A2259]" />
            <h2 className="text-sm font-bold text-[#0A2259]">Frequently Asked Questions</h2>
          </div>
          <div className="space-y-3">
            {FAQS.map((f, idx) => (
              <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                <p className="text-xs font-bold text-[#0A2259]">{f.q}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <LifeBuoy size={18} className="text-[#0B5ED7]" />
            <h2 className="text-sm font-bold text-[#0A2259]">Report a Problem / Contact Admin</h2>
          </div>
          <form onSubmit={sendTicket} className="space-y-3">
            <input required placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            <textarea required rows={4} placeholder="Describe the issue or feedback..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            {sent && <p className="text-xs font-medium text-emerald-700">{sent}</p>}
            <button className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
              <Send size={13} /> Submit Support Ticket
            </button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
