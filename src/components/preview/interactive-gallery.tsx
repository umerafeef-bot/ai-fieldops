'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { Inbox, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { PRIORITY_META, PRIORITY_ORDER } from '@/lib/domain/priority';

/**
 * The half of the design-system reference that needs event handlers.
 *
 * Split out as a client component so the preview page itself can stay on the server:
 * the interactive surfaces are a small minority of what is on that page, and there is
 * no reason to ship the whole gallery to the browser to make one switch work.
 *
 * Every control here is wired to something observable — the confirm dialog really
 * waits, the retry really re-runs — because a gallery of inert controls proves the
 * styling and nothing about the behaviour.
 */
export function InteractiveGallery(): React.JSX.Element {
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [notifyByEmail, setNotifyByEmail] = React.useState(true);
  const [attempt, setAttempt] = React.useState(1);

  async function cancelJob(): Promise<void> {
    // Stands in for the round trip, so the dialog's in-flight behaviour is visible:
    // it disables its own dismiss and refuses to close until the work settles.
    await new Promise((resolve) => setTimeout(resolve, 900));
    toast.success('Job cancelled', { description: 'JOB-4417 · Brayford Estates, Tower 2' });
  }

  return (
    <div className="grid gap-4 laptop:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Form controls</CardTitle>
          <CardDescription>
            Inputs use a 16px font below 1024px so iOS does not zoom the page on focus.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preview-summary">What is happening?</Label>
            <Input id="preview-summary" placeholder="Cold room not holding temperature" />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preview-priority">Priority</Label>
            <Select defaultValue="NORMAL">
              <SelectTrigger id="preview-priority">
                <SelectValue placeholder="Choose a priority" />
              </SelectTrigger>
              <SelectContent>
                {PRIORITY_ORDER.map((priority) => (
                  <SelectItem key={priority} value={priority}>
                    {PRIORITY_META[priority].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{PRIORITY_META.NORMAL.description}</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preview-detail" optional>
              Anything else the technician should know
            </Label>
            <Textarea
              id="preview-detail"
              rows={3}
              placeholder="Access is through the loading bay; ask for Dev at the desk."
            />
          </div>

          <div className="flex items-start gap-2.5">
            <Checkbox id="preview-access" defaultChecked />
            <Label htmlFor="preview-access" className="text-sm font-normal leading-snug">
              Someone will be on site to give access
            </Label>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-md border border-border p-3">
            <Label htmlFor="preview-notify" className="font-normal leading-snug">
              Email me when the job is scheduled
            </Label>
            <Switch
              id="preview-notify"
              checked={notifyByEmail}
              onCheckedChange={setNotifyByEmail}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Actions and confirmation</CardTitle>
            <CardDescription>
              Destructive confirmations repeat the verb, so the button says what it does rather
              than “Confirm”.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() =>
                toast.success('Request submitted', { description: 'Reference SR-2844' })
              }
            >
              Submit request
            </Button>
            <Button variant="outline" onClick={() => toast('Draft saved')}>
              Save draft
            </Button>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
              Cancel job
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                toast.error('Could not reach the server', {
                  description: 'Reference req_8f1c42 · try again in a moment',
                })
              }
            >
              Show a failure
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Empty is not the same as filtered</CardTitle>
            <CardDescription>
              Two situations with two different fixes, so never one shared message.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <EmptyState
              compact
              icon={Inbox}
              title="No open requests"
              description="New requests from your customers will appear here as they arrive."
              action={
                <Button size="sm" variant="outline">
                  Raise one yourself
                </Button>
              }
            />
            <EmptyState
              compact
              icon={SearchX}
              title="No requests match these filters"
              description="Critical priority, unassigned, last 24 hours."
              action={
                <Button size="sm" variant="ghost">
                  Clear filters
                </Button>
              }
            />
          </CardContent>
        </Card>

        <ErrorState
          compact
          title="The queue did not load"
          description={`Attempt ${attempt}. The problem has been recorded; retrying usually clears it.`}
          requestId="req_8f1c42d0"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive
        title="Cancel this job?"
        description="JOB-4417 at Brayford Estates, Tower 2. Marco Silva is already on the way and will be notified."
        confirmLabel="Cancel job"
        dismissLabel="Keep the job"
        onConfirm={cancelJob}
      />
    </div>
  );
}
