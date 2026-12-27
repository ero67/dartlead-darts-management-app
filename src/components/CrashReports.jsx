import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bug, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from './shared/EmptyState';
import { LoadingState } from './shared/LoadingState';
import { crashReportService } from '../services/crashReportService';

const KINDS = { render: 'Error screen shown', error: 'Script error', promise: 'Background error' };
const formatTime = (value) => new Date(value).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short' });

// Admin panel tab: crashes the app reported, newest first.
export function CrashReports() {
  const [reports, setReports] = useState(undefined);

  useEffect(() => {
    crashReportService.getReports()
      .then(setReports)
      .catch((error) => {
        console.error('Error loading the crash reports:', error);
        setReports(null);
      });
  }, []);

  const handleFixed = async (id) => {
    try {
      await crashReportService.deleteReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
    } catch (error) {
      toast.error(error.message || 'Could not remove the report');
    }
  };

  if (reports === undefined) return <LoadingState />;
  if (!reports) return <p className="text-sm text-destructive">Could not load the crash reports. Is the crash_reports migration applied?</p>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Crash reports</CardTitle>
        <CardDescription>
          Errors the app hit on people&apos;s devices, newest first. The same error in the same version is one row.
          Fixed removes the row; it comes back if the error happens again. Rows disappear by themselves after 90 days.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {reports.length === 0 ? (
          <EmptyState icon={Bug} title="No crashes reported" />
        ) : (
          <ul className="flex flex-col divide-y">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words font-medium">{r.message}</p>
                  <Button size="sm" variant="outline" onClick={() => handleFixed(r.id)}>
                    <Check />
                    Fixed
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant={r.kind === 'render' ? 'destructive' : 'outline'}>{KINDS[r.kind] || r.kind}</Badge>
                  <Badge variant="secondary" className="tabular-nums">{r.count}×</Badge>
                  <span>{r.app_version} · {r.platform} · last {formatTime(r.last_seen)}</span>
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Details</summary>
                  <div className="mt-2 flex flex-col gap-2">
                    <p className="break-words">Page: {r.path || '–'}</p>
                    <p className="break-words">Device: {r.user_agent || '–'}</p>
                    <p>First seen: {formatTime(r.first_seen)}</p>
                    {[r.stack, r.component_stack].filter(Boolean).map((text, i) => (
                      <pre key={i} className="max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs">{text.trim()}</pre>
                    ))}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
