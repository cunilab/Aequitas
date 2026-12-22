'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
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
import { api, ApiError } from '@/lib/api';
import { apiErrorText } from '@/lib/api-errors';
import { GuardedButton } from './kit';
import { useTranslations } from 'next-intl';

/**
 * A guarded button that asks before an irreversible step (post, lock, void, settle).
 * With `needReason`, the dialog requires a written reason, as the audit trail stores it.
 * With `stepUp`, it asks for the account password via POST /api/step-up. MFA is deferred.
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
  problem,
  children,
  variant = 'default',
  className,
}: {
  allowed: { ok: boolean; reason?: string };
  label: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Receives the written reason when `needReason` is set. */
  onConfirm: (reason: string) => void;
  needReason?: boolean;
  stepUp?: boolean;
  /** Why the dialog's own content cannot be confirmed yet; shown on an attempt. */
  problem?: string | null;
  /** Extra dialog content (a preview or a diff) shown above the reason. */
  children?: ReactNode;
  variant?: 'default' | 'outline' | 'destructive' | 'secondary';
  className?: string;
}) {
  const t = useTranslations();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [tried, setTried] = useState(false);
  const missing = needReason && reason.trim().length < 5;
  const missingPassword = stepUp && password.length === 0;
  const uid = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const confirm = async () => {
    setTried(true);
    if (problem) return;
    if (missing) return reasonRef.current?.focus();
    if (missingPassword) return passwordRef.current?.focus();
    if (stepUp) {
      setPending(true);
      setErrorText(null);
      try {
        await api('/api/step-up', { method: 'POST', body: JSON.stringify({ password }) });
      } catch (error) {
        setPending(false);
        setErrorText(error instanceof ApiError ? error.message : apiErrorText('unavailable'));
        return;
      }
      setPending(false);
    }
    setOpen(false);
    onConfirm(reason.trim());
  };

  return (
    <>
      <GuardedButton allowed={allowed} variant={variant} className={className} onClick={() => { setTried(false); setPassword(''); setErrorText(null); setReason(''); setOpen(true); }}>
        {label}
      </GuardedButton>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          {children}
          {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          {needReason && (
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-reason`} className="text-sm font-medium">{t('confirm.reasonRecordedAuditTrail')}</label>
              <Textarea
                ref={reasonRef}
                id={`${uid}-reason`}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={tried && missing ? true : undefined}
                required
                aria-describedby={`${uid}-reason-hint`}
                className="bg-card"
              />
              <p id={`${uid}-reason-hint`} className={tried && missing ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={tried && missing ? "alert" : undefined}>{t('confirm.writeReasonLeast5Characters')}</p>
            </div>
          )}
          {stepUp && (
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-password`} className="text-sm font-medium">{t('confirm.enterYourPassword')}</label>
              <Input
                ref={passwordRef}
                id={`${uid}-password`}
                type="password"
                autoComplete="current-password"
                aria-describedby={`${uid}-password-hint`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={tried && (missingPassword || errorText) ? true : undefined}
                className="block h-9 bg-card"
              />
              <p id={`${uid}-password-hint`} className="text-xs text-muted-foreground">
                {errorText ? <span className="text-destructive">{errorText}</span> : tried && missingPassword ? <span className="text-destructive">{t('confirm.enterThePassword')}</span> : t('confirm.thisStepAsksYourAccount')}
              </p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{t('confirm.cancel')}</AlertDialogCancel>
            <Button
              variant={variant === 'destructive' ? 'destructive' : 'default'}
              disabled={pending}
              onClick={() => void confirm()}
            >
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
