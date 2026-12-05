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
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { GuardedButton } from './kit';

/**
 * A guarded button that asks before an irreversible step (post, lock, void, settle).
 * With `needReason`, the dialog requires a written reason, as the audit trail stores it.
 * With `stepUp`, it also asks for a fresh authenticator code (D-32: consent, transfer, full export).
 */
export function ConfirmAction({
  allowed,
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  needReason,
  stepUp,
  children,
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
  stepUp?: boolean;
  /** Extra dialog content (a preview or a diff) shown above the reason. */
  children?: ReactNode;
  variant?: 'default' | 'outline' | 'destructive' | 'secondary';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const missing = needReason && reason.trim().length < 5;
  const badCode = stepUp && !/^\d{6}$/.test(code);

  return (
    <>
      <GuardedButton allowed={allowed} variant={variant} className={className} onClick={() => { setTried(false); setCode(''); setOpen(true); }}>
        {label}
      </GuardedButton>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          {children}
          {needReason && (
            <div className="space-y-1.5">
              <label htmlFor="confirm-reason" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
              <Textarea
                id="confirm-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={tried && missing ? true : undefined}
                className="bg-card"
              />
              {tried && missing && <p className="text-xs text-destructive">Tulis alasan minimal 5 karakter.</p>}
            </div>
          )}
          {stepUp && (
            <div className="space-y-1.5">
              <label htmlFor="confirm-code" className="text-sm font-medium">Kode autentikator (6 digit)</label>
              <Input
                id="confirm-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                aria-invalid={tried && badCode ? true : undefined}
                className="num block h-9 w-40 bg-card tracking-[0.3em]"
              />
              <p className="text-xs text-muted-foreground">{tried && badCode ? <span className="text-destructive">Masukkan 6 digit dari aplikasi autentikator.</span> : 'Langkah ini memerlukan konfirmasi MFA ulang.'}</p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <Button
              variant={variant === 'destructive' ? 'destructive' : 'default'}
              onClick={() => {
                setTried(true);
                if (missing || badCode) return;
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
