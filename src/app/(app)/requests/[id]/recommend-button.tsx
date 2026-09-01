'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Users } from 'lucide-react';

type Candidate = {
  technicianId: string;
  rank: number;
  score: number;
  reasons: string[];
};

type RecommendOutput = {
  candidates: Candidate[];
  recommendedTechnicianId?: string;
  reasoning?: string;
  answer?: string;
};

type RecommendResult = {
  analysisId: string;
  output: RecommendOutput;
};

type ApiResponse = {
  ok: boolean;
  data?: RecommendResult;
  error?: { message: string };
};

type Props = {
  requestId: string;
  category?: string | null;
  requiredSkills?: string[];
  estimatedDurationMinutes?: number | null;
};

export function RecommendTechnicianButton({ requestId, category, requiredSkills, estimatedDurationMinutes }: Props) {
  const [loading, setLoading] = React.useState(false);
  const [result, setResult] = React.useState<RecommendResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  async function handleRecommend() {
    setLoading(true);
    setError(null);
    setOpen(true);
    try {
      const res = await fetch(`/api/ai/requests/${requestId}/recommend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceRequestId: requestId,
          category: category ?? undefined,
          requiredSkills: requiredSkills ?? undefined,
          estimatedDurationMinutes: estimatedDurationMinutes ?? undefined,
        }),
      });
      const data = (await res.json()) as ApiResponse;
      if (data.ok) {
        setResult(data.data ?? null);
      } else {
        setError(data.error?.message || 'Recommendation failed.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => void handleRecommend()} disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Users className="size-4" />}
        Recommend technician
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>AI Technician Recommendation</DialogTitle>
          </DialogHeader>
          {loading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-sm text-muted-foreground">Finding best match...</span>
            </div>
          )}
          {error && (
            <div className="rounded-md border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive">
              {error}
            </div>
          )}
          {result && (
            <div className="flex flex-col gap-4">
              {result.output.reasoning && (
                <p className="text-sm text-muted-foreground">{result.output.reasoning}</p>
              )}

              {result.output.candidates.length === 0 ? (
                <div className="flex flex-col gap-2">
                  {result.output.answer && (
                    <pre className="whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{result.output.answer}</pre>
                  )}
                  {!result.output.answer && (
                    <p className="text-sm text-muted-foreground">No suitable technicians found.</p>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {result.output.candidates.map((candidate) => (
                    <div
                      key={candidate.technicianId}
                      className={`rounded-md border p-3 ${
                        candidate.technicianId === result.output.recommendedTechnicianId
                          ? 'border-success/50 bg-success/5'
                          : 'border-border'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant={candidate.technicianId === result.output.recommendedTechnicianId ? 'success' : 'neutral'}>
                          #{candidate.rank}
                        </Badge>
                        <span className="text-sm font-medium">{candidate.technicianId}</span>
                        <Badge variant="info">{Math.round(candidate.score * 100)}% match</Badge>
                      </div>
                      {candidate.reasons.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {candidate.reasons.map((reason) => (
                            <span key={reason} className="text-xs text-muted-foreground">
                              {reason}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
