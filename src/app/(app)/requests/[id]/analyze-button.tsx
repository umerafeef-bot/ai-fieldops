'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Sparkles } from 'lucide-react';

type AnalysisOutput = {
  category?: string;
  priority?: string;
  requiredSkills?: string[];
  estimatedDurationMinutes?: number;
  suggestedParts?: string[];
  confidence?: number;
  reasoning?: string;
  answer?: string;
};

type AnalysisResult = {
  analysisId: string;
  output: AnalysisOutput;
};

type ApiResponse = {
  ok: boolean;
  data?: AnalysisResult;
  error?: { message: string };
};

type Props = {
  requestId: string;
  title: string;
  description: string;
  customerName?: string;
};

export function AnalyzeRequestButton({ requestId, title, description, customerName }: Props) {
  const [loading, setLoading] = React.useState(false);
  const [result, setResult] = React.useState<AnalysisResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  async function handleAnalyze() {
    setLoading(true);
    setError(null);
    setOpen(true);
    try {
      const res = await fetch(`/api/ai/requests/${requestId}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description, customerName }),
      });
      const data = (await res.json()) as ApiResponse;
      if (data.ok) {
        setResult(data.data ?? null);
      } else {
        setError(data.error?.message || 'Analysis failed.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const hasStructuredFields = result?.output && (result.output.priority || result.output.category);

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => void handleAnalyze()} disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
        Analyze with AI
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>AI Complaint Analysis</DialogTitle>
          </DialogHeader>
          {loading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-sm text-muted-foreground">Analyzing...</span>
            </div>
          )}
          {error && (
            <div className="rounded-md border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive">
              {error}
            </div>
          )}
          {result && !loading && (
            <div className="flex flex-col gap-4">
              {hasStructuredFields && (
                <>
                  <div className="flex flex-wrap gap-2">
                    {result.output.priority && (
                      <Badge variant={result.output.priority === 'CRITICAL' || result.output.priority === 'URGENT' ? 'danger' : 'info'}>
                        {result.output.priority}
                      </Badge>
                    )}
                    {result.output.category && (
                      <Badge variant="outline">{result.output.category}</Badge>
                    )}
                    {result.output.confidence != null && (
                      <Badge variant="neutral">{Math.round(result.output.confidence * 100)}% confidence</Badge>
                    )}
                  </div>
                  {result.output.requiredSkills && result.output.requiredSkills.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-muted-foreground">Required skills</span>
                      <div className="flex flex-wrap gap-1">
                        {result.output.requiredSkills.map((skill) => (
                          <Badge key={skill} variant="info">{skill}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {result.output.estimatedDurationMinutes && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Est. duration:</span>
                      <span className="text-sm font-medium">{result.output.estimatedDurationMinutes} min</span>
                    </div>
                  )}
                  {result.output.reasoning && (
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-muted-foreground">Reasoning</span>
                      <p className="text-sm text-muted-foreground">{result.output.reasoning}</p>
                    </div>
                  )}
                </>
              )}
              {!hasStructuredFields && (
                <pre className="whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">
                  {result.output.answer
                    ? String(result.output.answer)
                    : JSON.stringify(result.output, null, 2)}
                </pre>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
