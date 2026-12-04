'use client';

import { useState, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { GuardedButton } from './kit';

/**
 * A guarded button that asks before an irreversible step (post, lock, void, settle).
 * With `needReason`, the dialog requires a written reason, as the audit trail stores it.
 */
export function ConfirmAction({
  allowed,
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  needReason,
  variant = 'default',
  className,
}: {
  allowed: { ok: boolean; reason?: string };
  label: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  needReason?: boolean;
  variant?: 'default' | 'outline' | 'destructive' | 'secondary';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const missing = needReason && reason.trim().length < 5;

  return (
    <>
      <GuardedButton allowed={allowed} variant={variant} className={className} onClick={() => { setTried(false); setOpen(true); }}>
        {label}
      </GuardedButton>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          {needReason && (
            <div className="space-y-1.5">
              <label htmlFor="alasan-konfirmasi" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
              <Textarea
                id="alasan-konfirmasi"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={tried && missing ? true : undefined}
                className="bg-card"
              />
              {tried && missing && <p className="text-xs text-destructive">Tulis alasan minimal 5 karakter.</p>}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <Button
              variant={variant === 'destructive' ? 'destructive' : 'default'}
              onClick={() => {
                setTried(true);
                if (missing) return;
                setOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
