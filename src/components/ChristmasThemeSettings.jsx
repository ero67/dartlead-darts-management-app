import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LoadingState } from './shared/LoadingState';
import { refreshChristmasTheme } from '../hooks/useChristmasTheme';
import { themeService } from '@/services/themeService';

const AUDIENCES = [
  { value: 'off', label: 'Off', hint: 'Nobody sees the Christmas decorations.' },
  { value: 'admins', label: 'Admins only', hint: 'Only admins see them (preview on the live site).' },
  { value: 'everyone', label: 'Everyone', hint: 'Every visitor, player and TV screen sees them.' },
];

// Admin panel tab: who sees the Christmas decorations (lights, snow, Santa hat).
export function ChristmasThemeSettings() {
  const [settings, setSettings] = useState(undefined);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    themeService.getSettings()
      .then(setSettings)
      .catch((error) => {
        console.error('Error loading the theme settings:', error);
        setSettings(null);
      });
  }, []);

  const handleChange = async (next) => {
    if (!next || next === settings.christmas_audience) return;
    setIsSaving(true);
    try {
      setSettings(await themeService.updateSettings({ christmas_audience: next }));
      refreshChristmasTheme();
      toast.success('Christmas theme saved');
    } catch (error) {
      toast.error(error.message || 'Could not save the Christmas theme');
    } finally {
      setIsSaving(false);
    }
  };

  if (settings === undefined) return <LoadingState />;
  if (!settings) return <p className="text-sm text-destructive">Could not load the theme settings. Is the christmas_theme migration applied?</p>;
  const audience = AUDIENCES.find((a) => a.value === settings.christmas_audience);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Christmas theme</CardTitle>
        <CardDescription>Fairy lights along the top, light snowfall and a Santa hat on the logo, also on the TV display. Never on the scoring screens.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={settings.christmas_audience}
          onValueChange={handleChange}
          disabled={isSaving}
          aria-label="Christmas theme visibility"
          className="justify-start"
        >
          {AUDIENCES.map((a) => (
            <ToggleGroupItem key={a.value} value={a.value} className="min-h-11 px-4">{a.label}</ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-sm text-muted-foreground">{audience?.hint}</p>
      </CardContent>
    </Card>
  );
}
