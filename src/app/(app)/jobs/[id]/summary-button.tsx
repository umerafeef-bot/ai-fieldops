'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, FileText } from 'lucide-react';

type SummaryOutput = {
  summary: string;
  customerFacing: string;
  followUpRequired?: boolean;
  followUpReason?: string;
  confidence?: number;
};

type SummaryResult = {
  analysisId: string;
  output: SummaryOutput;
};

type ApiResponse = {
  ok: boolean;
  data?: SummaryResult;
  error?: { message: string };
};

type Props = {
  jobId: string;
  notes?: string[];
  parts?: string[];
  resolutionNotes?: string;
};

export function SummaryButton({ jobId, notes, parts, resolutionNotes }: Props) {
  const [loading, setLoading] = React.useState(false);
  const [result, setResult] = React.useState<SummaryResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  async function handleSummary() {
    setLoading(true);
    setError(null);
    setOpen(true);
    try {
      const res = await fetch(`/api/ai/jobs/${jobId}/summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, notes, parts, resolutionNotes }),
      });
      const data = (await res.json()) as ApiResponse;
      if (data.ok) {
        setResult(data.data ?? null);
      } else {
        setError(data.error?.message || 'Summary failed.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => void handleSummary()} disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
        Generate summary
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>AI Job Summary</DialogTitle>
          </DialogHeader>
          {loading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-sm text-muted-foreground">Generating summary...</span>
            </div>
          )}
          {error && (
            <div className="rounded-md border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive">
              {error}
            </div>
          )}
          {result && (
            <div className="flex flex-col gap-4">
              {result.output.confidence != null && (
                <Badge variant="info">{Math.round(result.output.confidence * 100)}% confidence</Badge>
              )}

              <Card>
                <CardHeader>
                  <CardTitle>Internal summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="whitespace-pre-wrap text-sm">{result.output.summary}</p>
                </CardContent>
              </Card>

              <Card className="border-success/25 bg-success/5">
                <CardHeader>
                  <CardTitle className="text-success">Customer-facing report</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="whitespace-pre-wrap text-sm">{result.output.customerFacing}</p>
                </CardContent>
              </Card>

              {result.output.followUpRequired && (
                <div className="rounded-md border border-warning/30 bg-warning/10 p-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="warning">Follow-up required</Badge>
                  </div>
                  {result.output.followUpReason && (
                    <p className="mt-2 text-sm text-muted-foreground">{result.output.followUpReason}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
