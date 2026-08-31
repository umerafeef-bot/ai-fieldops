'use client';

import * as React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Send, Sparkles, User, Bot } from 'lucide-react';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  dataPoints?: string[];
  confidence?: number;
  suggestedFollowUp?: string;
  timestamp: Date;
};

type ApiOutput = {
  answer: string;
  dataPoints?: string[];
  confidence?: number;
  suggestedFollowUp?: string;
};

type ApiResponse = {
  ok: boolean;
  data?: { output?: { answer: string } };
  error?: { message: string };
};

const SUGGESTED_QUESTIONS = [
  'What are the most common complaint categories this month?',
  'Which technician has the highest completion rate?',
  'What is our average response time for urgent requests?',
  'Why are some requests taking longer to resolve?',
  'What parts are most frequently used?',
];

function tryParseJson(s: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(s);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : { answer: s };
  } catch {
    return { answer: s };
  }
}

export function BusinessAnalystChat() {
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [input, setInput] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function handleSubmit(question?: string) {
    const q = question || input.trim();
    if (!q || loading) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/business-analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const data = (await res.json()) as ApiResponse;

      if (data.ok && data.data?.output) {
        const rawAnswer = data.data.output.answer;
        const output: ApiOutput = typeof rawAnswer === 'string'
          ? tryParseJson(rawAnswer) as ApiOutput
          : rawAnswer;

        const assistantMessage: Message = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: output.answer || JSON.stringify(output),
          dataPoints: output.dataPoints,
          confidence: output.confidence,
          suggestedFollowUp: output.suggestedFollowUp,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        const errorMsg: Message = {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: data.error?.message || 'Analysis failed. Please try again.',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, errorMsg]);
      }
    } catch {
      const errorMsg: Message = {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: 'Network error. Please try again.',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Chat Area */}
      <Card className="flex flex-1 flex-col">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            Business Analyst AI
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-4">
          {messages.length === 0 && !loading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-6 py-12">
              <div className="flex size-12 items-center justify-center rounded-full bg-primary/10">
                <Bot className="size-6 text-primary" />
              </div>
              <div className="flex flex-col items-center gap-2 text-center">
                <p className="text-sm font-medium">Ask about your operations</p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Ask questions about your field service data — technician performance,
                  request trends, SLA metrics, and more.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <Button
                    key={q}
                    variant="outline"
                    size="sm"
                    className="h-auto max-w-[200px] whitespace-normal text-left text-xs"
                    onClick={() => void handleSubmit(q)}
                  >
                    {q}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <Bot className="size-4 text-primary" />
                    </div>
                  )}
                  <div
                    className={`max-w-[80%] rounded-lg p-3 ${
                      msg.role === 'user'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted'
                    }`}
                  >
                    <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                    {msg.dataPoints && msg.dataPoints.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {msg.dataPoints.map((dp) => (
                          <Badge key={dp} variant="outline" className="text-xs">
                            {dp}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {msg.confidence != null && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {Math.round(msg.confidence * 100)}% confidence
                      </p>
                    )}
                    {msg.suggestedFollowUp && (
                      <Button
                        variant="link"
                        size="sm"
                        className="mt-2 h-auto p-0 text-xs"
                        onClick={() => void handleSubmit(msg.suggestedFollowUp)}
                      >
                        Follow up: {msg.suggestedFollowUp}
                      </Button>
                    )}
                  </div>
                  {msg.role === 'user' && (
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
                      <User className="size-4 text-muted-foreground" />
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="flex gap-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <Bot className="size-4 text-primary" />
                  </div>
                  <div className="rounded-lg bg-muted p-3">
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Input */}
      <div className="flex gap-2">
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your operational data..."
          className="min-h-[44px] resize-none"
          rows={1}
          disabled={loading}
        />
        <Button
          onClick={() => void handleSubmit()}
          disabled={!input.trim() || loading}
          size="icon"
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        </Button>
      </div>
    </div>
  );
}
