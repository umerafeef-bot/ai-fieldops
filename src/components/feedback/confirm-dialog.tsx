'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Confirmation before an action that is hard to undo.
 *
 * The confirm button repeats the verb — "Cancel job", not "Confirm" — so a user who
 * reads only the buttons still knows what is about to happen. The dismiss button
 * never says "Cancel" when the action itself is a cancellation; that ambiguity is
 * how people cancel the wrong thing.
 *
 * `onConfirm` may be async: the dialog stays open with the button in a loading state
 * until it settles, and closes only on success, so a failed request leaves the user
 * where they were with their intent intact.
 */
export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** Imperative and specific: "Cancel job", "Remove technician", "Reassign". */
  confirmLabel: string;
  dismissLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  dismissLabel = 'Keep as is',
  destructive = false,
  onConfirm,
}: ConfirmDialogProps): React.JSX.Element {
  const [pending, setPending] = React.useState(false);

  async function handleConfirm(): Promise<void> {
    setPending(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Refuse to close mid-flight: the action is already in progress and closing
        // would leave the user unsure whether it happened.
        if (pending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="tablet:max-w-md" hideClose>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
            disabled={pending}
          >
            {dismissLabel}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            onClick={() => {
              void handleConfirm();
            }}
            loading={pending}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
